import type { Account } from "./models";
export function accountRecord(data: Record<string, any>): Account {
  return { ...data, ...(data.birthDate?.toDate ? { birthDate: data.birthDate.toDate().toISOString().slice(0, 10) } : {}) } as Account;
}
export function serialize(value: any): any {
  if (value?.toDate instanceof Function) return value.toDate().toISOString();
  if (Array.isArray(value)) return value.map(serialize);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, serialize(v)]));
  return value;
}
