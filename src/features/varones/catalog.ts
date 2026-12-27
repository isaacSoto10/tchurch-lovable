import type { LibraryEntry } from "./contract";
import type { Page } from "./routes";
import { normalized } from "./routes";
export type Filters = {
  q: string;
  language: string;
  author: string;
  mode: string;
  topic: string;
  kind: string;
  order: string;
  internal: boolean;
};
export const emptyFilters: Filters = {
  q: "",
  language: "",
  author: "",
  mode: "",
  topic: "",
  kind: "",
  order: "",
  internal: false,
};
const terms = new WeakMap<LibraryEntry, { title: string; author: string; all: string }>();
function index(entry: LibraryEntry) {
  const cached = terms.get(entry);
  if (cached) return cached;
  const title = normalized(entry.title);
  const author = normalized(entry.author);
  const all = normalized(
    [
      title,
      author,
      entry.featuredTitle,
      entry.topic,
      entry.type,
      entry.source,
      entry.description,
      ...entry.modes,
    ].join(" "),
  );
  const result = { title, author, all };
  terms.set(entry, result);
  return result;
}

export function rowsFor(entries: LibraryEntry[], view: Page) {
  return entries.filter((e) => {
    if (view === "audio") return !!e.tracks?.length || e.type === "Audio";
    if (view === "episodes") return !!e.videoId;
    if (view === "clasicos") return e.collection === "diez-clasicos";
    return true;
  });
}
export function refined(entries: LibraryEntry[], f: Filters) {
  const words = normalized(f.q).split(/\s+/).filter(Boolean);
  const result = entries.filter(
    (e) =>
      (!f.internal || !e.external) &&
      (!f.language || f.language === e.language) &&
      (!f.author || e.author === f.author) &&
      (!f.kind || e.type === f.kind) &&
      (!f.topic || e.topic === f.topic) &&
      (!f.mode || e.modes.some((v) => v === f.mode)) &&
      (!words.length || words.every((w) => index(e).all.includes(w))),
  );
  if (!f.order && words.length) {
    const query = normalized(f.q);
    const relevance = (entry: LibraryEntry) => {
      const { title, author } = index(entry);
      if (title === query) return 1000;
      return words.reduce(
        (score, word) => score + (title.includes(word) ? 5 : author.includes(word) ? 3 : 0),
        0,
      );
    };
    result.sort((a, b) => relevance(b) - relevance(a));
  }
  if (f.order === "az") result.sort((a, b) => a.title.localeCompare(b.title, "es"));
  if (f.order === "author")
    result.sort((a, b) => a.author.localeCompare(b.author, "es") || a.title.localeCompare(b.title, "es"));
  if (f.order === "old" || f.order === "new")
    result.sort((a, b) => (b.date || "").localeCompare(a.date || "") * (f.order === "old" ? -1 : 1));
  if (f.order === "short" || f.order === "long") {
    const time = (e: LibraryEntry) =>
      e.tracks?.reduce((a, b) => a + b.time, 0) ||
      e.duration?.split(":").reduce((n, v) => n * 60 + Number(v), 0) ||
      0;
    result.sort((a, b) => (time(a) - time(b)) * (f.order === "short" ? 1 : -1));
  }
  return result;
}
