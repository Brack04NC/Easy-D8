import type { DiscoveryProfile } from "./types.ts";

/** Display validation is an extra guard, not an age/identity verification service. */
export function normalizeProfile(id: string, data: Record<string, unknown>): DiscoveryProfile | null {
  if (data.visible !== true || typeof data.age !== "number" || !Number.isInteger(data.age) || data.age < 18 || data.age > 99) return null;
  const name = typeof data.name === "string" ? data.name.trim().slice(0, 60) : "";
  const image = typeof data.imageUrl === "string" ? data.imageUrl.trim() : "";
  const bundledImage = /^\/?profiles\/(giulia|luca|elisa)\.webp$/.test(image);
  let validRemoteImage = false;
  try {
    const url = new URL(image);
    validRemoteImage = url.protocol === "https:" && !url.username && !url.password;
  } catch { /* Allow the explicit bundled demo images below. */ }
  if (!name || (!bundledImage && !validRemoteImage)) return null;
  const distance = typeof data.distanceKm === "number" && Number.isFinite(data.distanceKm) && data.distanceKm >= 0
    ? `${Math.round(Math.min(data.distanceKm, 500))} km` : "Zona non indicata";
  const affinity = typeof data.affinity === "number" && Number.isFinite(data.affinity)
    ? Math.round(Math.min(100, Math.max(0, data.affinity))) : 0;
  const intentions = Array.isArray(data.intentions)
    ? [...new Set(data.intentions.filter((v): v is string => typeof v === "string").map(v => v.trim().slice(0, 50)).filter(Boolean))].slice(0, 5) : [];
  return {
    id, name, age: data.age, distance, affinity,
    image: bundledImage ? image.replace(/^\//, "") : image,
    online: data.online === true,
    verified: data.verified === true,
    intentions,
    bio: typeof data.bio === "string" ? data.bio.trim().slice(0, 240) : "Profilo senza descrizione.",
  };
}
