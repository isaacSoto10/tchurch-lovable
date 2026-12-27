import { site, appSite } from "./runtime";
import type { LibraryBook, LibraryEntry } from "./contract";

export type Page =
  | "home"
  | "catalog"
  | "audio"
  | "biblia"
  | "episodes"
  | "saved"
  | "clasicos"
  | "voz"
  | "about"
  | "offline"
  | "history";
export type Passage = {
  version: "ambas" | "RVR1960" | "LBLA";
  libro: number;
  capitulo: number;
  versiculo: number;
};
const pages: Page[] = [
  "home",
  "catalog",
  "audio",
  "biblia",
  "episodes",
  "saved",
  "clasicos",
  "voz",
  "about",
  "offline",
  "history",
];
export const safeKey = (value: string | null | undefined): value is string =>
  typeof value === "string" && /^[a-zA-Z0-9_-]{1,144}$/.test(value);
export function pageFrom(q: URLSearchParams): Page {
  const page = q.get("view") as Page;
  return pages.includes(page) ? page : "home";
}
export function number(value: string | null | undefined, fallback: number, max = 86400) {
  const n = Number(value);
  return value && /^\d+$/.test(value) && Number.isSafeInteger(n) && n >= 0 && n <= max ? n : fallback;
}
type Fields = Record<string, string | number | undefined | null>;
export function pathOf(fields: Fields = {}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(fields))
    if (value !== undefined && value !== null && value !== "") params.set(key, String(value));
  return "/biblioteca" + (params.toString() ? "?" + params.toString() : "");
}
export function bookPath(id: string, unit?: string | null) {
  return pathOf({ id, unit });
}
export function audioPath(id: string, n?: number, seconds?: number) {
  return pathOf({ id, mode: "audio", pista: n, segundo: seconds });
}
export function passagePath(p: Passage) {
  return pathOf({
    view: "biblia",
    version: p.version,
    libro: p.libro,
    capitulo: p.capitulo,
    versiculo: p.versiculo || undefined,
  });
}
export function passageName(p: Passage, books: LibraryBook[]) {
  return (books[p.libro - 1]?.name ?? "") + " " + p.capitulo + (p.versiculo ? ":" + p.versiculo : "");
}
export function passageFor(q: URLSearchParams): Passage {
  const raw = q.get("version");
  return {
    version: raw === "RVR1960" || raw === "LBLA" ? raw : "ambas",
    libro: number(q.get("libro"), 43, 66) || 43,
    capitulo: number(q.get("capitulo"), 1, 150) || 1,
    versiculo: number(q.get("versiculo"), 0, 176),
  };
}
export function validPassage(p: Passage, books: LibraryBook[]) {
  const b = books[p.libro - 1];
  if (
    !b ||
    !Number.isInteger(p.libro) ||
    !Number.isInteger(p.capitulo) ||
    !Number.isInteger(p.versiculo) ||
    p.versiculo < 0 ||
    !["ambas", "RVR1960", "LBLA"].includes(p.version)
  )
    return false;
  const a = b.chapters[p.capitulo - 1],
    l = b.lbla[p.capitulo - 1];
  return !!a && !!l && p.versiculo <= (p.version === "ambas" ? Math.max(a, l) : p.version === "LBLA" ? l : a);
}
export function normalized(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}
const bookKey = (s: string) => normalized(s).replace(/[.\s]+/g, "");
export function citation(input: string, books: LibraryBook[]): Passage | null {
  const match = /^((?:[1-3]\s*)?[\p{L}. ]+?)\s*(\d{1,3})(?:\s*[:,]\s*(\d{1,3}))?(?:[–-]\d{1,3})?$/u.exec(
    input.trim(),
  );
  if (!match || (match[3] && Number(match[3]) === 0)) return null;
  const key = bookKey(match[1]);
  const b = books.findIndex((row) =>
    [row.name, ...row.aliases.split(" ")].some((name) => bookKey(name) === key),
  );
  const result: Passage = {
    version: "ambas",
    libro: b + 1,
    capitulo: Number(match[2]),
    versiculo: Number(match[3] || 0),
  };
  return validPassage(result, books) ? result : null;
}
// Only convert first-party study destinations into app routes, never arbitrary return URLs.
export function fromVarones(raw: string) {
  try {
    const u = new URL(raw);
    if (u.origin !== site || u.username || u.password) return null;
    if (u.pathname === "/biblia/") return passagePath(passageFor(u.searchParams));
    if (u.pathname === "/episodios/" && /^#episodio-[\w-]{11}$/.test(u.hash))
      return bookPath(u.hash.slice(1));
    if (u.pathname === "/voz/") return pathOf({ view: "voz" });
    if (u.pathname === "/biblioteca/diez-clasicos/") return pathOf({ view: "clasicos" });
    if (u.pathname === "/biblioteca/" || u.pathname === "/") return pathOf();
    const match = /^\/(?:biblioteca|audiolibros)\/([a-z0-9-]{1,128})\/$/.exec(u.pathname);
    if (!match) return null;
    const id = match[1];
    if (u.searchParams.has("pista") || u.hash === "#audiolibro" || u.pathname.startsWith("/audiolibros/")) {
      const n = number(u.searchParams.get("pista"), 1, 1000);
      return audioPath(id, n || 1, number(u.searchParams.get("segundo"), 0));
    }
    const unit = u.hash.slice(1);
    return bookPath(id, safeKey(unit) ? unit : null);
  } catch {
    return null;
  }
}
export function sourceUrl(entry: LibraryEntry, unit?: string | null, n?: number, second = 0) {
  if (entry.external) return entry.href;
  const url = new URL(entry.href, site);
  if (url.origin !== site) return appSite + bookPath(entry.id);
  if (n) {
    url.searchParams.set("pista", String(n));
    url.searchParams.set("segundo", String(Math.max(0, Math.floor(second))));
    if (entry.units?.length) url.hash = "audiolibro";
  } else if (unit && safeKey(unit)) url.hash = unit;
  return url.href;
}
export function studyPath(id: string, fields: Fields = {}) {
  const q = new URLSearchParams({ tab: "studies", vp: id });
  for (const [key, value] of Object.entries(fields))
    if (value !== undefined && value !== null && value !== "") q.set(key, String(value));
  return "/training?" + q;
}
export function duration(seconds: number) {
  const value = Math.max(0, Math.floor(seconds || 0));
  const h = Math.floor(value / 3600),
    m = Math.floor((value % 3600) / 60);
  return (h ? h + ":" + String(m).padStart(2, "0") : String(m)) + ":" + String(value % 60).padStart(2, "0");
}
export function sameScope(a: { accountId: string; churchId: string }, b: typeof a) {
  return a.accountId === b.accountId && a.churchId === b.churchId;
}
export function imageFor(item: LibraryEntry) {
  const src = item.thumbnail || item.cover;
  if (!src) return "";
  if (/^\/(?:assets\/(?:miniaturas\/)?|libros\/)[\w.-]+\.(webp|jpe?g|png)$/.test(src)) return site + src;
  if (item.videoId && src === "https://i.ytimg.com/vi/" + item.videoId + "/maxresdefault.jpg") return src;
  return "";
}

export function videoFor(e: LibraryEntry) {
  if (e.videoId && /^[\w-]{11}$/.test(e.videoId) && e.embeddable !== false) return e.videoId;
  if (e.external && e.href.startsWith("https://www.youtube.com/watch?")) {
    const id = new URL(e.href).searchParams.get("v");
    if (id && /^[\w-]{11}$/.test(id)) return id;
  }
  return "";
}
