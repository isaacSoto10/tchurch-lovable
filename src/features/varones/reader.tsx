"use client";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type { LibraryBlock, LibraryBook, LibraryEntry, LibraryReading, LibrarySection } from "./contract";
import { site, type LibraryRuntime } from "./runtime";
import {
  audioPath,
  bookPath,
  citation,
  duration,
  normalized,
  passagePath,
  pathOf,
  sourceUrl,
  studyPath,
} from "./routes";
import {
  offlineBook,
  preferences,
  readMark,
  remember,
  storeBook,
  validReading,
  writeValue,
  type OfflineBook,
  type ReadingMark,
  type ViewPrefs,
} from "./shelf";
import { Dialog, Save, Share, Study } from "./tools";
import { FileControl } from "./frames";
import { Icon } from "./icons";
import { usePlayer } from "./player";

const idle = () => () => undefined;
const downloads = new Map<string, Promise<LibraryReading>>();
const recent = new Map<string, LibraryReading>();
function fetchReading(e: LibraryEntry) {
  const old = recent.get(e.id);
  if (old && validReading(e, old)) return Promise.resolve(old);
  const loading = downloads.get(e.id);
  if (loading) return loading;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 18000);
  const request = fetch(site + "/tchurch/lecturas/" + encodeURIComponent(e.id) + ".json", {
    credentials: "omit",
    redirect: "error",
    referrerPolicy: "no-referrer",
    signal: controller.signal,
  })
    .then(async (response) => {
      if (!response.ok || Number(response.headers.get("content-length")) > 3_145_728)
        throw new Error("Invalid book");
      const text = await response.text();
      if (text.length > 3_145_728) throw new Error("Large book");
      const reading = JSON.parse(text) as LibraryReading;
      if (!validReading(e, reading)) throw new Error("Book unavailable");
      recent.set(e.id, reading);
      while (recent.size > 3) recent.delete(recent.keys().next().value!);
      return reading;
    })
    .finally(() => {
      clearTimeout(timeout);
      downloads.delete(e.id);
    });
  downloads.set(e.id, request);
  return request;
}

