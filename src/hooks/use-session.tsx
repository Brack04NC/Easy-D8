import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { onIdTokenChanged, signOut, type User } from "firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";
import { firebaseServices } from "@/lib/firebase/client";
import { call, errorMessage } from "@/lib/firebase/api";
import { accountRecord } from "@/lib/firebase/records";
import type { Account, PublicProfile } from "@/lib/firebase/models";

type Stage = "loading" | "signed-out" | "verify-email" | "password-required" | "checking-invite" | "invite-required" | "account";
type SessionState = {
  user: User | null;
  account: Account | null;
  profile: PublicProfile | null;
  stage: Stage;
  adminClaim: boolean;
  error: string;
};
type Session = SessionState & { refresh: () => Promise<void> };
const initialState: SessionState = {
  user: null,
  account: null,
  profile: null,
  stage: "loading",
  adminClaim: false,
  error: "",
};
const SessionContext = createContext<Session | null>(null);

type Database = ReturnType<typeof firebaseServices>["db"];
function watchAccount(db: Database, uid: string, publish: (patch: Partial<SessionState>) => void) {
  let active = true;
  let account: Account | null = null;
  let profile: PublicProfile | null = null;
  let initialized = false;
  let profileReady = false;
  let stopProfile: (() => void) | undefined;

  function update() {
    if (!active) return;
    if (account?.status === "blocked" || account?.status === "deleting") {
      publish({ stage: "account", account, profile: null, error: "" });
    } else if (initialized && profileReady && account) {
      publish({ stage: "account", account, profile, error: "" });
    }
  }
  function fail(error: unknown) {
    if (active) publish({ stage: "account", error: errorMessage(error) });
  }
  function initialize() {
    void call("initializeAccount").then(() => {
      initialized = true;
      update();
    }, fail);
  }

  const stopAccount = onSnapshot(doc(db, "accounts", uid), { includeMetadataChanges: true }, snapshot => {
    if (!active || snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
    const wasBlocked = account?.status === "blocked";
    account = snapshot.exists() ? accountRecord(snapshot.data()) : null;
    if (wasBlocked && account?.status === "pending") {
      initialized = false;
      initialize();
    }
    if (account?.status === "blocked" || account?.status === "deleting") {
      stopProfile?.();
      stopProfile = undefined;
      profile = null;
      profileReady = false;
    } else if (account && !stopProfile) {
      stopProfile = onSnapshot(doc(db, "profiles", uid), { includeMetadataChanges: true }, next => {
        if (next.metadata.fromCache || next.metadata.hasPendingWrites) return;
        profile = next.exists() ? { ...next.data(), uid } as PublicProfile : null;
        profileReady = true;
        update();
      }, fail);
    }
    update();
  }, fail);

  initialize();

  return () => {
    active = false;
    stopAccount();
    stopProfile?.();
  };
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>(initialState);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let stopSession: (() => void) | undefined;
    let observedUid: string | undefined;
    let observedAccess: string | undefined;
    let tokenSequence = 0;
    const { auth, db } = firebaseServices();
    const stopAuth = onIdTokenChanged(auth, user => {
      const request = ++tokenSequence;
      if (!user || observedUid !== user.uid) {
        stopSession?.();
        stopSession = undefined;
        observedUid = user?.uid;
        observedAccess = undefined;
        setState({ ...initialState, user, stage: user ? "loading" : "signed-out" });
      }
      if (!user) return;

      void user.getIdTokenResult().then(token => {
        if (request !== tokenSequence) return;
        const password = token.signInProvider === "password";
        const verified = token.claims.email_verified === true;
        const adminClaim = token.claims.admin === true;
        const access = JSON.stringify([password, verified, adminClaim, token.claims.email ?? null]);
        if (access === observedAccess) return;
        observedAccess = access;
        stopSession?.();
        stopSession = undefined;

        if (!password || !verified) {
          setState({ ...initialState, user, stage: password ? "verify-email" : "password-required" });
          return;
        }

        let active = true;
        let stopAccount: (() => void) | undefined;
        const publish = (patch: Partial<SessionState>) => {
          if (active) setState(old => ({ ...old, ...patch }));
        };
        const closeAccount = (patch: Partial<SessionState>) => {
          stopAccount?.();
          stopAccount = undefined;
          publish({ ...initialState, user, ...patch });
        };
        setState({ ...initialState, user, stage: "checking-invite" });
        const stopInvite = onSnapshot(doc(db, "betaInvites", user.uid), { includeMetadataChanges: true }, snapshot => {
          if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) {
            if (stopAccount) closeAccount({ stage: "checking-invite" });
            return;
          }
          if (snapshot.get("active") !== true) {
            closeAccount({ stage: "invite-required" });
            return;
          }
          if (!stopAccount) {
            publish({ stage: "loading", adminClaim });
            stopAccount = watchAccount(db, user.uid, publish);
          }
        }, error => closeAccount({ stage: "checking-invite", error: errorMessage(error) }));
        stopSession = () => {
          active = false;
          stopInvite();
          stopAccount?.();
        };
      }, error => {
        if (request !== tokenSequence) return;
        stopSession?.();
        stopSession = undefined;
        observedAccess = undefined;
        setState({ ...initialState, user, error: errorMessage(error) });
      });
    });

    return () => {
      tokenSequence++;
      stopAuth();
      stopSession?.();
    };
  }, [revision]);

  const refresh = useCallback(async () => {
    const { auth } = firebaseServices();
    const user = auth.currentUser;
    if (!user) return;
    try {
      await user.reload();
      await user.getIdToken(true);
      setRevision(value => value + 1);
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code !== "auth/user-disabled" && code !== "auth/user-not-found" && code !== "auth/user-token-expired") {
        throw error;
      }
      if (auth.currentUser?.uid === user.uid) await signOut(auth);
    }
  }, []);

  return <SessionContext.Provider value={{ ...state, refresh }}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const session = useContext(SessionContext);
  if (!session) throw new Error("SessionProvider mancante.");
  return session;
}
