export type DiscoveryProfile = {
  id: string;
  name: string;
  age: number;
  distance: string;
  affinity: number;
  image: string;
  online: boolean;
  verified: boolean;
  intentions: string[];
  bio: string;
};

export type ProfileDataSource =
  | "demo"
  | "connecting"
  | "firebase"
  | "firebase-empty"
  | "firebase-error";
