"use client";
import { useEffect, useMemo, useRef, useSyncExternalStore, type ReactNode } from "react";
import type { LibraryRuntime, Scope } from "./runtime";
import { audioPath, duration } from "./routes";
import { Icon } from "./icons";
import { Transport } from "./transport";
import { scopeKey, stopEvent } from "./shelf";
import "./dock.css";

import { Playback, useClock } from "./playback";

type Props = Pick<LibraryRuntime, "scope" | "lang" | "go"> & { children: ReactNode };
export function PlayerProvider({ scope, lang, go, children }: Props) {
  const { accountId, churchId } = scope;
  const transport = useMemo(() => new Transport({ accountId, churchId }), [accountId, churchId]);
  const active = useSyncExternalStore(transport.observe, transport.isActive, () => false);
  const context = useMemo(() => ({ active, transport }), [active, transport]);
  useEffect(() => {
    const reset = (event: Event) => {
      const detail = (event as CustomEvent<Scope & { erase?: boolean }>).detail;
      if (detail?.accountId === accountId && (!detail.churchId || detail.churchId === churchId))
        transport.close(Boolean(detail.erase));
    };
    const updated = (event: StorageEvent) => {
      if (
        event.key === scopeKey({ accountId, churchId }) + "permitted" &&
        (!event.newValue || event.newValue === "0")
      ) {
        transport.close(true);
        window.dispatchEvent(new Event("tc:vp-refresh"));
      }
    };
    window.addEventListener(stopEvent, reset);
    window.addEventListener("storage", updated);
    return () => {
      window.removeEventListener(stopEvent, reset);
      window.removeEventListener("storage", updated);
      transport.close();
    };
  }, [accountId, churchId, transport]);
  return (
    <Playback.Provider value={context}>
      {children}
      {active && <Dock transport={transport} go={go} es={lang === "es"} />}
    </Playback.Provider>
  );
}
function Dock({ transport: t, go, es }: { transport: Transport; go: LibraryRuntime["go"]; es: boolean }) {
  const state = useClock(t);
  const { entry, n, time, length, paused, waiting, error } = state;
  const track = entry?.tracks?.[n - 1];
  const node = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = node.current;
    if (!el) return;
    const root = document.documentElement;
    const measure = () =>
      root.style.setProperty("--vp-dock-height", Math.ceil(el.getBoundingClientRect().height + 12) + "px");
    measure();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    observer?.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
      root.style.removeProperty("--vp-dock-height");
    };
  }, []);
  if (!entry || !track) return null;
  const label = error
    ? es
      ? "Reintentar audio"
      : "Retry audio"
    : waiting
      ? es
        ? "Cancelar carga"
        : "Cancel loading"
      : paused
        ? es
          ? "Reproducir"
          : "Play"
        : es
          ? "Pausar"
          : "Pause";
  return (
    <aside
      className="vp-dock"
      data-private-controls=""
      data-vp="dock"
      ref={node}
      aria-label={es ? "Reproductor VARONES" : "VARONES player"}
    >
      <button
        type="button"
        className="vpd-play"
        onClick={t.toggle}
        aria-label={label}
        data-vp="dock-toggle"
        title={label}
      >
        <Icon name={error ? "forward" : waiting ? "close" : paused ? "play" : "pause"} size={19} />
      </button>
      <button
        type="button"
        data-vp="dock-open"
        className="vpd-info"
        onClick={() => go(audioPath(entry.id, n))}
        aria-label={(es ? "Abrir reproductor · " : "Open player · ") + track.name}
      >
        <strong>{track.name}</strong>
        <span>
          {error
            ? es
              ? "Reintentar audio"
              : "Retry audio"
            : waiting
              ? es
                ? "Cargando…"
                : "Loading…"
              : duration(time) + " / " + duration(length)}{" "}
          · {entry.title}
        </span>
      </button>
      <button
        type="button"
        data-vp="dock-back"
        className="vpd-skip"
        aria-label={es ? "Retroceder 15 segundos" : "Back 15 seconds"}
        onClick={() => t.jump(-15)}
      >
        <Icon name="reverse" size={23} />
        <small>15</small>
      </button>
      <button
        type="button"
        data-vp="dock-next"
        className="vpd-next"
        disabled={n >= entry.tracks!.length}
        onClick={() => t.step(1)}
        aria-label={es ? "Pista siguiente" : "Next track"}
      >
        <Icon name="next" />
      </button>
      <button
        type="button"
        aria-label={es ? "Cerrar reproductor" : "Close player"}
        onClick={() => t.close()}
        data-vp="dock-close"
      >
        <Icon name="close" />
      </button>
      <div className="vpd-line">
        <span style={{ width: Math.min(100, length ? (time / length) * 100 : 0) + "%" }} />
      </div>
    </aside>
  );
}
