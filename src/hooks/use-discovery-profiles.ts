import { demoProfiles } from "@/data/demo-profiles";
import type { DiscoveryProfile, ProfileDataSource } from "@/lib/firebase/types";
/** Isolated demo: never accesses a real Firebase project. */
export function useDiscoveryProfiles(_enabled: boolean): { profiles: DiscoveryProfile[]; source: ProfileDataSource; sourceMessage: string } {
 return { profiles: demoProfiles, source: "demo", sourceMessage: "Demo: persone e interazioni fittizie." };
}
