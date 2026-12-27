"use client";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import type { LibraryRuntime } from "./runtime";
import { fromVarones } from "./routes";
import "./preview.css";

const Reading = lazy(() => import("./library").then(({ Library }) => ({ default: Library })));
export function Preview({ url, rt, close }: { url: string; rt: LibraryRuntime; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [trail, set] = useState<string[]>(() => [fromVarones(url) || "/biblioteca"]);
  const path = trail[trail.length - 1];
  const scopeKey = JSON.stringify([rt.scope.accountId, rt.scope.churchId]);
  const scope = useMemo(
    () => ({ accountId: rt.scope.accountId, churchId: rt.scope.churchId }),
    [rt.scope.accountId, rt.scope.churchId],
  );
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    const prev = document.body.style.overflow;
    const focus = document.activeElement;
    if (typeof d.showModal === "function") d.showModal();
    else d.setAttribute("open", "");
    document.body.style.overflow = "hidden";
    return () => {
      d.close?.();
      document.body.style.overflow = prev;
      if (focus instanceof HTMLElement) focus.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    body.current?.scrollTo({ top: 0 });
  }, [path]);
  const local: LibraryRuntime = {
    ...rt,
    scope,
    query: path.split("?")[1] || "",
    go: (url, replace = false) => {
      if (!/^\/biblioteca(?:\?|$)/.test(url)) return;
      set((old) => [...(replace ? old.slice(0, -1) : old), url].slice(-20));
    },
  };
  const es = rt.lang === "es";
  return (
    <dialog
      ref={dialog}
      className="vp-preview"
      data-private-controls=""
      aria-labelledby="vp-preview-title"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className="vp-return">
        {trail.length > 1 && (
          <button type="button" onClick={() => set((old) => old.slice(0, -1))}>
            ← {es ? "Atrás" : "Back"}
          </button>
        )}
        <strong id="vp-preview-title">{es ? "Biblioteca VARONES" : "VARONES Library"}</strong>
        <button type="button" data-vp="return" onClick={close}>
          {es ? "Volver al estudio" : "Back to study"} <span aria-hidden="true">×</span>
        </button>
      </div>
      <div ref={body} className="vp-preview-body">
        <Suspense fallback={<p role="status">{es ? "Abriendo…" : "Opening…"}</p>}>
          <Reading key={scopeKey} rt={local} inline />
        </Suspense>
      </div>
    </dialog>
  );
}
