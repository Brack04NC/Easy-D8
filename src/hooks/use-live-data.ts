import { useEffect, useState } from "react";
import { collection, limit, onSnapshot, orderBy, query, startAfter, where, type QueryDocumentSnapshot } from "firebase/firestore";
import { firebaseServices } from "@/lib/firebase/client";
import { errorMessage } from "@/lib/firebase/api";
import type { Block, Match, PublicProfile } from "@/lib/firebase/models";
export function useLiveData(uid: string) {
  const [pages, setPages] = useState<PublicProfile[][]>([]);
  const [cursors, setCursors] = useState<QueryDocumentSnapshot[]>([]);
  const [next, setNext] = useState<QueryDocumentSnapshot | null>(null);
  const [matches, setMatches] = useState<Match[]>([]); const [blocks, setBlocks] = useState<Block[] | null>(null);
  const [saved, setSaved] = useState<string[]>([]); const [passes, setPasses] = useState<string[]>([]);
  const [error, setError] = useState(""); const [loading, setLoading] = useState(true);
  useEffect(() => {
    const { db } = firebaseServices(); setError("");
    const fail = (e: unknown) => setError(errorMessage(e));
    const listeners = [
      onSnapshot(query(collection(db, "matches"), where("members", "array-contains", uid), where("lastMessage", "==", ""), orderBy("updatedAt", "desc"), limit(100)), snap => setMatches(snap.docs.map(d => ({ ...d.data(), id: d.id } as Match))), e => { setMatches([]); fail(e); }),
      onSnapshot(
        query(collection(db, "blocks"), where("participants", "array-contains", uid)),
        { includeMetadataChanges: true },
        snap => setBlocks((snap.metadata.fromCache || snap.metadata.hasPendingWrites) ? null : snap.docs.map(d => ({ ...d.data(), id: d.id } as Block))),
        e => { setBlocks(null); fail(e); },
      ),
      onSnapshot(collection(db, "accounts", uid, "saved"), snap => setSaved(snap.docs.map(d => d.id)), e => { setSaved([]); fail(e); }),
      onSnapshot(collection(db, "accounts", uid, "passes"), snap => setPasses(snap.docs.map(d => d.id)), e => { setPasses([]); fail(e); }),
    ];
    return () => listeners.forEach(stop => stop());
  }, [uid]);
  useEffect(() => {
    const { db } = firebaseServices(); setLoading(true);
    const starts = [null, ...cursors];
    const listeners = starts.map((cursor, index) => {
      const base = [where("status", "==", "active"), where("visible", "==", true), where("age", ">=", 18), where("age", "<=", 99), orderBy("age", "asc")];
      const q = query(collection(db, "profiles"), ...base, ...(cursor ? [startAfter(cursor)] : []), limit(50));
      return onSnapshot(q, snap => {
        setPages(old => { const result = [...old]; result[index] = snap.docs.map(d => ({ ...d.data(), uid: d.id } as PublicProfile)); return result; });
        if (index === starts.length - 1) { setNext(snap.size === 50 ? snap.docs.at(-1)! : null); setLoading(false); }
      }, e => { setPages([]); setError(errorMessage(e)); setNext(null); setLoading(false); });
    });
    return () => listeners.forEach(stop => stop());
  }, [uid, cursors]);
  const profiles = [...new Map(pages.flat().map(profile => [profile.uid, profile])).values()];
  function loadMore() { if (next && !loading) setCursors(old => [...old, next]); }
  return { profiles, matches, blocks, saved, passes, error, loading, hasMore: !!next, loadMore };
}
