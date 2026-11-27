/** Pure validation for form input. Firestore Rules independently enforce every permission. */
export const INTENTIONS = ["Qualcosa di leggero", "Conoscersi dal vivo", "Solo se c’è intesa", "Vediamo come va"] as const;
export const GENDERS = ["Donna", "Uomo", "Non binario", "Altro", "Preferisco non dirlo"] as const;
export const DEFAULT_PREFERENCES = { ageMin: 18, ageMax: 99, gender: "Tutti", city: "", intentions: [] as string[], visible: true };
export class InputError extends Error {}
export function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new InputError("Richiesta non valida.");
  return value as Record<string, unknown>;
}
export function keys(value: Record<string, unknown>, allowed: string[]) {
  if (Object.keys(value).some(k => !allowed.includes(k))) throw new InputError("La richiesta contiene campi non consentiti.");
}
export function text(value: unknown, label: string, min: number, max: number) {
  if (typeof value !== "string") throw new InputError(`${label}: valore non valido.`);
  const clean = value.trim();
  if (clean.length < min || clean.length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(clean)) throw new InputError(`${label}: usa da ${min} a ${max} caratteri.`);
  return clean;
}
export function uid(value: unknown) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(value)) throw new InputError("Identificativo utente non valido.");
  return value;
}
export function pairId(a: string, b: string) { return [uid(a), uid(b)].sort().join("~"); }
export function directionId(a: string, b: string) { return `${uid(a)}~${uid(b)}`; }
export function bool(value: unknown) {
  if (typeof value !== "boolean") throw new InputError("Valore booleano non valido.");
  return value;
}
export function birthDate(value: unknown, now = new Date()) {
  const raw = text(value, "Data di nascita", 10, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) throw new InputError("Data di nascita non valida.");
  const date = new Date(`${raw}T00:00:00Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== raw) throw new InputError("Data di nascita non valida.");
  let age = now.getUTCFullYear() - date.getUTCFullYear();
  if (now.getUTCMonth() < date.getUTCMonth() || (now.getUTCMonth() === date.getUTCMonth() && now.getUTCDate() < date.getUTCDate())) age--;
  if (age < 18 || age > 99) throw new InputError("Easy-D8 è riservata a persone da 18 a 99 anni.");
  return { birthDate: raw, age };
}
export function intentions(value: unknown, required = false) {
  if (!Array.isArray(value) || value.length > 4 || value.some(v => !INTENTIONS.includes(v as typeof INTENTIONS[number]))) throw new InputError("Intenzioni non valide.");
  const result = [...new Set(value)] as string[];
  if (required && !result.length) throw new InputError("Scegli almeno un’intenzione.");
  return result;
}
export function imageUrl(value: unknown) {
  const raw = text(value, "URL foto", 0, 1500);
  if (!raw) return "";
  let url: URL;
  try { url = new URL(raw); } catch { throw new InputError("Usa un URL HTTPS per la foto."); }
  if (url.protocol !== "https:" || url.username || url.password) throw new InputError("Usa un URL HTTPS per la foto.");
  return url.toString();
}
export function profileInput(value: unknown, now = new Date()) {
  const v = object(value);
  keys(v, ["name", "birthDate", "bio", "city", "gender", "intentions", "imageUrl", "visible", "acceptCommunity"]);
  if (v.acceptCommunity !== true) throw new InputError("Accetta le regole di consenso e della community.");
  const date = birthDate(v.birthDate, now);
  if (!GENDERS.includes(v.gender as typeof GENDERS[number])) throw new InputError("Genere non valido.");
  return {
    name: text(v.name, "Nome", 2, 40), ...date,
    bio: text(v.bio, "Bio", 0, 600), city: text(v.city, "Città", 2, 80),
    gender: v.gender as string, intentions: intentions(v.intentions, true),
    imageUrl: imageUrl(v.imageUrl), visible: bool(v.visible),
  };
}
export function preferencesInput(value: unknown) {
  const v = object(value);
  keys(v, ["ageMin", "ageMax", "gender", "city", "intentions", "visible"]);
  if (!Number.isInteger(v.ageMin) || !Number.isInteger(v.ageMax) || Number(v.ageMin) < 18 || Number(v.ageMax) > 99 || Number(v.ageMin) > Number(v.ageMax)) throw new InputError("Fascia d’età non valida.");
  if (v.gender !== "Tutti" && !GENDERS.includes(v.gender as typeof GENDERS[number])) throw new InputError("Genere non valido.");
  return { ageMin: Number(v.ageMin), ageMax: Number(v.ageMax), gender: v.gender as string, city: text(v.city, "Città", 0, 80), intentions: intentions(v.intentions), visible: bool(v.visible) };
}
