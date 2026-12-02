import { useEffect, useMemo, useRef, useState } from "react";
import { collection, doc, limit, onSnapshot, orderBy, query, where } from "firebase/firestore";
import { doc as lookupDoc, getDoc as getLookupDoc } from "firebase/firestore/lite";
import { firebaseServices } from "@/lib/firebase/client";
import { errorMessage } from "@/lib/firebase/api";
import type { Block, Match, PublicProfile } from "@/lib/firebase/models";

const slotIds = Array.from({ length: 20 }, (_, index) => String(index + 1));
const serverOnly = { includeMetadataChanges: true };
type Availability = "checking" | "available" | "unavailable";
type Observation<T> = { epoch: string; values: Map<string, T> };
const emptyObservation = <T,>(): Observation<T> => ({ epoch: "", values: new Map() });

export function useLiveData(uid: string, enabled: boolean) {
  const [discovery, setDiscovery] = useState<number | null>(null);
  const discoveryVersion = useRef(0);
  const [slots, setSlots] = useState(emptyObservation<string | null>);
  const [records, setRecords] = useState(emptyObservation<PublicProfile | null>);
  const [availability, setAvailability] = useState(emptyObservation<Availability>);
  const [revision, setRevision] = useState(0);
  const [matches, setMatches] = useState<Match[] | null>(null);
  const [blocks, setBlocks] = useState<Block[] | null>(null);
  const [saved, setSaved] = useState<string[]>([]);
  const [passes, setPasses] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [accessRejected, setAccessRejected] = useState(false);

  useEffect(() => {
    setDiscovery(null);
    setMatches(null);
    setBlocks(null);
    setSaved([]);
    setPasses([]);
    setError("");
    setAccessRejected(false);
    if (!enabled) return;
    const { db } = firebaseServices();
    const fail = (failure: {code: string}) => {
      if (failure.code === "permission-denied") setAccessRejected(true);
      setError(errorMessage(failure));
    };
    const listeners = [
      onSnapshot(doc(db, "betaDiscovery", "current"), serverOnly, snapshot => {
        if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) {
          setDiscovery(null);
          return;
        }
        setDiscovery(++discoveryVersion.current);
      }, failure => { setDiscovery(null); fail(failure); }),
      onSnapshot(query(collection(db, "matches"), where("members", "array-contains", uid), where("schemaVersion", "==", 3), orderBy("updatedAt", "desc"), limit(100)), serverOnly, snapshot => {
        setMatches(snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites
          ? null : snapshot.docs.map(record => ({ ...record.data(), id: record.id } as Match)));
      }, failure => { setMatches([]); fail(failure); }),
      onSnapshot(query(collection(db, "blocks"), where("participants", "array-contains", uid)), serverOnly, snapshot => {
        setBlocks(snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites
          ? null : snapshot.docs.map(record => ({ ...record.data(), id: record.id } as Block)));
      }, failure => { setBlocks(null); fail(failure); }),
      onSnapshot(collection(db, "accounts", uid, "saved"), snapshot => setSaved(snapshot.docs.map(record => record.id)), failure => { setSaved([]); fail(failure); }),
      onSnapshot(collection(db, "accounts", uid, "passes"), snapshot => setPasses(snapshot.docs.map(record => record.id)), failure => { setPasses([]); fail(failure); }),
    ];
    return () => listeners.forEach(stop => stop());
  }, [enabled, uid]);

  const blocked = useMemo(() => new Set(blocks?.map(block => block.fromUid === uid ? block.toUid : block.fromUid)), [blocks, uid]);
  const slotEpoch = enabled && discovery !== null && blocks !== null
    ? JSON.stringify([uid, discovery, revision, [...blocked].sort()])
    : "";
  useEffect(() => {
    if (!slotEpoch) {
      setSlots(emptyObservation());
      return;
    }
    let active = true;
    const { lookupDb } = firebaseServices();
    function store(id: string, uid: string | null) {
      if (!active) return;
      setSlots(previous => {
        if (previous.epoch === slotEpoch && previous.values.get(id) === uid) return previous;
        const values = previous.epoch === slotEpoch ? new Map(previous.values) : new Map<string, string | null>();
        return { epoch: slotEpoch, values: values.set(id, uid) };
      });
    }
    for (const id of slotIds) {
      void getLookupDoc(lookupDoc(lookupDb, "betaDiscoverySlots", id)).then(snapshot => {
        const candidate: unknown = snapshot.get("uid");
        store(id, typeof candidate === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(candidate) ? candidate : null);
      }, failure => {
        store(id, null);
        if (active && failure.code !== "permission-denied") setError(errorMessage(failure));
      });
    }
    return () => { active = false; };
  }, [slotEpoch]);

  const slotsReady = slots.epoch === slotEpoch && slots.values.size === slotIds.length;
  const eligible = slotsReady
    ? [...new Set([...slots.values.values()].filter((id): id is string => !!id && id !== uid && !blocked.has(id)))].sort()
    : [];
  const profileKey = eligible.join("~");
  const profileEpoch = profileKey ? JSON.stringify([slotEpoch, profileKey]) : "";
  useEffect(() => {
    if (!profileEpoch) {
      setRecords(emptyObservation());
      return;
    }
    let active = true;
    const { db } = firebaseServices();
    const listeners = profileKey.split("~").map(id => {
      function store(profile: PublicProfile | null) {
        if (!active) return;
        setRecords(previous => {
          const values = previous.epoch === profileEpoch ? new Map(previous.values) : new Map<string, PublicProfile | null>();
          return { epoch: profileEpoch, values: values.set(id, profile) };
        });
      }
      return onSnapshot(doc(db, "profiles", id), serverOnly, snapshot => {
        if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) {
          store(null);
          return;
        }
        const data = snapshot.data();
        store(data?.schemaVersion === 3 && data.status === "active" && data.visible === true
          ? { ...data, uid: id } as PublicProfile
          : null);
      }, failure => {
        store(null);
        if (active && failure.code !== "permission-denied") setError(errorMessage(failure));
      });
    });
    return () => {
      active = false;
      listeners.forEach(stop => stop());
    };
  }, [profileEpoch, profileKey]);

  const knownProfiles = records.epoch === profileEpoch ? records.values : new Map<string, PublicProfile | null>();
  const visibleMatches = enabled && blocks && matches
    ? matches.filter(match => !match.members.some(id => blocked.has(id))) : [];
  const activeMatches = visibleMatches.filter(match => match.status === "active");
  const matchKey = JSON.stringify(activeMatches.map(match => match.id).sort());
  const publishedPeers = activeMatches.filter(match => match.members.some(member => member !== uid && knownProfiles.get(member)))
    .map(match => match.id).sort();
  const matchEpoch = slotEpoch && activeMatches.length ? JSON.stringify([slotEpoch, matchKey, publishedPeers]) : "";
  useEffect(() => {
    if (!matchEpoch) {
      setAvailability(emptyObservation());
      return;
    }
    let active = true;
    const { lookupDb } = firebaseServices();
    for (const id of JSON.parse(matchKey) as string[]) {
      function store(state: Availability) {
        if (!active) return;
        setAvailability(previous => {
          if (previous.epoch === matchEpoch && previous.values.get(id) === state) return previous;
          const values = previous.epoch === matchEpoch ? new Map(previous.values) : new Map<string, Availability>();
          return { epoch: matchEpoch, values: values.set(id, state) };
        });
      }
      void getLookupDoc(lookupDoc(lookupDb, "matches", id)).then(snapshot => {
        store(snapshot.get("status") === "active" ? "available" : "unavailable");
      }, failure => {
        store("unavailable");
        if (active && failure.code !== "permission-denied") setError(errorMessage(failure));
      });
    }
    return () => { active = false; };
  }, [matchEpoch, matchKey]);

  const profiles = eligible.flatMap(id => {
    const profile = knownProfiles.get(id);
    return profile ? [profile] : [];
  });

  return {
    profiles,
    matches: visibleMatches.map(match => ({
      ...match,
      availability: availability.epoch === matchEpoch ? availability.values.get(match.id) ?? "checking" : "checking",
    })),
    matchesLoading: enabled && (!blocks || matches === null),
    blocks: enabled ? blocks : null,
    blocked,
    saved: enabled ? saved : [],
    passes: enabled ? passes : [],
    error: enabled ? error : "",
    accessRejected: enabled && accessRejected,
    loading: enabled && (!slotsReady || eligible.some(id => !knownProfiles.has(id))),
    refreshProfiles: () => setRevision(previous => previous + 1),
  };
}
