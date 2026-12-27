import type { Scope } from "./runtime";
import type { LibraryEntry, LibraryReading } from "./contract";
import { safeKey } from "./routes";

export const shelfEvent = "tc:varones-shelf";
export const stopEvent = "tc:varones-stop";
const prefix = "tchurch.varones.v2:";
export const ownerKey = (id: string) => prefix + encodeURIComponent(id) + ":";
export const scopeKey = (s: Scope) => ownerKey(s.accountId) + encodeURIComponent(s.churchId) + ":";
export type Place = {
  id: string;
  kind: "reading" | "episode" | "audio" | "passage" | "pdf" | "resource";
  title: string;
  label: string;
  path: string;
  stamp: number;
};
export type Spot = { n: number; second: number; speed: number; ended: boolean };
export type ReadingMark = { last?: string; pin?: string; done: string[] };
export type ViewPrefs = {
  tone: "paper" | "white" | "night";
  size: number;
  space: boolean;
  parallel: boolean;
};
export const defaultPrefs: ViewPrefs = { tone: "paper", size: 19, space: false, parallel: true };
export type OfflineBook = { entry: LibraryEntry; reading: LibraryReading; when: number };
const memory = new Map<string, string>();
const accountCleanup = new Set<(owner: string) => void>();
export function onAccountRemoval(callback: (owner: string) => void) {
  accountCleanup.add(callback);
}
export function readValue<T>(scope: Scope, key: string, fallback: T): T {
  if (!scope.accountId || !scope.churchId) return fallback;
  const token = scopeKey(scope) + key;
  try {
    const value = memory.get(token) ?? localStorage.getItem(token);
    if (!value) return fallback;
    const parsed = JSON.parse(value);
    if (
      parsed == null ||
      Array.isArray(parsed) !== Array.isArray(fallback) ||
      (fallback != null && typeof parsed !== typeof fallback)
    )
      return fallback;
    return parsed as T;
  } catch {
    return fallback;
  }
}
export function writeValue(scope: Scope, key: string, value: unknown, announce = true) {
  if (!scope.accountId || !scope.churchId || typeof window === "undefined") return false;
  const token = scopeKey(scope) + key;
  const encoded = JSON.stringify(value);
  let ok = true;
  try {
    localStorage.setItem(token, encoded);
    memory.delete(token);
  } catch {
    ok = false;
    memory.set(token, encoded);
  }
  if (announce) window.dispatchEvent(new CustomEvent(shelfEvent, { detail: scopeKey(scope) }));
  return ok;
}
export function places(s: Scope, saved = false) {
  return readValue<Place[]>(s, saved ? "list" : "history", [])
    .filter(
      (r) =>
        r &&
        typeof r.path === "string" &&
        /^\/biblioteca(?:\?|$)/.test(r.path) &&
        typeof r.title === "string" &&
        typeof r.label === "string" &&
        typeof r.id === "string" &&
        Number.isFinite(r.stamp),
    )
    .slice(0, 160);
}
export function remember(s: Scope, place: Omit<Place, "stamp">) {
  const rows = places(s).filter(
    (o) => o.kind !== place.kind || (o.id !== place.id && place.kind !== "passage"),
  );
  return writeValue(s, "history", [{ ...place, stamp: Date.now() }, ...rows].slice(0, 35));
}
export function toggleSaved(s: Scope, p: Omit<Place, "stamp">) {
  const prev = places(s, true);
  const has = prev.some((r) => r.id === p.id);
  return writeValue(
    s,
    "list",
    has ? prev.filter((v) => v.id !== p.id) : [{ ...p, stamp: Date.now() }, ...prev].slice(0, 160),
  );
}
export function readMark(s: Scope, id: string): ReadingMark {
  const v = readValue<ReadingMark>(s, "reading:" + id, { done: [] });
  return {
    last: safeKey(v.last) ? v.last : undefined,
    pin: safeKey(v.pin) ? v.pin : undefined,
    done: Array.isArray(v.done) ? v.done.filter(safeKey) : [],
  };
}
export function preferences(s: Scope): ViewPrefs {
  const v = readValue(s, "prefs", defaultPrefs);
  return {
    tone: v.tone === "white" || v.tone === "night" ? v.tone : "paper",
    size: [16, 18, 19, 20, 22, 24, 26, 28, 30].includes(v.size) ? v.size : 19,
    space: !!v.space,
    parallel: v.parallel !== false,
  };
}
export function validReading(entry: LibraryEntry, r: LibraryReading | undefined) {
  return (
    !!r &&
    r.id === entry.id &&
    r.title === entry.title &&
    !!entry.units?.length &&
    Array.isArray(r.sections) &&
    r.sections.length === entry.units.length &&
    Array.isArray(r.credits) &&
    r.credits.every((s) => typeof s === "string") &&
    Array.isArray(r.intro) &&
    r.intro.every((s) => typeof s === "string") &&
    r.sections.every(
      (s, i) =>
        s?.id === entry.units?.[i]?.id &&
        safeKey(s.id) &&
        typeof s.title === "string" &&
        typeof s.label === "string" &&
        Array.isArray(s.blocks) &&
        s.blocks.length > 0 &&
        s.blocks.every(
          (b) => b && typeof b.text === "string" && (!b.english || typeof b.english === "string"),
        ),
    )
  );
}

