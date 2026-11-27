import type { Timestamp } from "firebase/firestore";
export const INTENTIONS = ["Qualcosa di leggero", "Conoscersi dal vivo", "Solo se c’è intesa", "Vediamo come va"];
export const GENDERS = ["Donna", "Uomo", "Non binario", "Altro", "Preferisco non dirlo"];
export type AccountStatus = "pending" | "active" | "blocked" | "deleting";
export type Preferences = { ageMin: number; ageMax: number; gender: string; city: string; intentions: string[]; visible: boolean };
export const defaultPreferences: Preferences = { ageMin: 18, ageMax: 99, gender: "Tutti", city: "", intentions: [], visible: true };
export type Account = {
  email: string; emailVerified?: boolean; schemaVersion?: number; role: "user" | "admin"; status: AccountStatus; profileComplete: boolean;
  birthDate?: string; preferences: Preferences; moderationReason?: string;
  createdAt?: Timestamp | string; updatedAt?: Timestamp | string;
};
export type PublicProfile = {
  uid: string; name: string; age: number; bio: string; city: string; gender: string;
  intentions: string[]; imageUrl: string; visible: boolean; status: AccountStatus; verified: boolean;
};
export type ProfileInput = Omit<PublicProfile, "uid" | "age" | "status" | "verified"> & { birthDate: string; acceptCommunity: boolean };
export type Match = {
  id: string; members: string[]; status: "active" | "blocked";
  memberProfiles: Record<string, Pick<PublicProfile, "name" | "age" | "city" | "imageUrl">>;
  lastMessage: string; updatedAt: Timestamp;
};
export type Message = { id: string; senderUid: string; text: string; createdAt: Timestamp };
export type Block = { id: string; fromUid: string; toUid: string; participants: string[] };
export type AdminUser = { uid: string; account: Account | null; profile: PublicProfile | null };
export type AdminDetail = AdminUser & {
  authentication: { email: string; emailVerified: boolean; disabled: boolean; providers: string[]; createdAt: string; lastSignInAt: string | null } | null;
  reports: { id: string; fromUid: string; targetUid: string; reason: string; status: string; createdAt: string }[];
  deletion: { status: "queued" | "processing" | "error" | "complete"; attempts: number; error?: string } | null;
};
