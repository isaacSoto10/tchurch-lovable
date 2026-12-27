"use client";
import { Artwork } from "./artwork";
import { useEffect, useRef, useState, useId, type ReactNode } from "react";
import { Icon, type IconName } from "./icons";
import { useShelfEvents } from "./use-shelf";
import { usePlayer } from "./player";
import type { LibraryRuntime } from "./runtime";
import type { LibraryEntry } from "./contract";
import { imageFor } from "./routes";
import { places, toggleSaved, type Place } from "./shelf";

export function Dialog({
  close,
  title,
  children,
  rt,
  large = false,
}: {
  close: () => void;
  title: string;
  children: ReactNode;
  rt: LibraryRuntime;
  large?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    const previous = document.body.style.overflow;
    const active = document.activeElement;
    if (typeof box.showModal === "function") box.showModal();
    else box.setAttribute("open", "");
    document.body.style.overflow = "hidden";
    const focus = box.querySelector<HTMLElement>("[data-first]") || box.querySelector("button");
    focus?.focus({ preventScroll: true });
    return () => {
      box.close?.();
      document.body.style.overflow = previous;
      if (active instanceof HTMLElement) active.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={"vp-dialog" + (large ? " vp-dialog-wide" : "")}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) {
          const rect = ref.current.getBoundingClientRect();
          if (
            e.clientX < rect.left ||
            e.clientX > rect.right ||
            e.clientY < rect.top ||
            e.clientY > rect.bottom
          )
            close();
        }
      }}
    >
      <div className="vp-line vp-dialog-head">
        <h2 id={id}>{title}</h2>
        <button
          type="button"
          className="vp-icon"
          data-vp="close"
          onClick={close}
          aria-label={rt.lang === "es" ? "Cerrar" : "Close"}
        >
          <Icon name="close" />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function Cover({ entry, priority = false }: { entry: LibraryEntry; priority?: boolean }) {
  const src = imageFor(entry);
  const [attempt, retry] = useState(0);
  const alternative =
    entry.videoId && attempt === 1 ? "https://i.ytimg.com/vi/" + entry.videoId + "/hqdefault.jpg" : "";
  const url = attempt === 0 ? src : alternative;
  const symbol: IconName = entry.videoId
    ? "video"
    : entry.tracks
      ? "audio"
      : entry.bibleVersion
        ? "bible"
        : entry.external
          ? "link"
          : "book";
  let seed = 0;
  for (const c of entry.id) seed = (seed + c.charCodeAt(0)) % 6;
  return (
    <div
      aria-hidden="true"
      className={
        "vp-cover vp-ink-" +
        seed +
        (entry.videoId ? " vp-wide-cover" : "") +
        (entry.type === "Audiolibro" ? " vp-album" : "")
      }
    >
      {url ? (
        <Artwork alt="" loading={priority ? "eager" : "lazy"} src={url} onError={() => retry((v) => v + 1)} />
      ) : (
        <div className="vp-imprint">
          <small>VARONES</small>
          <b>{entry.featuredTitle || entry.title}</b>
          <Icon name={symbol} size={28} />
          <small>{entry.author}</small>
        </div>
      )}
    </div>
  );
}
export function Save({
  rt,
  place,
  compact = false,
}: {
  rt: LibraryRuntime;
  place: Omit<Place, "stamp">;
  compact?: boolean;
}) {
  const es = rt.lang === "es";
  useShelfEvents();
  const selected = places(rt.scope, true).some((e) => e.id === place.id);
  const [temp, setTemp] = useState(false);
  const label = selected
    ? es
      ? "Quitar de mi lista"
      : "Remove from my list"
    : es
      ? "Guardar en mi lista"
      : "Save to my list";
  return (
    <>
      <button
        type="button"
        className={compact ? "vp-icon" : "vp-btn"}
        aria-label={label + " · " + place.title}
        title={label}
        data-vp="save"
        aria-pressed={selected}
        onClick={() => setTemp(!toggleSaved(rt.scope, place))}
      >
        <Icon name={selected ? "marked" : "mark"} />
        {!compact && (selected ? (es ? "Guardado" : "Saved") : es ? "Guardar" : "Save")}
      </button>
      {temp && <small role="status">{es ? "Solo durante esta sesión." : "This session only."}</small>}
    </>
  );
}
export function Share({
  rt,
  url,
  title,
  caption,
}: {
  rt: LibraryRuntime;
  url: string;
  title: string;
  caption?: string;
}) {
  const [opened, show] = useState(false);
  const [state, set] = useState("");
  const es = rt.lang === "es";
  const input = useRef<HTMLInputElement>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      set(es ? "Enlace copiado." : "Link copied.");
    } catch {
      input.current?.focus();
      input.current?.select();
      let copied = false;
      try {
        copied = document.execCommand("copy");
      } catch {
        /* manual */
      }
      set(
        copied
          ? es
            ? "Enlace copiado."
            : "Link copied."
          : es
            ? "Copia el enlace seleccionado."
            : "Copy the selected link.",
      );
    }
  };
  return (
    <>
      <button
        type="button"
        className="vp-btn"
        data-vp="share"
        onClick={() => {
          show(true);
          set("");
        }}
      >
        <Icon name="share" />
        {caption || (es ? "Compartir" : "Share")}
      </button>
      {opened && (
        <Dialog rt={rt} title={es ? "Compartir enlace" : "Share link"} close={() => show(false)}>
          <p className="vp-strong">{title}</p>
          {rt.Code && (
            <div className="vp-code">
              <rt.Code url={url} />
            </div>
          )}
          <label>
            {es ? "Enlace" : "Link"}
            <input type="url" readOnly ref={input} value={url} onFocus={(e) => e.currentTarget.select()} />
          </label>
          <div className="vp-actions">
            <button className="vp-btn vp-dark" type="button" onClick={copy}>
              <Icon name="copy" />
              {es ? "Copiar enlace" : "Copy link"}
            </button>
            {typeof navigator.share === "function" && (
              <button
                className="vp-btn"
                type="button"
                onClick={async () => {
                  try {
                    await navigator.share({ title, url });
                  } catch (e) {
                    if ((e as Error)?.name !== "AbortError") void copy();
                  }
                }}
              >
                {es ? "Compartir con…" : "Share via…"}
              </button>
            )}
          </div>
          <p role="status" className="vp-note">
            {state}
          </p>
        </Dialog>
      )}
    </>
  );
}
export function Study({ rt, href }: { rt: LibraryRuntime; href: string }) {
  return (
    <button type="button" className="vp-btn vp-gold" data-vp="study" onClick={() => rt.go(href)}>
      <Icon name="pencil" />
      {rt.lang === "es" ? "Preparar estudio" : "Prepare study"}
    </button>
  );
}
export function Chip({ children, active, act }: { children: ReactNode; active: boolean; act: () => void }) {
  return (
    <button type="button" aria-pressed={active} onClick={act} className="vp-chip">
      {children}
    </button>
  );
}
export function Back({ rt, onBack }: { rt: LibraryRuntime; onBack: () => void }) {
  return (
    <button type="button" data-vp="back" className="vp-link" onClick={onBack}>
      <Icon name="back" />
      {rt.lang === "es" ? "Volver a la biblioteca" : "Back to library"}
    </button>
  );
}
export function PausableSource({ rt, url, label }: { rt: LibraryRuntime; url: string; label: string }) {
  const t = usePlayer()?.transport;
  const [failed, set] = useState(false);
  return (
    <>
      <button
        type="button"
        className="vp-btn"
        onClick={() => {
          t?.pause();
          set(false);
          void rt.openSource(url).catch(() => set(true));
        }}
      >
        {label} <Icon name="link" size={16} />
      </button>
      {failed && (
        <p className="vp-warning" role="alert">
          {rt.lang === "es" ? "No se pudo abrir el sitio." : "Unable to open this site."}
        </p>
      )}
    </>
  );
}
