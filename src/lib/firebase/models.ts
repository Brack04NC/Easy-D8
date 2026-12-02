import type { Timestamp } from "firebase/firestore";
import type { AVATAR_IDS, REPORT_CATEGORIES } from "../domain";
export type AvatarId = typeof AVATAR_IDS[number];
export type ReportCategory = typeof REPORT_CATEGORIES[number];
export const INTENTIONS = ["Qualcosa di leggero", "Conoscersi dal vivo", "Solo se c’è intesa", "Vediamo come va"];
export const GENDERS = ["Donna", "Uomo", "Non binario", "Altro", "Preferisco non dirlo"];
export type AccountStatus = "pending" | "active" | "blocked" | "deleting";
export type Preferences = { ageMin: number; ageMax: number; gender: string; city: string; intentions: string[]; visible: boolean };
export const defaultPreferences: Preferences = { ageMin: 18, ageMax: 99, gender: "Tutti", city: "", intentions: [], visible: true };
export type Account = {
  email: string; emailVerified?: boolean; schemaVersion?: number; role: "user" | "admin"; status: AccountStatus; profileComplete: boolean;
  birthDate?: string; preferences: Preferences; moderationReason?: string;
  communityVersion?: string; communityAcceptedAt?: Timestamp | string;
  matchingConsent?: { version: string; acceptedAt: Timestamp | string; withdrawnAt: Timestamp | string | null };
  createdAt?: Timestamp | string; updatedAt?: Timestamp | string;
};
export type PublicProfile = {
  uid: string; name: string; age: number; bio: string; city: string; gender: string;
  intentions: string[]; avatarId?: AvatarId; visible: boolean; status: AccountStatus; verified: boolean; schemaVersion?: number;
};
export type ProfileInput = Omit<PublicProfile, "uid" | "age" | "status" | "verified" | "avatarId" | "schemaVersion"> & {
  birthDate: string; avatarId: AvatarId; acceptCommunity: boolean; acceptMatching: boolean;
};
export type Match = {
  id: string; members: string[]; status: "active" | "closed"; updatedAt: Timestamp;
};
export type Message = { id: string; senderUid: string; text: string; createdAt: Timestamp; hiddenAt?: Timestamp };
export type Block = { id: string; fromUid: string; toUid: string; participants: string[] };
export type Report = {
  id: string; fromUid: string; targetUid: string; category?: ReportCategory; reason: string;
  status: "open" | "resolved" | "dismissed"; createdAt: string; matchId?: string; messageId?: string;
  caseReference?: string; resolution?: string; reviewedBy?: string; reviewedAt?: string; hideMessage?: boolean;
};
export type AdminUser = { uid: string; account: Account | null; profile: PublicProfile | null };
export type AdminDetail = AdminUser & {
  authentication: { email: string; emailVerified: boolean; disabled: boolean; providers: string[]; createdAt: string; lastSignInAt: string | null } | null;
  reports: Report[];
  deletion: { status: "queued" | "processing" | "error" | "complete"; attempts: number; error?: string } | null;
};
