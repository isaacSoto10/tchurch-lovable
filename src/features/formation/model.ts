/** Shared destination and calendar rules for Tchurch web and both mobile shells. */
export type Lang = "es" | "en";
export type Edition = "RVR1960" | "LBLA" | "ambas";
export type Material = {
  id: string;
  title: string;
  author: string;
  type: string;
  topic: string;
  href: string;
  duration?: string;
  units?: { id: string; name: string }[];
  tracks?: { n: number; name: string; time: number; unit: string | null }[];
};
export type Catalog = {
  version: 1;
  books: { name: string; chapters: number[]; lbla: number[] }[];
  entries: Material[];
};
export type Week = {
  name: string;
  question: string;
  passage: string;
  resource: string | null;
  unit: string | null;
  track: number | null;
  audio: boolean;
  book: number;
  chapter: number;
  verse: number;
  edition: Edition;
};
export type Sermon = { id: string; title: string; scripture: string };
export type Draft = {
  id: string;
  revision: number;
  title: string;
  ministryId: string | null;
  firstDay: string;
  weeks: Week[];
  sermonId: string | null;
};
export type Plan = Draft & {
  groupName: string | null;
  published: boolean;
  canEdit: boolean;
  completed: number[];
  met: number[];
  sermon: Sermon | null;
};
export type Group = { id: string; name: string };
export type Shelf = {
  churchId: string;
  churchName: string;
  admin: boolean;
  groups: Group[];
  plans: Plan[];
  catalog: Catalog | null;
  backup: boolean;
  source: Sermon | null;
  varones: boolean;
};
export type Visit = {
  id: string;
  revision: number;
  name: string;
  phone: string | null;
  email: string | null;
  ownerId: string | null;
  nextStep: string | null;
  consentAt: string;
  dueAt: string;
  contactedAt: string | null;
};
export type VisitInbox = {
  churchId: string;
  churchName: string;
  slug: string;
  enabled: boolean;
  userId: string;
  visits: Visit[];
  owners: Group[];
};
export type Report = {
  churchId: string;
  churchName: string;
  from: string;
  until: string;
  services: number;
  accepted: number;
  pending: number;
  declined: number;
  requests: number;
  onTime: number;
  unanswered: number;
  overdue: number;
  planned: number;
  meetings: number;
  groups: number;
};
export type Destination = {
  kind: "bible" | "audio" | "read" | "episode" | "sermon";
  title: string;
  url: string;
};

