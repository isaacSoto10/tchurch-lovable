import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { Bookmarks } from "@/hooks/useSavedSermons";
import { validSermonId } from "@/lib/saved-sermons";

type Sermon = { id: string; title?: string | null; serviceTitle?: string | null };
type Load<T> = (id: string, signal: AbortSignal) => Promise<T | null>;
const pageSize = 9;

function BookmarkIcon({ active }: { active: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill={active ? "currentColor" : "none"}
      stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1Z" />
    </svg>
  );
}

function StorageError({ bookmarks }: { bookmarks: Bookmarks }) {
  if (!bookmarks.error) return null;
  return <p role="alert" className="mt-2 text-sm text-[#991B1B]">{bookmarks.locale === "es"
    ? "No pudimos guardar el cambio. Revisa el almacenamiento de este dispositivo."
    : "We couldn’t save that change. Check storage on this device."}</p>;
}

const pill = "inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full border px-3.5 py-2 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4A3FC4] aria-pressed:border-[#5B4FD8] aria-pressed:bg-[#EEECFF] border-[#D8D3DF] bg-white text-[#4A3FC4] hover:border-[#5B4FD8]";

export function SaveSermon({ bookmarks, id }: { bookmarks: Bookmarks; id: string }) {
  if (!bookmarks.available || !validSermonId(id)) return null;
  const es = bookmarks.locale === "es";
  const saved = bookmarks.ids.includes(id);
  return (
    <div>
      <button type="button" className={pill} aria-pressed={saved}
        aria-label={saved ? (es ? "Guardado · Quitar de guardados" : "Saved · Remove from saved")
          : (es ? "Guardar sermón en este dispositivo" : "Save sermon on this device")}
        onClick={() => bookmarks.setSaved(id, !saved)}>
        <BookmarkIcon active={saved} />
        {saved ? (es ? "Guardado" : "Saved") : (es ? "Guardar" : "Save")}
      </button>
      <StorageError bookmarks={bookmarks} />
    </div>
  );
}

export function SavedFilter({ bookmarks, active, onToggle }: {
  bookmarks: Bookmarks; active: boolean; onToggle: () => void;
}) {
  if (!bookmarks.available) return null;
  return (
    <button type="button" className={pill} onClick={onToggle} aria-pressed={active}>
      <BookmarkIcon active={active} />
      {bookmarks.locale === "es" ? "Guardados" : "Saved"}
      {bookmarks.ids.length > 0 && <span className="tabular-nums">{bookmarks.ids.length}</span>}
    </button>
  );
}

function SavedItem<T extends Sermon>({ id, current, load, renderCard, bookmarks }: {
  id: string; current?: T; load: Load<T>; renderCard: (entry: T) => ReactNode; bookmarks: Bookmarks;
}) {
  const [older, setOlder] = useState<T | null | undefined>();
  const [attempt, setAttempt] = useState(0);
  const es = bookmarks.locale === "es";

  // Search can find an older message outside the recent page. Resolve just those IDs on demand.
  useEffect(() => {
    if (current) return;
    const controller = new AbortController();
    const { signal } = controller;
    load(id, signal).then(entry => {
      if (!signal.aborted) setOlder(entry?.id === id ? entry : null);
    }).catch(() => {
      if (!signal.aborted) setOlder(null);
    });
    return () => controller.abort();
  }, [current, id, load, attempt]);

  const entry = current ?? older;
  const title = entry?.title || entry?.serviceTitle;
  const remove = es ? "Quitar de guardados" : "Remove from saved";
  return (
    <div className="flex min-w-0 flex-col items-stretch gap-1">
      {entry ? renderCard(entry) : (
        <div role="status" className="rounded-xl border border-[#E4E1E8] p-5 text-sm text-[#3F3A48]">
          {entry === undefined ? (es ? "Cargando sermón…" : "Loading sermon…") : (
            <>
              <p>{es ? "Este sermón no está disponible." : "This sermon is unavailable."}</p>
              <button type="button" className="min-h-11 font-semibold text-[#4A3FC4] underline"
                onClick={() => { setOlder(undefined); setAttempt(n => n + 1); }}>
                {es ? "Reintentar" : "Retry"}
              </button>
            </>
          )}
        </div>
      )}
      <button type="button" className="min-h-11 self-start rounded-lg px-2 text-sm font-semibold text-[#4A3FC4] hover:underline focus-visible:outline-[#4A3FC4]"
        aria-label={title ? remove + " · " + title : remove} onClick={() => bookmarks.setSaved(id, false)}>
        {remove}
      </button>
    </div>
  );
}

export function SavedSermons<T extends Sermon>({ bookmarks, entries, load, renderCard }: {
  bookmarks: Bookmarks; entries: T[]; load: Load<T>; renderCard: (entry: T) => ReactNode;
}) {
  const [limit, setLimit] = useState(pageSize);
  const es = bookmarks.locale === "es";
  const byId = useMemo(() => new Map(entries.map(entry => [entry.id, entry])), [entries]);

  return (
    <section aria-labelledby="saved-sermons-title" className="space-y-4">
      <div>
        <h2 id="saved-sermons-title" className="text-xl font-semibold tracking-tight text-[#18151F]">
          {es ? "Guardados en este dispositivo" : "Saved on this device"}
        </h2>
        <StorageError bookmarks={bookmarks} />
      </div>
      {!bookmarks.ids.length && <p role="status" className="text-sm leading-6 text-[#625D6B]">
        {es ? "Abre un sermón y pulsa Guardar para verlo aquí." : "Open a sermon and choose Save to see it here."}
      </p>}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {bookmarks.ids.slice(0, limit).map(id => <SavedItem key={id} id={id} current={byId.get(id)}
          bookmarks={bookmarks} load={load} renderCard={renderCard} />)}
      </div>
      {limit < bookmarks.ids.length && <button type="button" className={pill} onClick={() => setLimit(n => n + pageSize)}>
        {es ? "Mostrar más" : "Show more"}
      </button>}
    </section>
  );
}