// Offline books are an explicit per-account, per-church download. Keep large texts out of synchronous storage.
function vault<T>(
  run: (store: IDBObjectStore, done: (v: T) => void) => void,
  mode: IDBTransactionMode = "readonly",
) {
  return new Promise<T>((resolve, reject) => {
    const req = indexedDB.open("tchurch-varones-text-v1", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("books");
    req.onerror = req.onblocked = () => reject(new Error("Storage unavailable"));
    req.onsuccess = () => {
      const db = req.result;
      try {
        const tx = db.transaction("books", mode);
        let value: T;
        tx.oncomplete = () => {
          db.close();
          resolve(value);
        };
        tx.onerror = tx.onabort = () => {
          db.close();
          reject(new Error("Storage unavailable"));
        };
        run(tx.objectStore("books"), (v) => {
          value = v;
        });
      } catch (error) {
        db.close();
        reject(error);
      }
    };
  });
}
export function offlineIds(s: Scope) {
  const prefix = scopeKey(s);
  return vault<string[]>((store, done) => {
    const request = store.getAllKeys(IDBKeyRange.bound(prefix, prefix + "\uffff"));
    request.onsuccess = () => done(request.result.map((k) => String(k).slice(prefix.length)).filter(safeKey));
  });
}
export async function offlineBook(s: Scope, id: string) {
  const value = await vault<OfflineBook | undefined>((store, done) => {
    const request = store.get(scopeKey(s) + id);
    request.onsuccess = () => done(request.result);
  });
  if (
    !value ||
    !safeKey(id) ||
    value.entry?.id !== id ||
    value.entry.external ||
    !validReading(value.entry, value.reading)
  )
    return null;
  return value;
}
export function storeBook(s: Scope, entry: LibraryEntry, reading: LibraryReading | null) {
  if (
    !s.accountId ||
    !s.churchId ||
    entry.external ||
    !safeKey(entry.id) ||
    !entry.units?.length ||
    (reading && !validReading(entry, reading))
  )
    throw new Error("Invalid edition");
  return vault<void>((store, done) => {
    const k = scopeKey(s) + entry.id;
    if (reading) store.put({ entry, reading, when: Date.now() }, k);
    else store.delete(k);
    done();
  }, "readwrite");
}
export function clearVaronesAccount(accountId: string) {
  if (!accountId || typeof window === "undefined") return;
  const prefix = ownerKey(accountId);
  accountCleanup.forEach((fn) => fn(prefix));
  window.dispatchEvent(new CustomEvent(stopEvent, { detail: { accountId, erase: true } }));
  for (const key of memory.keys()) if (key.startsWith(prefix)) memory.delete(key);
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key?.startsWith(prefix)) localStorage.removeItem(key);
    }
  } catch {
    /* local privacy mode */
  }
  if (typeof indexedDB !== "undefined")
    return vault<void>((store, done) => {
      store.delete(IDBKeyRange.bound(prefix, prefix + "\uffff"));
      done();
    }, "readwrite").catch(() => {});
}
export function disableLibrary(s: Scope) {
  writeValue(s, "permitted", 0);
  window.dispatchEvent(new CustomEvent(stopEvent, { detail: { ...s, erase: false } }));
}
export function recentPermission(s: Scope) {
  const elapsed = Date.now() - readValue(s, "permitted", 0);
  return elapsed >= 0 && elapsed < 7 * 24 * 60 * 60 * 1000;
}
