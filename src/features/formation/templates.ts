import { choose, dayString, type Lang, type Week, type Catalog, type Draft, type Shelf } from "./model";

export function newId() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  return Array.from(
    bytes,
    (b, i) => ([4, 6, 8, 10].includes(i) ? "-" : "") + b.toString(16).padStart(2, "0"),
  ).join("");
}

export function blankWeek(lang: Lang, n = 1): Week {
  return {
    name: (lang === "es" ? "Semana " : "Week ") + n,
    question: "",
    passage: "",
    resource: null,
    unit: null,
    track: null,
    audio: false,
    book: 43,
    chapter: 1,
    verse: 14,
    edition: "ambas",
  };
}
export function blankDraft(data: Shelf, lang: Lang, group?: string | null): Draft {
  return {
    id: newId(),
    revision: 0,
    title: "",
    ministryId:
      data.groups.find((g) => g.id === group)?.id ?? (data.admin ? null : (data.groups[0]?.id ?? null)),
    firstDay: dayString(new Date()),
    weeks: [blankWeek(lang)],
    sermonId: null,
  };
}
export function template(lang: Lang, catalog: Catalog) {
  const es = lang === "es";
  const parts: [string, string, number, number, number, string][] = [
    [
      es ? "La encarnación" : "The incarnation",
      "atanasio-encarnacion-del-verbo",
      43,
      1,
      14,
      es
        ? "¿Qué afirma Juan sobre la humanidad y la gloria del Verbo? ¿Cómo te ayuda Atanasio a explicar ambas cosas?"
        : "What does John say about the humanity and glory of the Word? How does Athanasius help you explain both?",
    ],
    [
      es ? "La cruz" : "The cross",
      "ryle-la-cruz",
      48,
      6,
      14,
      es
        ? "¿De qué se gloriaba Pablo? ¿Qué cambiaría esta semana si nuestra confianza estuviera en la cruz de Cristo?"
        : "What did Paul boast in? What would change this week if we placed our confidence in the cross of Christ?",
    ],
    [
      es ? "La gracia" : "Grace",
      "spurgeon-la-ley-y-la-gracia",
      45,
      5,
      20,
      es
        ? "Según Pablo, ¿qué efecto tuvo la ley? ¿Cómo explicarías la respuesta de la gracia sin minimizar el pecado?"
        : "What effect did the law have according to Paul? How can we explain grace without minimizing sin?",
    ],
    [
      es ? "La iglesia" : "The church",
      "episodio-J_9KxjdtiZk",
      49,
      2,
      20,
      es
        ? "Lee Efesios 2:19–22. ¿Qué imagen utiliza Pablo para hablar de la iglesia? ¿Qué implica que Cristo sea la piedra angular?"
        : "Read Ephesians 2:19–22. How does Paul describe the church? What does it mean for Christ to be the cornerstone?",
    ],
  ];
  return parts.map(([name, id, book, chapter, verse, question]) => {
    const w = { ...blankWeek(lang), name, book, chapter, verse, question };
    const m = catalog.entries.find((e) => e.id === id);
    return m ? choose(w, m) : { ...w, passage: catalog.books[book - 1].name + " " + chapter + ":" + verse };
  });
}