export function Reader({
  rt,
  entry,
  books,
  canPrepare,
  offline,
  onDownload,
}: {
  rt: LibraryRuntime;
  entry: LibraryEntry;
  books: LibraryBook[];
  canPrepare: boolean;
  offline?: OfflineBook;
  onDownload: () => void;
}) {
  const [data, setData] = useState<LibraryReading | undefined>(offline?.reading);
  const [failure, failed] = useState(false);
  const [cached, setCached] = useState(!!offline);
  const [usingCopy, setUsingCopy] = useState(!!offline);
  const [version, set] = useState(0);
  const es = rt.lang === "es";
  useEffect(() => {
    if (offline) return;
    let cancelled = false;
    const local = offlineBook(rt.scope, entry.id).catch(() => null);
    void local.then((v) => {
      if (!cancelled) setCached(!!v);
    });
    void fetchReading(entry)
      .then((reading) => {
        if (!cancelled) {
          setData(reading);
          setUsingCopy(false);
        }
      })
      .catch(async () => {
        const stored = await local;
        if (cancelled) return;
        if (stored) {
          setData(stored.reading);
          setUsingCopy(true);
        } else failed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [entry, offline, rt.scope, version]);
  if (!data)
    return (
      <div className="vp-message" aria-live="polite">
        <strong>{entry.title}</strong>
        <span>
          {failure
            ? es
              ? "No se pudo cargar la lectura."
              : "The reading could not be loaded."
            : es
              ? "Cargando lectura…"
              : "Loading book…"}
        </span>
        {failure && (
          <button
            type="button"
            className="vp-btn"
            onClick={() => {
              failed(false);
              set((n) => n + 1);
            }}
          >
            {es ? "Reintentar" : "Retry"}
          </button>
        )}
      </div>
    );
  return (
    <Text
      rt={rt}
      entry={entry}
      data={data}
      books={books}
      canPrepare={canPrepare}
      cached={cached}
      usingCopy={usingCopy}
      offline={!!offline}
      onDownload={(enabled) => {
        setCached(enabled);
        onDownload();
      }}
    />
  );
}
function highlight(value: string, query: string) {
  const term = normalized(query);
  if (!term) return value;
  const hits: ReactNode[] = [];
  const base = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  let cursor = 0;
  while (cursor < base.length) {
    const idx = base.indexOf(term, cursor);
    if (idx < 0) break;
    hits.push(value.slice(cursor, idx), <mark key={idx}>{value.slice(idx, idx + term.length)}</mark>);
    cursor = idx + term.length;
  }
  hits.push(value.slice(cursor));
  return hits;
}
function Body({
  unit,
  showBoth,
  books,
  rt,
  term,
}: {
  unit: LibrarySection;
  showBoth: boolean;
  books: LibraryBook[];
  rt: LibraryRuntime;
  term: string;
}) {
  function linkText(text: string) {
    const parts = text.split(
      /((?:[1-3]\s*)?[\p{Lu}][\p{L}]+(?: de los Cantares)?\.?\s+\d{1,3}:\d{1,3}(?:[–-]\d{1,3})?)/gu,
    );
    return parts.map((part, i) => {
      const ref = i % 2 === 1 ? citation(part, books) : null;
      return ref ? (
        <button type="button" key={i} className="vp-ref" onClick={() => rt.go(passagePath(ref))}>
          {part}
        </button>
      ) : (
        <span key={i}>{highlight(part, term)}</span>
      );
    });
  }
  function para(block: LibraryBlock, i: number) {
    const Tag = block.kind === "heading" ? "h3" : block.kind === "quote" ? "blockquote" : "p";
    return (
      <Tag key={i} className={"vp-" + block.kind}>
        {linkText(block.text)}
      </Tag>
    );
  }
  if (!showBoth) return <>{unit.blocks.map(para)}</>;
  const rows: { texts: LibraryBlock[]; english?: string }[] = [];
  for (const b of unit.blocks) {
    if (b.english || !rows.length) rows.push({ texts: [b], english: b.english });
    else rows[rows.length - 1].texts.push(b);
  }
  return (
    <>
      {rows.map((row, i) => (
        <div className="vp-both" key={i}>
          <div lang="es">{row.texts.map(para)}</div>
          {row.english && <p lang="en">{highlight(row.english, term)}</p>}
        </div>
      ))}
    </>
  );
}
function Text({
  entry: e,
  data,
  rt,
  canPrepare,
  books,
  usingCopy,
  cached,
  onDownload,
  offline,
}: {
  entry: LibraryEntry;
  data: LibraryReading;
  rt: LibraryRuntime;
  canPrepare: boolean;
  books: LibraryBook[];
  usingCopy: boolean;
  cached: boolean;
  onDownload: (enabled: boolean) => void;
  offline: boolean;
}) {
  const es = rt.lang === "es";
  const sections = data.sections;
  const requested = new URLSearchParams(rt.query).get("unit");
  const [mark, setMark] = useState(() => readMark(rt.scope, e.id));
  const [index, select] = useState(() =>
    Math.max(
      0,
      sections.findIndex((s) => s.id === (requested || mark.last || mark.pin)),
    ),
  );
  const [style, setStyle] = useState(() => preferences(rt.scope));
  const [modal, open] = useState<"style" | "index" | "files" | null>(null);
  const [busy, lock] = useState(false);
  const [notice, set] = useState("");
  const [term, setTerm] = useState("");
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState("");
  const [onlyNew, setNew] = useState(false);
  const player = usePlayer()?.transport;
  const top = useRef<HTMLDivElement>(null);
  const current = sections[index];
  const paired = e.modes.includes("bilingue");
  const read = mark.done.includes(current.id);
  const track = e.tracks?.find((t) => t.unit === current.id);
  const isPlaying = useSyncExternalStore(
    player?.listen || idle,
    () => {
      const state = player?.snapshot();
      return !!track && state?.entry?.id === e.id && state.n === track.n && !state.paused;
    },
    () => false,
  );
  const pin = sections.findIndex((s) => s.id === mark.pin);
  const store = useCallback(
    (next: ReadingMark) => {
      setMark(next);
      if (!writeValue(rt.scope, "reading:" + e.id, next))
        set(es ? "Avance guardado solo durante la sesión." : "Progress is saved in memory only.");
    },
    [rt.scope, e.id, es],
  );
  useEffect(() => {
    const active = readMark(rt.scope, e.id);
    writeValue(rt.scope, "reading:" + e.id, { ...active, last: current.id }, false);
    remember(rt.scope, {
      id: e.id,
      kind: "reading",
      path: bookPath(e.id, current.id),
      title: e.title,
      label: current.label + " · " + current.title,
    });
  }, [current, e.id, e.title, rt.scope]);
  const groups = useMemo(
    () => [...new Set(sections.map((s) => s.group).filter((g): g is string => !!g))],
    [sections],
  );
  const indexed = useMemo(
    () =>
      modal === "index"
        ? sections.map((s) =>
            normalized(
              [
                s.title,
                s.group,
                s.label,
                ...s.blocks.map((b) => b.text + (style.parallel ? " " + (b.english || "") : "")),
              ].join(" "),
            ),
          )
        : [],
    [sections, modal, style.parallel],
  );
  const text = normalized(query);
  const parts = text.split(/\s+/);
  const ordinal = /^(?:(?:pregunta|seccion|capitulo|articulo)\s+)?(\d+)$/.exec(text);
  const nav = sections
    .map((s, i) => ({ s, i }))
    .filter(
      ({ s, i }) =>
        (!onlyNew || !mark.done.includes(s.id)) &&
        (!group || s.group === group) &&
        (!text ||
          (ordinal
            ? Number(s.label.match(/\d+/)?.[0] || i + 1) === Number(ordinal[1])
            : parts.every((t) => indexed[i]?.includes(t)))),
    );
  const nextNew = sections.findIndex((s, i) => i > index && !mark.done.includes(s.id));
  const remaining = nextNew >= 0 ? nextNew : sections.findIndex((s) => !mark.done.includes(s.id));
  function move(i: number, term = "") {
    if (!sections[i]) return;
    select(i);
    open(null);
    setTerm(term);
    set("");
    requestAnimationFrame(() => {
      top.current?.scrollIntoView({ block: "start" });
      top.current?.focus({ preventScroll: true });
    });
  }
  function changeStyle(patch: Partial<ViewPrefs>) {
    const prefs = { ...style, ...patch };
    setStyle(prefs);
    writeValue(rt.scope, "prefs", prefs, false);
  }
  async function saveOffline() {
    if (busy) return;
    lock(true);
    try {
      await storeBook(rt.scope, e, cached ? null : data);
      onDownload(!cached);
      set(
        cached
          ? es
            ? "Copia eliminada."
            : "Copy removed."
          : es
            ? "Texto disponible sin conexión en este dispositivo."
            : "Text saved for offline reading on this device.",
      );
    } catch {
      set(
        es
          ? "No se pudo cambiar la copia. Revisa el espacio disponible."
          : "Unable to save the text. Check your available storage.",
      );
    } finally {
      lock(false);
    }
  }
  return (
    <div className="vp-reading vp-stack" data-tone={style.tone}>
      <div className="vp-line">
        <div>
          <small className="vp-eyebrow">
            {e.type} · {e.author}
          </small>
          <h1 className="vp-subtitle">{e.title}</h1>
        </div>
        <div className="vp-actions">
          <Save
            rt={rt}
            place={{ id: e.id, title: e.title, label: e.author, kind: "reading", path: bookPath(e.id) }}
          />
          <Share rt={rt} url={sourceUrl(e, current.id)} title={e.title + " · " + current.label} />
          {canPrepare && e.study && <Study rt={rt} href={studyPath(e.id, { unit: current.id })} />}
        </div>
      </div>
      <div className="vp-reading-tools">
        <button type="button" data-vp="contents" className="vp-btn vp-dark" onClick={() => open("index")}>
          <Icon name="list" />
          {es ? "Índice y búsqueda" : "Contents and search"}
        </button>
        {track && !offline && (
          <button
            type="button"
            data-vp="listen"
            className="vp-btn vp-gold"
            onClick={() => {
              const snapshot = player?.snapshot();
              if (snapshot?.entry?.id === e.id && snapshot?.n === track.n) player?.toggle();
              else player?.start(e, track.n);
            }}
          >
            <Icon name={isPlaying ? "pause" : "audio"} />
            {isPlaying ? (es ? "Pausar" : "Pause") : es ? "Escuchar" : "Listen"} · {duration(track.time)}
          </button>
        )}
        {track && !offline && (
          <button
            type="button"
            className="vp-btn"
            data-vp="audio"
            onClick={() => rt.go(audioPath(e.id, track.n))}
          >
            <Icon name="play" size={15} />
            {es ? "Reproductor" : "Player"}
          </button>
        )}
        {paired && (
          <button
            type="button"
            className="vp-btn"
            aria-pressed={style.parallel}
            data-vp="bilingual"
            onClick={() => changeStyle({ parallel: !style.parallel })}
          >
            <Icon name="layout" />
            ES / EN
          </button>
        )}
        <button
          type="button"
          className="vp-btn"
          data-vp="style"
          onClick={() => open("style")}
          aria-label={es ? "Texto y fondo" : "Text and theme"}
        >
          Aa
        </button>
        <button type="button" className="vp-btn" data-vp="files" onClick={() => open("files")}>
          <Icon name="download" />
          {es ? "Descargas" : "Downloads"}
        </button>
      </div>
      <div className="vp-line">
        <span className="vp-note">
          {es ? "Estudiadas" : "Studied"} · {mark.done.length} / {sections.length}
        </span>
        <progress
          aria-label={es ? "Secciones estudiadas" : "Sections studied"}
          value={mark.done.length}
          max={sections.length}
        />
        {pin >= 0 && pin !== index && (
          <button className="vp-link" type="button" onClick={() => move(pin)}>
            {es ? "Ir a mi marca" : "Go to bookmark"} · {sections[pin].label}
          </button>
        )}
      </div>
      {usingCopy && (
        <p className="vp-message">
          {es
            ? "Estás leyendo la copia guardada. Los audios necesitan conexión."
            : "Reading your saved copy. Audio requires a connection."}
        </p>
      )}
      {requested && !sections.some((s) => s.id === requested) && (
        <p className="vp-warning">
          {es ? "Esa sección no existe. Consulta el índice." : "Section not found. Open the contents."}
        </p>
      )}
      {notice && (
        <p role="status" className="vp-note">
          {notice}
        </p>
      )}
      <div className="vp-paper" ref={top} tabIndex={-1} data-vp="text">
        <div className="vp-line">
          <small className="vp-eyebrow">{[current.group, current.label].filter(Boolean).join(" · ")}</small>
          <div className="vp-actions">
            <button
              type="button"
              className="vp-icon"
              aria-label={es ? "Sección anterior" : "Previous section"}
              disabled={!index}
              onClick={() => move(index - 1)}
            >
              <Icon name="back" />
            </button>
            <span>
              {index + 1} / {sections.length}
            </span>
            <button
              type="button"
              data-vp="next-section"
              className="vp-icon"
              aria-label={es ? "Sección siguiente" : "Next section"}
              disabled={index + 1 >= sections.length}
              onClick={() => move(index + 1)}
            >
              <Icon name="arrow" />
            </button>
          </div>
        </div>
        <div
          className={"vp-text" + (style.parallel && paired ? " vp-parallel" : "")}
          lang="es"
          style={{ fontSize: style.size, lineHeight: style.space ? 2 : 1.68 }}
        >
          <h2>{current.title}</h2>
          {index === 0 && data.intro.length > 0 && (
            <details>
              <summary>{es ? "Sobre esta obra" : "About this work"}</summary>
              {data.intro.map((s, i) => (
                <p key={i}>{s}</p>
              ))}
            </details>
          )}
          {term && (
            <button type="button" className="vp-link" onClick={() => setTerm("")}>
              {es ? "Quitar resaltado" : "Remove highlight"} · {term}
              <Icon name="close" size={16} />
            </button>
          )}
          <Body unit={current} showBoth={paired && style.parallel} books={books} rt={rt} term={term} />
        </div>
        <div className="vp-line vp-reading-end">
          <button
            type="button"
            className="vp-btn"
            data-vp="complete"
            aria-pressed={read}
            onClick={() =>
              store({
                ...mark,
                last: current.id,
                done: read ? mark.done.filter((v) => v !== current.id) : [...mark.done, current.id],
              })
            }
          >
            <Icon name="check" />
            {read ? (es ? "Estudiada" : "Studied") : es ? "Marcar como estudiada" : "Mark as studied"}
          </button>
          <button
            type="button"
            className="vp-btn"
            data-vp="pin"
            aria-pressed={pin === index}
            onClick={() => store({ ...mark, last: current.id, pin: pin === index ? undefined : current.id })}
          >
            <Icon name={pin === index ? "marked" : "mark"} />
            {pin === index
              ? es
                ? "Quitar marca"
                : "Remove bookmark"
              : es
                ? "Marcar mi lugar"
                : "Bookmark this section"}
          </button>
          <button
            type="button"
            className="vp-btn vp-dark"
            disabled={index + 1 === sections.length}
            onClick={() => move(index + 1)}
          >
            {es ? "Continuar" : "Continue"}
            <Icon name="arrow" />
          </button>
        </div>
      </div>
      <details className="vp-credits">
        <summary>{es ? "Edición y créditos" : "Edition and credits"}</summary>
        <p>{e.source}</p>
        {data.credits.map((c, i) => (
          <p key={i}>{c}</p>
        ))}
      </details>
      {modal === "index" && (
        <Dialog rt={rt} title={es ? "Índice de la obra" : "Contents"} close={() => open(null)} large>
          <div className="vp-stack vp-sticky">
            <label className="vp-search">
              <Icon name="search" />
              <input
                type="search"
                autoComplete="off"
                placeholder={es ? "Busca una palabra o un número" : "Search by word or number"}
                data-first=""
                aria-label={es ? "Buscar en la obra" : "Find in this book"}
                value={query}
                onChange={(ev) => setQuery(ev.target.value)}
              />
            </label>
            {groups.length > 1 && (
              <label>
                <span className="vp-sr">{es ? "Parte" : "Part"}</span>
                <select value={group} onChange={(ev) => setGroup(ev.target.value)}>
                  <option value="">{es ? "Todas las partes" : "All parts"}</option>
                  {groups.map((g) => (
                    <option key={g}>{g}</option>
                  ))}
                </select>
              </label>
            )}
            <div className="vp-line">
              <span role="status" className="vp-note">
                {nav.length} / {sections.length}
              </span>
              <button
                type="button"
                className="vp-link"
                aria-pressed={onlyNew}
                onClick={() => setNew(!onlyNew)}
              >
                {onlyNew ? <Icon name="check" /> : null}
                {es ? "Solo pendientes" : "Unread only"}
              </button>
              {remaining >= 0 && (
                <button type="button" className="vp-link" onClick={() => move(remaining)}>
                  {es ? "Siguiente pendiente" : "Next unread"} <Icon name="arrow" />
                </button>
              )}
            </div>
          </div>
          <div className="vp-outline">
            {nav.map(({ s, i }) => (
              <button
                type="button"
                key={s.id}
                data-unit={s.id}
                aria-current={index === i ? "true" : undefined}
                onClick={() => move(i, ordinal ? "" : text)}
              >
                <span>{mark.done.includes(s.id) ? <Icon name="check" /> : i + 1}</span>
                <div>
                  <small>{[s.group, s.label].filter(Boolean).join(" · ")}</small>
                  <b>{s.title}</b>
                </div>
                <Icon name="right" />
              </button>
            ))}
          </div>
          {!nav.length && (
            <p role="status">
              {es
                ? "No hay coincidencias. Cambia la búsqueda o los filtros."
                : "No matches. Try another search or filter."}
            </p>
          )}
        </Dialog>
      )}
      {modal === "files" && (
        <Dialog rt={rt} title={es ? "Descargas" : "Downloads"} close={() => open(null)}>
          <h3>{e.title}</h3>
          <p className="vp-note">
            {es
              ? "Guarda el texto para leerlo en este dispositivo sin internet. La copia se elimina al cerrar sesión. Los enlaces y audios requieren conexión."
              : "Save the text on this device. Signing out removes saved copies. Links and audio require a connection."}
          </p>
          <button
            type="button"
            data-vp="offline"
            className="vp-btn vp-dark"
            disabled={busy}
            onClick={() => {
              open(null);
              void saveOffline();
            }}
          >
            <Icon name={cached ? "close" : "download"} />
            {cached
              ? es
                ? "Eliminar copia local"
                : "Remove local copy"
              : es
                ? "Guardar texto sin conexión"
                : "Save text offline"}
          </button>
          {!offline && (
            <div className="vp-actions">
              {e.pdf && (
                <button
                  type="button"
                  className="vp-btn"
                  data-vp="pdf"
                  onClick={() => rt.go(pathOf({ id: e.id, mode: "pdf" }))}
                >
                  {es ? "Leer PDF aquí" : "Read PDF here"}
                </button>
              )}
              <FileControl entry={e} format="pdf" rt={rt} />
              <FileControl entry={e} format="epub" rt={rt} />
            </div>
          )}
        </Dialog>
      )}
      {modal === "style" && (
        <Dialog rt={rt} title={es ? "Texto y fondo" : "Text and theme"} close={() => open(null)}>
          <div className="vp-actions">
            {(["paper", "white", "night"] as const).map((tone, i) => (
              <button
                type="button"
                key={tone}
                className="vp-btn"
                aria-pressed={tone === style.tone}
                onClick={() => changeStyle({ tone })}
              >
                {(es ? ["Papel", "Claro", "Noche"] : ["Paper", "Light", "Night"])[i]}
              </button>
            ))}
          </div>
          <div className="vp-actions">
            {[16, 19, 22, 26, 30].map((size) => (
              <button
                type="button"
                key={size}
                aria-pressed={size === style.size}
                className="vp-btn"
                onClick={() => changeStyle({ size })}
              >
                {size} px
              </button>
            ))}
          </div>
          <button
            type="button"
            className="vp-btn"
            aria-pressed={style.space}
            onClick={() => changeStyle({ space: !style.space })}
          >
            {es ? "Interlineado amplio" : "Extra line spacing"}
          </button>
          <div className="vp-paper" style={{ fontSize: style.size, lineHeight: style.space ? 2 : 1.68 }}>
            {current.title}
          </div>
        </Dialog>
      )}
    </div>
  );
}
