"use client";
import { Artwork } from "./artwork";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { LibraryCatalog, LibraryEntry, LibraryState } from "./contract";
import type { LibraryRuntime } from "./runtime";
import { site } from "./runtime";
import { Icon, type IconName } from "./icons";
import {
  audioPath,
  videoFor,
  bookPath,
  citation,
  duration,
  normalized,
  pageFrom,
  passagePath,
  pathOf,
  type Page,
} from "./routes";
import { emptyFilters, refined, rowsFor, type Filters } from "./catalog";
import {
  disableLibrary,
  offlineBook,
  offlineIds,
  onAccountRemoval,
  places,
  recentPermission,
  scopeKey,
  stopEvent,
  toggleSaved,
  writeValue,
  type OfflineBook,
} from "./shelf";
import { useShelfEvents } from "./use-shelf";
import { Back, Chip, Cover, Dialog, PausableSource, Save } from "./tools";
import { usePlayer } from "./player";
import { AudioPanel } from "./audio";
import { Bible, DocumentView, Episode, External, Voice } from "./frames";
import { Reader } from "./reader";
import "./library.css";

type Props = { rt: LibraryRuntime; inline?: boolean };
type Choice = { view: Page; label: string; icon: IconName };
type Go = (params: Record<string, string | number | undefined | null>) => void;
type State = LibraryState & { copies?: OfflineBook[] };
type Result = { data?: State; failure?: "offline" | "unavailable" | "denied" };
const lastAccess = new Map<string, { index: LibraryCatalog; at: number; backup: boolean }>();
const personal = new Map<string, { view: Page; filters: Filters; limit: number; last?: string }>();
onAccountRemoval((owner) => {
  for (const key of personal.keys()) if (key.startsWith(owner)) personal.delete(key);
  for (const key of lastAccess.keys()) if (key.startsWith(owner)) lastAccess.delete(key);
});
const rememberView = (key: string, view: Page, filters: Filters, limit: number, last?: string) => {
  if (personal.size > 12) personal.clear();
  personal.set(key, { view, filters, limit, last });
};
function useLibrary(rt: LibraryRuntime) {
  const { scope, request } = rt;
  const key = scopeKey(scope);
  const [result, set] = useState<Result>({});
  const [attempt, bump] = useState(0);
  const [offlineVersion, refreshBooks] = useState(0);
  const [copies, ids] = useState<string[]>([]);
  const es = rt.lang === "es";
  const refresh = useCallback(() => {
    set({});
    bump((n) => n + 1);
  }, []);
  useEffect(() => {
    let alive = true;
    void offlineIds(scope)
      .then((v) => {
        if (alive) ids(v);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [scope, offlineVersion]);
  useEffect(() => {
    let live = true;
    const current = lastAccess.get(key);
    const useCache = !attempt && current && Date.now() - current.at < 180_000;
    async function load() {
      try {
        const next = await request<LibraryState>("/formation/library" + (useCache ? "?access=1" : ""));
        if (!live) return;
        if (!next || next.churchId !== scope.churchId || typeof next.enabled !== "boolean")
          throw new Error("Invalid library");
        if (!next.enabled) {
          lastAccess.delete(key);
          disableLibrary(scope);
          set({ data: next });
          return;
        }
        const catalog = next.catalog || (useCache ? current.index : null);
        if (
          !catalog ||
          catalog.version !== 2 ||
          !Array.isArray(catalog.entries) ||
          catalog.books?.length !== 66
        )
          throw new Error("Invalid catalog");
        const backup = !!(next.backup || (useCache && current.backup));
        if (!useCache) lastAccess.set(key, { index: catalog, at: Date.now(), backup });
        writeValue(scope, "permitted", Date.now(), false);
        set({ data: { ...next, catalog, backup } });
      } catch (error) {
        if (!live) return;
        const status = (error as { status?: number })?.status;
        if (status && [401, 403, 404].includes(status)) {
          lastAccess.delete(key);
          disableLibrary(scope);
          set({ failure: "denied" });
          return;
        }
        const offline = typeof navigator !== "undefined" && navigator.onLine === false;
        if (recentPermission(scope) && (!status || offline)) {
          const ids = await offlineIds(scope).catch(() => []);
          const rows = (await Promise.all(ids.map((id) => offlineBook(scope, id).catch(() => null)))).filter(
            (r): r is OfflineBook => !!r,
          );
          if (!live) return;
          if (rows.length) {
            set({
              data: {
                churchId: scope.churchId,
                churchName: "",
                enabled: true,
                admin: false,
                canPrepare: false,
                backup: true,
                catalog: { version: 2, entries: rows.map((r) => r.entry), books: [] },
                copies: rows,
              },
            });
            return;
          }
        }
        set({ failure: offline ? "offline" : "unavailable" });
      }
    }
    void load();
    const onStop = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail?.accountId === scope.accountId && (!detail.churchId || detail.churchId === scope.churchId)) {
        lastAccess.delete(key);
        personal.delete(key);
        live = false;
        if (detail.erase) set({ failure: "denied" });
      }
    };
    window.addEventListener("tc:vp-refresh", refresh);
    window.addEventListener(stopEvent, onStop);
    window.addEventListener("online", refresh);
    return () => {
      live = false;
      window.removeEventListener("online", refresh);
      window.removeEventListener(stopEvent, onStop);
      window.removeEventListener("tc:vp-refresh", refresh);
    };
  }, [scope, key, request, attempt, refresh]);
  const gate = (
    <div role={result.failure ? "alert" : "status"} className="vp-message">
      <h2>
        {result.failure === "denied"
          ? es
            ? "Acceso no disponible"
            : "Library access denied"
          : result.failure === "offline"
            ? es
              ? "Sin conexión"
              : "Offline"
            : result.failure
              ? es
                ? "No pudimos abrir la biblioteca"
                : "Library unavailable"
              : es
                ? "Cargando biblioteca…"
                : "Opening library…"}
      </h2>
      {result.failure === "offline" && (
        <p>{es ? "No hay textos descargados en este dispositivo." : "No books saved on this device."}</p>
      )}
      {result.failure && (
        <button type="button" className="vp-btn vp-dark" onClick={refresh}>
          {es ? "Reintentar" : "Try again"}
        </button>
      )}
    </div>
  );
  return {
    data: result.data,
    gate,
    refresh,
    copies,
    rescan: () => {
      refreshBooks((n) => n + 1);
      if (result.data?.copies) refresh();
    },
  };
}
function Disabled({ rt, data, refresh }: { rt: LibraryRuntime; data: LibraryState; refresh: () => void }) {
  const es = rt.lang === "es";
  const [open, setOpen] = useState(false);
  const [error, fail] = useState(false);
  const [busy, setBusy] = useState(false);
  async function enable() {
    if (busy) return;
    setBusy(true);
    fail(false);
    try {
      const result = await rt.request<{ enabled: boolean }>("/formation", {
        action: "varones",
        enabled: true,
      });
      if (!result.enabled) throw new Error();
      setOpen(false);
      refresh();
    } catch {
      fail(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="vp-invitation vp-stack">
      <div className="vp-publisher">
        <b>VARONES</b>
        <small>con Isaac Soto</small>
      </div>
      <h1>{es ? "Biblioteca VARONES" : "VARONES Library"}</h1>
      <p>
        {es
          ? "Lee los clásicos, escucha audiolibros, compara dos versiones de la Biblia y prepara estudios sin salir de Tchurch."
          : "Read the classics, play audiobooks, compare Bible editions and prepare studies in Tchurch."}
      </p>
      <p className="vp-note">{data.churchName}</p>
      {data.admin ? (
        <button type="button" className="vp-btn vp-gold" data-vp="enable" onClick={() => setOpen(true)}>
          {es ? "Activar VARONES" : "Enable VARONES"}
          <Icon name="arrow" />
        </button>
      ) : (
        <>
          <p>
            {es
              ? "Un administrador de la iglesia puede activar la biblioteca."
              : "A church administrator can enable this library."}
          </p>
          <button type="button" className="vp-btn" onClick={refresh}>
            {es ? "Actualizar" : "Refresh"}
          </button>
        </>
      )}
      {open && (
        <Dialog
          rt={rt}
          title={es ? "Activar Biblioteca VARONES" : "Enable VARONES Library"}
          close={() => {
            if (!busy) setOpen(false);
          }}
        >
          <p>{data.churchName}</p>
          <p>
            {es
              ? "Los miembros podrán consultar la biblioteca. Cada líder elige qué comparte con su grupo. Tus listas y tu avance se guardan en el dispositivo."
              : "Members will be able to browse the library. Leaders select what they share. Lists and progress are saved on your device."}
          </p>
          {error && (
            <p className="vp-warning" role="alert">
              {es ? "No se pudo activar. Vuelve a intentarlo." : "Unable to activate. Please retry."}
            </p>
          )}
          <button type="button" disabled={busy} className="vp-btn vp-dark" onClick={enable}>
            {es ? "Activar en esta iglesia" : "Enable for this church"}
          </button>
        </Dialog>
      )}
    </div>
  );
}

function openEntry(entry: LibraryEntry, go: Go, audio = false, offline = false) {
  if (!offline && entry.bibleVersion) go({ view: "biblia", version: entry.bibleVersion });
  else
    go({
      id: entry.id,
      mode: !offline && ((audio && entry.tracks) || entry.type === "Audiolibro") ? "audio" : undefined,
    });
}
export function Library({ rt, inline = false }: Props) {
  const es = rt.lang === "es";
  const { data, gate, refresh, copies, rescan } = useLibrary(rt);
  const key = scopeKey(rt.scope);
  const q = useMemo(() => new URLSearchParams(rt.query), [rt.query]);
  const page = pageFrom(q);
  const [more, menu] = useState(false);
  const requested = q.get("id");
  const entry = data?.catalog?.entries.find((e) => e.id === requested);
  const player = usePlayer();
  const root = useRef<HTMLDivElement>(null);
  const go: Go = (fields) => rt.go(pathOf(fields));
  const available = data?.enabled && data.catalog;
  const offline = !!data?.copies;
  const canPrepare = Boolean(!inline && data?.canPrepare);
  const active = entry?.videoId
    ? "episodes"
    : entry?.tracks && (!entry.units || q.get("mode") === "audio")
      ? "audio"
      : entry
        ? "catalog"
        : page;
  const main: Choice[] = [
    { view: "home", label: es ? "Explorar" : "Explore", icon: "home" },
    { view: "catalog", label: es ? "Catálogo" : "Catalog", icon: "library" },
    { view: "audio", label: "Audio", icon: "audio" },
    { view: "biblia", label: es ? "Biblia" : "Bible", icon: "bible" },
    { view: "episodes", label: es ? "Episodios" : "Episodes", icon: "video" },
    { view: "saved", label: es ? "Mi lista" : "My list", icon: "mark" },
  ];
  const moreViews: Choice[] = [
    { view: "clasicos", label: es ? "Diez clásicos" : "Ten classics", icon: "book" },
    { view: "history", label: es ? "Historial" : "History", icon: "clock" },
    { view: "offline", label: es ? "Sin conexión" : "Offline", icon: "download" },
    { view: "voz", label: es ? "Envía tu voz" : "Send a voice note", icon: "mic" },
    { view: "about", label: es ? "Sobre VARONES" : "About VARONES", icon: "more" },
  ];
  const last = useRef(rt.query);
  useEffect(() => {
    if (last.current !== rt.query) {
      last.current = rt.query;
      root.current?.scrollIntoView({ block: "start" });
    }
  }, [rt.query]);
  function goBack() {
    const view = personal.get(key)?.view || "home";
    rt.go(pathOf({ view }));
  }
  function navigate(v: Page) {
    menu(false);
    if (
      !entry &&
      ["home", "catalog", "audio", "episodes", "clasicos", "saved", "offline", "history"].includes(page)
    ) {
      const old = personal.get(key);
      if (old?.view !== page) rememberView(key, page, emptyFilters, 18);
    }
    go({ view: v });
  }
  const notFound = (
    <div className="vp-message" role="status">
      <h2>
        {offline
          ? es
            ? "Esa lectura no se ha descargado."
            : "This book isn't saved offline."
          : es
            ? "El recurso ya no está disponible."
            : "Resource unavailable."}
      </h2>
      <button type="button" className="vp-btn" onClick={() => navigate(offline ? "offline" : "home")}>
        {es ? "Volver a la biblioteca" : "Back to library"}
      </button>
    </div>
  );
  function content() {
    if (!data || !data.catalog) return null;
    const catalog = data.catalog;
    if (requested) {
      if (!entry) return notFound;
      const mode = q.get("mode");
      if (!offline && mode === "pdf" && entry.pdf)
        return <DocumentView key={entry.id} entry={entry} rt={rt} />;
      if (!offline && entry.tracks?.length && (mode === "audio" || entry.type === "Audiolibro") && player)
        return (
          <AudioPanel key={rt.query} rt={rt} entry={entry} t={player.transport} canPrepare={canPrepare} />
        );
      if (entry.units?.length)
        return (
          <Reader
            key={rt.query}
            entry={entry}
            rt={rt}
            books={catalog.books}
            canPrepare={canPrepare}
            offline={data.copies?.find((v) => v.entry.id === entry.id)}
            onDownload={rescan}
          />
        );
      if (!offline && videoFor(entry))
        return (
          <Episode key={entry.id} rt={rt} entry={entry} entries={catalog.entries} canPrepare={canPrepare} />
        );
      if (!offline && entry.bibleVersion)
        return <Bible rt={rt} books={catalog.books} canPrepare={canPrepare} />;
      if (!offline && entry.external) return <External key={entry.id} rt={rt} entry={entry} />;
      return notFound;
    }
    if (!offline && page === "biblia")
      return <Bible key={rt.query} rt={rt} books={catalog.books} canPrepare={canPrepare} />;
    if (!offline && page === "voz") return <Voice rt={rt} />;
    if (!offline && page === "about") return <About rt={rt} />;
    return (
      <Browse
        key={page}
        rt={rt}
        catalog={catalog}
        view={offline ? "offline" : page}
        copies={copies}
        offline={offline}
        go={go}
        canPrepare={canPrepare}
      />
    );
  }
  return (
    <div className="vp-lib" ref={root} lang={rt.lang} data-private-controls="" data-vp="library">
      {!data ? (
        gate
      ) : !available ? (
        <Disabled rt={rt} data={data} refresh={refresh} />
      ) : (
        <div className="vp-stack vp-main">
          {!inline && (
            <nav className="vp-nav" aria-label={es ? "Biblioteca VARONES" : "VARONES Library"}>
              {offline ? (
                <button type="button" className="vp-btn" onClick={() => go({ view: "offline" })}>
                  <Icon name="download" />
                  {es ? "Mis descargas" : "Downloads"}
                </button>
              ) : (
                <>
                  {main.map((item) => (
                    <button
                      type="button"
                      key={item.view}
                      data-view={item.view}
                      aria-current={active === item.view ? "page" : undefined}
                      onClick={() => navigate(item.view)}
                    >
                      <Icon name={item.icon} size={17} />
                      <span>{item.label}</span>
                    </button>
                  ))}
                  <button
                    type="button"
                    className="vp-overflow"
                    aria-haspopup="dialog"
                    aria-label={es ? "Más opciones de VARONES" : "More library options"}
                    onClick={() => menu(true)}
                  >
                    <Icon name="more" />
                  </button>
                </>
              )}
            </nav>
          )}
          {data.backup && (
            <div className="vp-line vp-hint" role="status">
              <span>
                {offline
                  ? es
                    ? "Sin conexión · Solo lecturas descargadas"
                    : "Offline · Saved books only"
                  : es
                    ? "Mostrando el último catálogo verificado."
                    : "Showing the last verified catalog."}
              </span>
              <button type="button" className="vp-link" onClick={refresh}>
                {es ? "Actualizar" : "Refresh"}
              </button>
            </div>
          )}
          {!inline && (requested || ["voz", "about", "biblia"].includes(page)) && (
            <div>
              <Back rt={rt} onBack={goBack} />
            </div>
          )}
          {content()}
          {more && (
            <Dialog rt={rt} title={es ? "Biblioteca VARONES" : "VARONES Library"} close={() => menu(false)}>
              <div className="vp-outline">
                {moreViews.map((item) => (
                  <button
                    type="button"
                    key={item.view}
                    onClick={() => navigate(item.view)}
                    data-view={item.view}
                  >
                    <Icon name={item.icon} />
                    <b>{item.label}</b>
                    <Icon name="right" />
                  </button>
                ))}
                <button type="button" onClick={() => rt.go("/training?tab=studies")}>
                  <Icon name="pencil" />
                  <b>{es ? "Estudios semanales" : "Weekly studies"}</b>
                  <Icon name="right" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    menu(false);
                    refresh();
                  }}
                >
                  <Icon name="forward" />
                  <b>{es ? "Actualizar catálogo" : "Refresh catalog"}</b>
                  <Icon name="right" />
                </button>
              </div>
            </Dialog>
          )}
        </div>
      )}
    </div>
  );
}

function Browse({
  rt,
  catalog,
  view,
  go,
  offline,
  copies,
  canPrepare,
}: {
  rt: LibraryRuntime;
  catalog: LibraryCatalog;
  view: Page;
  go: Go;
  offline: boolean;
  copies: string[];
  canPrepare: boolean;
}) {
  const { entries, books } = catalog;
  const es = rt.lang === "es";
  const key = scopeKey(rt.scope);
  const former = personal.get(key);
  const [filters, setFilters] = useState<Filters>(() =>
    former?.view === view ? former.filters : emptyFilters,
  );
  const [showOptions, setOptions] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [limit, more] = useState(() => (former?.view === view ? former.limit : 18));
  const search = useRef<HTMLInputElement>(null);
  useShelfEvents();
  const items = useMemo(() => rowsFor(entries, view), [entries, view]);
  const result = useMemo(() => refined(items, filters), [items, filters]);
  const last = places(rt.scope);
  const saved = places(rt.scope, true);
  const [origin] = useState(() => (former?.view === view ? former.last : undefined));
  const rss = entries.find((e) => e.moments?.length);
  const highlight = entries.find((e) => e.type === "Audiolibro");
  const classical = entries.filter((e) => e.collection === "diez-clasicos");
  const special = view === "history" || view === "saved";
  const offlineList = view === "offline";
  const rowLimit = special ? (view === "saved" ? saved : last) : [];
  const readyRows = rowLimit
    .filter((r) => entries.some((e) => e.id === r.id) || r.kind === "passage")
    .filter((r) => normalized(r.title + " " + r.label).includes(normalized(filters.q)));
  const display = offlineList ? result.filter((e) => copies.includes(e.id) || offline) : result;
  const isRef = !special && view !== "offline" && filters.q ? citation(filters.q, books) : null;
  const exploring =
    view === "home" &&
    !Object.keys(filters).some((k) => filters[k as keyof Filters] !== emptyFilters[k as keyof Filters]);
  const activeFilters = Object.entries(filters).filter(([k, v]) => k !== "q" && !!v).length;
  const titles: Record<Page, string> = {
    home: es ? "Biblioteca" : "Library",
    catalog: es ? "Catálogo" : "Catalog",
    audio: es ? "Audiolibros" : "Audiobooks",
    episodes: es ? "Episodios" : "Episodes",
    saved: es ? "Mi lista" : "My list",
    history: es ? "Historial" : "History",
    clasicos: es ? "Diez clásicos" : "Ten classics",
    offline: es ? "Sin conexión" : "Offline",
    biblia: "Biblia",
    voz: "Voz",
    about: "VARONES",
  };
  const counts = exploring
    ? entries.filter((e) => !e.videoId).length
    : special
      ? readyRows.length
      : display.length;
  const subheading = exploring
    ? es
      ? counts + " recursos y " + entries.filter((e) => e.videoId).length + " episodios"
      : counts + " resources and " + entries.filter((e) => e.videoId).length + " episodes"
    : view === "clasicos"
      ? es
        ? "Texto en paralelo, audio, PDF y EPUB."
        : "Parallel text, audio, PDF and EPUB."
      : special || offlineList
        ? counts + " · " + (es ? "En este dispositivo" : "On this device")
        : es
          ? counts + " resultados"
          : counts + " results";
  const choose = (e: LibraryEntry, audio = false) => {
    rememberView(key, view, filters, limit, e.id);
    openEntry(e, go, audio, offline);
  };
  function update(p: Partial<Filters>) {
    const next = { ...filters, ...p };
    setFilters(next);
    more(18);
    rememberView(key, view, next, 18);
  }
  function rememberList() {
    rememberView(key, view, filters, limit);
  }
  useEffect(() => {
    const focus = (ev: KeyboardEvent) => {
      if (
        ev.altKey ||
        ev.isComposing ||
        document.querySelector("dialog[open]") ||
        (ev.target as HTMLElement)?.closest?.("input,textarea,select,[contenteditable]")
      )
        return;
      if (ev.key === "/" || ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === "k")) {
        ev.preventDefault();
        search.current?.focus();
        search.current?.select();
      }
    };
    document.addEventListener("keydown", focus);
    return () => document.removeEventListener("keydown", focus);
  }, []);
  useEffect(() => {
    if (!origin) return;
    const frame = requestAnimationFrame(() =>
      document
        .querySelector<HTMLElement>('[data-item="' + origin + '"]')
        ?.scrollIntoView({ block: "nearest" }),
    );
    return () => cancelAnimationFrame(frame);
  }, [origin]);
  const unique = (field: "topic" | "language" | "author" | "type") =>
    [...new Set(items.map((e) => e[field]))].filter(Boolean).sort((a, b) => a.localeCompare(b, "es"));
  function select(title: string, k: keyof Omit<Filters, "internal">, values: string[][]) {
    return (
      <label>
        {title}
        <select value={filters[k]} onChange={(ev) => update({ [k]: ev.target.value })}>
          <option value="">
            {k === "order" ? (es ? "Recomendado" : "Recommended") : es ? "Todos" : "All"}
          </option>
          {values.map(([value, label]) => (
            <option value={value} key={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
    );
  }
  const listOf = (a: typeof last) => (
    <div className="vp-outline">
      {a.map((r) => (
        <div className="vp-line" key={r.kind + r.id}>
          <button
            type="button"
            onClick={() => {
              rememberList();
              rt.go(r.path);
            }}
          >
            <Icon
              name={
                r.kind === "audio"
                  ? "audio"
                  : r.kind === "episode"
                    ? "video"
                    : r.kind === "passage"
                      ? "bible"
                      : "book"
              }
            />
            <div>
              <b>{r.title}</b>
              <small>{r.label}</small>
            </div>
            <Icon name="right" />
          </button>
          {view === "saved" && (
            <button
              type="button"
              className="vp-icon"
              aria-label={(es ? "Quitar " : "Remove ") + r.title}
              onClick={() => toggleSaved(rt.scope, r)}
            >
              <Icon name="close" />
            </button>
          )}
        </div>
      ))}
    </div>
  );
  const episodeSort = [
    ["new", es ? "Más recientes" : "Newest"],
    ["old", es ? "Más antiguos" : "Oldest"],
  ];
  const timeSort = [
    ["short", es ? "Menor duración" : "Shortest"],
    ["long", es ? "Mayor duración" : "Longest"],
  ];
  return (
    <div className="vp-stack vp-home">
      <div className="vp-line vp-brand-line">
        <div>
          <div className="vp-publisher">
            <b>VARONES</b>
            <span>con Isaac Soto</span>
          </div>
          <h1>{titles[view]}</h1>
          <small className="vp-note" role="status">
            {subheading}
          </small>
        </div>
        <div className="vp-grow">
          <label className="vp-search">
            <Icon name="search" />
            <input
              type="search"
              ref={search}
              value={filters.q}
              data-vp="query"
              placeholder={es ? "Título, autor o cita" : "Title, author or verse"}
              aria-label={es ? "Buscar en Biblioteca VARONES" : "Search VARONES Library"}
              maxLength={128}
              onChange={(ev) => update({ q: ev.target.value })}
            />
          </label>
          {!special && !offlineList && (
            <button type="button" className="vp-btn" data-vp="filters" onClick={() => setOptions(true)}>
              <Icon name="filter" />
              {es ? "Filtros" : "Filters"}
              {activeFilters ? " · " + activeFilters : ""}
            </button>
          )}
        </div>
      </div>
      {isRef && (
        <button
          type="button"
          className="vp-hint vp-line"
          onClick={() => {
            rememberList();
            rt.go(passagePath(isRef));
          }}
        >
          <Icon name="bible" />
          <b>
            {es ? "Abrir en la Biblia" : "Open in the Bible"} · {filters.q}
          </b>
          <Icon name="arrow" />
        </button>
      )}
      {view === "history" && last.length > 0 && (
        <div className="vp-line">
          <span className="vp-note">
            {es ? "Tus lecturas y audios recientes" : "Your recent reading and audio"}
          </span>
          <button type="button" className="vp-link" onClick={() => setConfirm(true)}>
            {es ? "Borrar historial" : "Clear history"}
          </button>
        </div>
      )}
      {confirm && (
        <Dialog title={es ? "Borrar historial" : "Clear history"} rt={rt} close={() => setConfirm(false)}>
          <p>
            {es
              ? "Se borrará la lista de elementos recientes. Conservarás las marcas y los favoritos."
              : "Your recent list will be cleared. Bookmarks and favorites will remain."}
          </p>
          <button
            type="button"
            className="vp-btn vp-dark"
            onClick={() => {
              writeValue(rt.scope, "history", []);
              setConfirm(false);
            }}
          >
            {es ? "Confirmar" : "Confirm"}
          </button>
        </Dialog>
      )}
      {showOptions && (
        <Dialog rt={rt} title={es ? "Filtrar y ordenar" : "Filter and sort"} close={() => setOptions(false)}>
          <div className="vp-fields">
            {view !== "episodes" &&
              select(
                es ? "Tipo" : "Type",
                "kind",
                unique("type").map((v) => [v, v]),
              )}
            {select(
              es ? "Tema" : "Topic",
              "topic",
              unique("topic").map((v) => [v, v]),
            )}
            {unique("author").length > 1 &&
              select(
                es ? "Autor" : "Author",
                "author",
                unique("author").map((v) => [v, v]),
              )}
            {unique("language").length > 1 &&
              select(
                es ? "Idioma" : "Language",
                "language",
                unique("language").map((v) => [v, v]),
              )}
            {view !== "episodes" &&
              select(
                es ? "Formato" : "Format",
                "mode",
                [
                  ["lectura", es ? "Lector" : "Reader"],
                  ["audio", "Audio"],
                  ["bilingue", "ES / EN"],
                  ["pdf", "PDF"],
                  ["epub", "EPUB"],
                ].filter(([v]) => items.some((e) => e.modes.some((m) => m === v))),
              )}
            {select(es ? "Orden" : "Order", "order", [
              ["az", "A – Z"],
              ...(view === "episodes" ? episodeSort : [["author", es ? "Autor" : "Author"]]),
              ...(["audio", "episodes"].includes(view) ? timeSort : []),
            ])}
          </div>
          {items.some((e) => e.external) && (
            <label className="vp-check">
              <input
                type="checkbox"
                checked={filters.internal}
                onChange={(event) => update({ internal: event.target.checked })}
              />
              {es ? "Solo contenido alojado en VARONES" : "Only content hosted by VARONES"}
            </label>
          )}
          <div className="vp-line">
            <button type="button" className="vp-link" onClick={() => update(emptyFilters)}>
              {es ? "Limpiar filtros" : "Reset filters"}
            </button>
            <button type="button" className="vp-btn vp-dark" onClick={() => setOptions(false)}>
              {es ? "Ver resultados" : "View results"} · {counts}
            </button>
          </div>
        </Dialog>
      )}
      {exploring ? (
        <div className="vp-stack vp-sections">
          {last.length > 0 && (
            <section>
              <div className="vp-line">
                <h2>{es ? "Continuar" : "Continue"}</h2>
                <button type="button" className="vp-link" onClick={() => go({ view: "history" })}>
                  {es ? "Ver historial" : "History"}
                  <Icon name="arrow" size={17} />
                </button>
              </div>
              {listOf(last.slice(0, 2))}
            </section>
          )}
          {classical.length > 0 && (
            <section className="vp-feature">
              <div className="vp-feature-copy">
                <small className="vp-eyebrow">{es ? "Colección bilingüe" : "Bilingual collection"}</small>
                <h2>{es ? "Diez clásicos" : "Ten classics"}</h2>
                <p>
                  {es
                    ? "Lee en español e inglés, escucha cada capítulo o guarda una copia en PDF o EPUB."
                    : "Read Spanish and English side by side, listen or save a PDF or EPUB."}
                </p>
                <button
                  type="button"
                  className="vp-btn vp-gold"
                  data-view="clasicos"
                  onClick={() => go({ view: "clasicos" })}
                >
                  {es ? "Ver colección" : "View collection"}
                  <Icon name="arrow" />
                </button>
              </div>
              <div className="vp-feature-covers" aria-label={es ? "Obras destacadas" : "Featured books"}>
                {["lutero-95-tesis", "edwards-pecadores-en-manos-de-un-dios-airado", "ryle-la-cruz"].map(
                  (id, i) => {
                    const e = classical.find((v) => v.id === id) || classical[i];
                    return e ? (
                      <button
                        type="button"
                        key={id}
                        title={e.title}
                        aria-label={e.title}
                        onClick={() => choose(e)}
                      >
                        <Cover entry={e} priority />
                      </button>
                    ) : null;
                  },
                )}
              </div>
            </section>
          )}
          <div className="vp-home-grid">
            {highlight && (
              <button
                type="button"
                className="vp-promo"
                onClick={() => choose(highlight, true)}
                data-vp="featured-audio"
              >
                <Cover entry={highlight} />
                <span>
                  <small className="vp-eyebrow">{es ? "Audiolibro" : "Audiobook"}</small>
                  <b>{highlight.title}</b>
                  <small>{highlight.author}</small>
                  <strong>
                    <Icon name="audio" size={17} />
                    {highlight.tracks?.length} {es ? "capítulos" : "chapters"}
                  </strong>
                </span>
              </button>
            )}
            <button
              type="button"
              className="vp-promo"
              onClick={() => navigateBible()}
              data-vp="featured-bible"
            >
              <Artwork src={site + "/assets/miniaturas/biblia-abierta.webp"} alt="" loading="lazy" />
              <span>
                <small className="vp-eyebrow">{es ? "Escritura" : "Scripture"}</small>
                <b>{es ? "Comparar versiones" : "Compare editions"}</b>
                <small>RVR1960 · LBLA</small>
                <strong>
                  <Icon name="bible" size={17} />
                  {es ? "Leer la Biblia" : "Read the Bible"}
                </strong>
              </span>
            </button>
          </div>
          {rss && (
            <section>
              <div className="vp-line">
                <h2>{es ? "El podcast" : "Podcast"}</h2>
                <button type="button" className="vp-link" onClick={() => go({ view: "episodes" })}>
                  {es ? "Todos los episodios" : "All episodes"}
                  <Icon name="arrow" size={16} />
                </button>
              </div>
              <button
                type="button"
                className="vp-podcast"
                data-vp="featured-video"
                onClick={() => choose(rss)}
              >
                <div>
                  <Artwork
                    alt=""
                    width={768}
                    height={432}
                    loading="lazy"
                    src={site + "/assets/miniaturas/estudio-shmuley-768.webp"}
                  />
                  <span>
                    <Icon name="play" size={23} />
                  </span>
                </div>
                <span>
                  <small>
                    {rss.topic} · {rss.duration}
                  </small>
                  <b>{rss.title}</b>
                  <p>{rss.description}</p>
                </span>
              </button>
            </section>
          )}
          <section>
            <div className="vp-line">
              <h2>{es ? "Lecturas destacadas" : "Featured reading"}</h2>
              <button type="button" className="vp-link" onClick={() => go({ view: "catalog" })}>
                {es ? "Ver catálogo" : "View catalog"}
                <Icon name="arrow" size={16} />
              </button>
            </div>
            <div className="vp-tiles">
              {entries
                .filter((e) => e.featuredTitle && !e.collection)
                .map((e) => (
                  <Item
                    key={e.id}
                    entry={e}
                    choose={choose}
                    view={view}
                    rt={rt}
                    offline={offline}
                    downloaded={copies.includes(e.id)}
                  />
                ))}
            </div>
          </section>
          <div className="vp-actions vp-callout">
            <button type="button" className="vp-link" onClick={() => go({ view: "voz" })}>
              <Icon name="mic" />
              {es ? "Envía tu voz al directo" : "Send a voice note"}
            </button>
            <button type="button" className="vp-link" onClick={() => go({ view: "about" })}>
              {es ? "Sobre Isaac Soto" : "About Isaac Soto"}
            </button>
            <button type="button" className="vp-link" onClick={() => rt.go("/training?tab=studies")}>
              <Icon name={canPrepare ? "pencil" : "book"} />
              {es ? "Estudios semanales" : "Weekly studies"}
            </button>
          </div>
        </div>
      ) : special ? (
        <>
          {view === "saved" && (
            <div className="vp-actions">
              <button type="button" className="vp-btn" onClick={() => go({ view: "history" })}>
                <Icon name="clock" />
                {es ? "Historial" : "History"}
              </button>
              <button type="button" className="vp-btn" onClick={() => go({ view: "offline" })}>
                <Icon name="download" />
                {es ? "Descargas" : "Downloads"} · {copies.length}
              </button>
            </div>
          )}
          {readyRows.length > 0 ? (
            listOf(readyRows)
          ) : (
            <div className="vp-message">
              <Icon name="mark" size={28} />
              <h2>{es ? "Aún no hay elementos" : "Nothing here yet"}</h2>
              <p>
                {es
                  ? "Abre una lectura o pulsa Guardar para tenerla a mano."
                  : "Open or save a book to find it here."}
              </p>
              <button type="button" className="vp-link" onClick={() => go({ view: "catalog" })}>
                {es ? "Explorar catálogo" : "Explore catalog"}
              </button>
            </div>
          )}
        </>
      ) : (
        <>
          {view === "catalog" && (
            <div className="vp-actions">
              <Chip active={!filters.mode} act={() => update({ mode: "" })}>
                {es ? "Todos" : "All"}
              </Chip>
              {[
                ["lectura", es ? "Lecturas" : "Readings"],
                ["audio", "Audio"],
                ["bilingue", "ES / EN"],
                ["pdf", "PDF"],
                ["epub", "EPUB"],
              ].map(([mode, title]) => (
                <Chip key={mode} active={filters.mode === mode} act={() => update({ mode })}>
                  {title}
                </Chip>
              ))}
            </div>
          )}
          {!!activeFilters && (
            <div className="vp-line">
              <p className="vp-note">
                {[filters.kind, filters.author, filters.language, filters.topic, filters.mode]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              <button
                type="button"
                className="vp-link"
                onClick={() => update({ ...emptyFilters, q: filters.q })}
              >
                {es ? "Limpiar filtros" : "Reset filters"}
              </button>
            </div>
          )}
          {display.length ? (
            <div className={"vp-tiles" + (view === "clasicos" ? " vp-collection" : "")}>
              {display.slice(0, limit).map((e) => (
                <Item
                  key={e.id}
                  entry={e}
                  choose={choose}
                  view={view}
                  rt={rt}
                  offline={offline}
                  downloaded={copies.includes(e.id)}
                />
              ))}
            </div>
          ) : (
            <div className="vp-message" role="status">
              <h2>
                {offlineList
                  ? es
                    ? "Sin descargas"
                    : "No downloads"
                  : es
                    ? "Sin coincidencias"
                    : "No matches"}
              </h2>
              <p>
                {offlineList
                  ? es
                    ? "En una obra, abre Descargas y elige Guardar texto sin conexión."
                    : "Open Downloads in a book to save it for offline reading."
                  : es
                    ? "Prueba otro término o elimina los filtros."
                    : "Try a different search or remove filters."}
              </p>
              {!offlineList && (
                <button type="button" className="vp-btn" onClick={() => update(emptyFilters)}>
                  {es ? "Mostrar todo" : "Show all"}
                </button>
              )}
            </div>
          )}
          {limit < display.length && (
            <button
              type="button"
              className="vp-btn vp-more"
              onClick={() => {
                more(limit + 18);
                rememberView(key, view, filters, limit + 18);
              }}
            >
              {es ? "Mostrar más" : "Show more"} · {display.length - limit}
            </button>
          )}
          {view === "episodes" && (
            <div className="vp-actions vp-callout">
              <button type="button" className="vp-link" onClick={() => go({ view: "voz" })}>
                <Icon name="mic" />
                {es ? "Envía tu voz" : "Send a voice note"}
              </button>
              {["videos", "streams", "shorts"].map((v, j) => (
                <PausableSource
                  key={v}
                  rt={rt}
                  url={"https://www.youtube.com/@VaronesPodcast/" + v}
                  label={["YouTube", es ? "Directos" : "Live", "Shorts"][j]}
                />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
  function navigateBible() {
    rememberList();
    go({ view: "biblia", version: "ambas" });
  }
}
function Item({
  entry: e,
  rt,
  choose,
  view,
  downloaded,
  offline,
}: {
  entry: LibraryEntry;
  rt: LibraryRuntime;
  choose: (e: LibraryEntry, audio?: boolean) => void;
  view: Page;
  downloaded: boolean;
  offline: boolean;
}) {
  const es = rt.lang === "es";
  const audio = view === "audio" || e.type === "Audiolibro";
  const type = e.external
    ? e.type + " · " + e.source
    : e.date
      ? new Date(e.date + "T12:00:00").toLocaleDateString(es ? "es-US" : "en-US", {
          day: "numeric",
          month: "short",
          year: "numeric",
        }) +
        " · " +
        e.duration
      : e.type;
  return (
    <article className="vp-tile" data-item={e.id}>
      <button
        type="button"
        className="vp-open"
        onClick={() => choose(e, audio)}
        aria-label={(es ? "Abrir " : "Open ") + e.title}
      >
        <Cover entry={e} />
        <span>
          <small className="vp-kind">{type}</small>
          <b>{e.title}</b>
          <small>{e.author}</small>
          {e.tracks && !offline ? (
            <small className="vp-bits">
              <Icon name="audio" size={15} /> {duration(e.tracks.reduce((a, t) => a + t.time, 0))}{" "}
              {e.modes.includes("bilingue") ? " · ES / EN" : ""}
            </small>
          ) : null}
          {downloaded && (
            <small className="vp-bits">
              <Icon name="check" size={14} />
              {es ? "Sin conexión" : "Offline"}
            </small>
          )}
          {e.external && (
            <small className="vp-bits">
              {es ? "Fuente externa" : "External source"} <Icon name="link" size={14} />
            </small>
          )}
        </span>
      </button>
      <div className="vp-tile-actions">
        {e.units && e.tracks && !offline && (
          <button
            type="button"
            data-vp={audio ? "reader" : "audio"}
            className="vp-link"
            onClick={() => choose(e, !audio)}
          >
            <Icon name={audio ? "book" : "audio"} size={17} />
            {audio ? (es ? "Leer" : "Read") : es ? "Escuchar" : "Listen"}
          </button>
        )}
        <Save
          compact
          rt={rt}
          place={{
            id: e.id,
            title: e.title,
            kind: e.videoId ? "episode" : "resource",
            label: e.author,
            path: audio
              ? audioPath(e.id)
              : e.bibleVersion
                ? pathOf({ view: "biblia", version: e.bibleVersion })
                : bookPath(e.id),
          }}
        />
      </div>
    </article>
  );
}
function About({ rt }: { rt: LibraryRuntime }) {
  const es = rt.lang === "es";
  return (
    <article className="vp-episode">
      <Artwork
        width={1280}
        height={960}
        src={site + "/assets/miniaturas/portada-isaac-horizontal-1280.webp"}
        alt="Isaac Soto"
        loading="lazy"
      />
      <div className="vp-stack">
        <p className="vp-eyebrow">VARONES Podcast</p>
        <h1 className="vp-subtitle">Isaac Soto</h1>
        <p>
          {es
            ? "En Varones converso sobre bautismo, autoridad pastoral e historia de la iglesia. La biblioteca reúne predicaciones y textos para estudiar esos temas."
            : "On Varones I discuss baptism, pastoral authority, and church history. The library collects sermons and texts about those topics."}
        </p>
        <div className="vp-actions">
          <button
            type="button"
            className="vp-btn vp-dark"
            onClick={() => rt.go(pathOf({ view: "episodes" }))}
          >
            {es ? "Episodios" : "Episodes"}
          </button>
          <button type="button" className="vp-btn" onClick={() => rt.go(pathOf({ view: "voz" }))}>
            <Icon name="mic" />
            {es ? "Envía tu voz" : "Send a voice note"}
          </button>
          <PausableSource
            rt={rt}
            url="https://www.youtube.com/@VaronesPodcast"
            label={es ? "Ver canal" : "View channel"}
          />
        </div>
      </div>
    </article>
  );
}
