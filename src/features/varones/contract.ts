// VARONES v2 metadata. Relative paths resolve against https://varonespodcast.com.
// Study preparation continues to use the approved v1 subset (entry.study).
export type LibraryFormat = "Audiolibro" | "Biblia" | "Libro" | "Confesión" | "Catecismo" | "Episodio" |
  "Artículo" | "Audio" | "Colección" | "Predicación" | "Lectura";
export type LibraryMode = "audio" | "bilingue" | "epub" | "pdf" | "lectura";
export type LibraryTrack = { n: number; name: string; time: number; unit: string | null; src: string };
export type LibraryUnit = { id: string; name: string };
export type LibraryBook = { name: string; aliases: string; chapters: number[]; lbla: number[] };
export type LibraryEntry = {
  id: string; title: string; author: string; type: LibraryFormat; topic: string;
  description: string; source: string; language: "Español" | "Inglés"; href: string;
  external: boolean; study: boolean; modes: LibraryMode[];
  featuredTitle?: string; collection?: "diez-clasicos"; cover?: string; thumbnail?: string;
  epub?: string; pdf?: string; bibleVersion?: "RVR1960" | "LBLA";
  videoId?: string; embeddable?: boolean; date?: string; duration?: string;
  moments?: { seconds: number; title: string }[]; related?: { id: string; note: string }[];
  units?: LibraryUnit[]; tracks?: LibraryTrack[];
};
export type LibraryCatalog = { version: 2; books: LibraryBook[]; entries: LibraryEntry[] };
export type LibraryState = {
  churchId: string; churchName: string; enabled: boolean; admin: boolean;
  canPrepare: boolean; backup: boolean; catalog: LibraryCatalog | null;
};
export type LibraryBlock = { kind: "p" | "heading" | "note" | "list" | "quote"; text: string; english?: string };
export type LibrarySection = { id: string; title: string; label: string; group?: string; blocks: LibraryBlock[] };
// /tchurch/lecturas/<entry.id>.json, served by VARONES for the 26 internal readers.
export type LibraryReading = {
  id: string; title: string; author: string; source: string;
  intro: string[]; credits: string[]; sections: LibrarySection[];
};
// The chapter shape is for the embedded VARONES viewer only, not part of /api/formation/library.
export type LibraryBibleChapter = { RVR1960: string[]; LBLA: string[] };