export const origin = "https://varonespodcast.com";
export const appOrigin = "https://www.tchurchapp.com";
export function dayString(date: Date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}
export function stepDays(day: string, n: number) {
  const date = new Date(day + "T12:00:00");
  if (!Number.isFinite(date.getTime())) return "";
  date.setDate(date.getDate() + n);
  return dayString(date);
}
export function dateLabel(day: string, lang: Lang) {
  return day
    ? new Date(day + "T12:00:00").toLocaleDateString(lang === "es" ? "es-US" : "en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "";
}
export function normalized(s: string) {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}
export function resourceFor(w: Week, catalog: Catalog | null) {
  return catalog?.entries.find((e) => e.id === w.resource);
}
export function trackFor(w: Week, m: Material) {
  return m.tracks?.find((t) => (w.unit ? t.unit === w.unit : t.n === w.track));
}
export function reference(w: Week, catalog: Catalog | null) {
  const book = w.resource && catalog?.books[w.book - 1];
  return book ? book.name + " " + w.chapter + (w.verse ? ":" + w.verse : "") : w.passage.trim();
}
export function verseCount(w: Week, catalog: Catalog) {
  const b = catalog.books[w.book - 1];
  const r = b?.chapters[w.chapter - 1] ?? 0;
  const l = b?.lbla[w.chapter - 1] ?? r;
  return w.edition === "ambas" ? Math.max(r, l) : w.edition === "LBLA" ? l : r;
}
export function validMaterial(w: Week, catalog: Catalog | null) {
  if (!w.resource) return !w.unit && !w.track && !w.audio;
  const m = resourceFor(w, catalog);
  if (!m || !catalog || !verseCount(w, catalog) || w.verse > verseCount(w, catalog)) return false;
  if (m.units?.length ? !m.units.some((u) => u.id === w.unit) : w.unit !== null) return false;
  const track = trackFor(w, m);
  return (
    (!w.audio || Boolean(track)) &&
    w.track === (track?.n ?? null) &&
    (m.type !== "Audiolibro" || (w.audio && Boolean(track)))
  );
}
export function choose(w: Week, entry?: Material, unit?: string, number?: number): Week {
  const byNumber = entry?.tracks?.find((t) => t.n === number);
  const section = entry?.units?.find((u) => u.id === (unit || byNumber?.unit)) ?? entry?.units?.[0];
  const track = section
    ? entry?.tracks?.find((t) => t.unit === section.id)
    : (byNumber ?? entry?.tracks?.[0]);
  const edition = entry?.type === "Biblia" ? (entry.href.endsWith("LBLA") ? "LBLA" : "RVR1960") : w.edition;
  return {
    ...w,
    resource: entry?.id ?? null,
    unit: section?.id ?? null,
    track: track?.n ?? null,
    audio: Boolean(track),
    edition,
  };
}
export function clampVerse(w: Week, c: Catalog): Week {
  const book = c.books[w.book - 1] ? w.book : 1;
  const chapter = Math.min(c.books[book - 1].chapters.length, Math.max(1, w.chapter));
  const next = { ...w, book, chapter };
  return { ...next, verse: Math.max(0, Math.min(verseCount(next, c), w.verse)) };
}
export function fromSource(w: Week, catalog: Catalog, params: URLSearchParams) {
  const entry = catalog.entries.find((e) => e.id === params.get("vp"));
  if (!entry) return null;
  const n = (k: string, fallback: number) => {
    const value = Number(params.get(k));
    return Number.isSafeInteger(value) && value > 0 ? value : fallback;
  };
  const next = choose(
    { ...w, name: entry.title.slice(0, 120) },
    entry,
    params.get("unit") || undefined,
    n("pista", 1),
  );
  if (entry.type !== "Biblia") return next;
  return clampVerse(
    {
      ...next,
      book: n("libro", 43),
      chapter: n("capitulo", 1),
      verse: n("versiculo", 0),
      edition: params.get("version") === "ambas" ? "ambas" : next.edition,
    },
    catalog,
  );
}
export function destinations(w: Week, catalog: Catalog | null, lang: Lang, sermon?: Sermon | null) {
  const es = lang === "es";
  const result: Destination[] = [];
  if (sermon)
    result.push({
      kind: "sermon",
      title: es ? "Ver sermón" : "Open sermon",
      url: appOrigin + "/media/" + encodeURIComponent(sermon.id),
    });
  const m = resourceFor(w, catalog);
  if (!m || !validMaterial(w, catalog)) return result;
  const bible = new URL("/biblia/", origin);
  bible.searchParams.set("version", w.edition);
  bible.searchParams.set("libro", String(w.book));
  bible.searchParams.set("capitulo", String(w.chapter));
  if (w.verse) bible.searchParams.set("versiculo", String(w.verse));
  result.push({
    kind: "bible",
    title:
      (es ? "Leer " : "Read ") +
      reference(w, catalog) +
      " · " +
      (w.edition === "ambas" ? "RVR1960 + LBLA" : w.edition),
    url: bible.href,
  });
  // Reconstruct known routes from IDs. Never follow user-supplied URLs, even from the metadata feed.
  if (m.type === "Episodio") {
    result.push({
      kind: "episode",
      title: (es ? "Ver episodio opcional" : "Optional episode") + (m.duration ? " · " + m.duration : ""),
      url: origin + "/episodios/#" + encodeURIComponent(m.id),
    });
  }
  const base =
    origin + (m.type === "Audiolibro" ? "/audiolibros/" : "/biblioteca/") + encodeURIComponent(m.id) + "/";
  if (w.unit) {
    const index = m.units?.findIndex((u) => u.id === w.unit) ?? -1;
    result.push({
      kind: "read",
      title:
        (m.units?.length ?? 0) > 1
          ? (es ? "Leer sección " : "Read section ") + (index + 1)
          : es
            ? "Abrir lectura"
            : "Open reading",
      url: base + "#" + encodeURIComponent(w.unit),
    });
  }
  const t = trackFor(w, m);
  if (w.audio && t) {
    const time = Math.floor(t.time / 60) + ":" + String(t.time % 60).padStart(2, "0");
    result.push({
      kind: "audio",
      title: (es ? "Escuchar" : "Listen") + " · " + time,
      url: base + "?pista=" + t.n + "&segundo=0" + (w.unit ? "#audiolibro" : ""),
    });
  }
  return result;
}
export function detail(w: Week, catalog: Catalog | null) {
  const m = resourceFor(w, catalog);
  return m
    ? [
        m.author,
        m.units?.find((u) => u.id === w.unit)?.name ||
          trackFor(w, m)?.name ||
          (m.type === "Episodio" ? m.topic : ""),
      ]
        .filter(Boolean)
        .join(" · ")
    : "";
}
export function asText(
  draft: Draft,
  group: string,
  catalog: Catalog | null,
  lang: Lang,
  sermon?: Sermon | null,
  only?: number,
) {
  const es = lang === "es";
  return draft.weeks
    .map((w, i) =>
      only == null || i === only
        ? [
            draft.title,
            group + " · " + dateLabel(stepDays(draft.firstDay, 7 * i), lang),
            (es ? "Semana " : "Week ") + (i + 1) + " · " + w.name,
            reference(w, catalog),
            sermon?.title,
            resourceFor(w, catalog)?.title,
            detail(w, catalog),
            ...destinations(w, catalog, lang, sermon).map((d) => d.title + "\n" + d.url),
            (es ? "Para conversar" : "For discussion") + "\n" + w.question.trim(),
            w.resource ? "VARONES con Isaac Soto · varonespodcast.com" : "",
          ]
            .filter(Boolean)
            .join("\n\n")
        : "",
    )
    .filter(Boolean)
    .join("\n\n────────────\n\n");
}
