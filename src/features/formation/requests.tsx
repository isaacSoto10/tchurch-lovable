"use client";

import { useCallback, useState, useEffect, useRef } from "react";
import type { Runtime } from "./common";
import type { Lang } from "./model";

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return;
  } catch {
    /* Use the focused document on older WebViews. */
  }
  const input = document.createElement("textarea");
  input.value = text;
  input.style.cssText = "position:fixed;left:0;top:0;opacity:0";
  (document.querySelector("dialog[open]") || document.body).append(input);
  try {
    input.focus();
    input.select();
    if (!document.execCommand("copy")) throw new Error("COPY_FAILED");
  } finally {
    input.remove();
  }
}
export function failText(lang: Lang, error: unknown) {
  const es = lang === "es";
  const err = error as { message?: string; status?: number; body?: { error?: string } };
  const code = err?.body?.error || err?.message;
  if (code === "ALREADY_OPEN")
    return es
      ? "Ya hay un seguimiento abierto para ese contacto."
      : "This contact already has an open request.";
  if (code === "INVALID_SERMON")
    return es
      ? "Este sermón ya no está disponible en esta iglesia."
      : "This sermon is unavailable in this church.";
  if (code === "INVALID_CONTACT")
    return es
      ? "Escribe un correo válido o un teléfono de 7 a 15 dígitos."
      : "Enter a valid email or a 7–15 digit phone number.";
  if (code === "COPY_FAILED")
    return es ? "No se pudo copiar. Guarda el archivo de texto." : "Copy failed. Save the text file instead.";
  if (err?.status === 409)
    return es
      ? "Alguien modificó estos datos. Actualiza antes de continuar."
      : "These details changed. Refresh before continuing.";
  if (err?.status === 401 || err?.status === 403)
    return es
      ? "Tu cuenta no tiene acceso a esta sección en esta iglesia."
      : "Your account does not have access to this section in this church.";
  if (err?.status === 400)
    return es
      ? "Revisa las fechas, el pasaje y los campos obligatorios."
      : "Check dates, passage and required fields.";
  return es
    ? "No se pudo completar la operación. Revisa tu conexión y vuelve a intentarlo."
    : "Something went wrong. Check your connection and try again.";
}
export function useRemote<T>(rt: Runtime, path: string) {
  const { request, lang } = rt;
  const [data, setData] = useState<{ path: string; value: T } | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const sequence = useRef(0);
  const load = useCallback(
    (signal?: AbortSignal) => {
      const version = ++sequence.current;
      const current = () => !signal?.aborted && version === sequence.current;
      return request<T>(path)
        .then((value) => {
          if (!current()) return;
          setData({ path, value });
          setError("");
        })
        .catch((e) => {
          if (!current()) return;
          setError(failText(lang, e));
          setData(null);
        })
        .finally(() => {
          if (current()) setLoading(false);
        });
    },
    [request, path, lang],
  );
  const reload = useCallback(() => {
    setError("");
    setLoading(true);
    return load();
  }, [load]);
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);
  const gate = (
    <div className="lf-panel lf-stack" aria-busy={loading}>
      {error ? (
        <>
          <p role="alert">{error}</p>
          <button type="button" className="lf-btn" onClick={reload}>
            {lang === "es" ? "Reintentar" : "Try again"}
          </button>
        </>
      ) : (
        <p role="status">{lang === "es" ? "Cargando…" : "Loading…"}</p>
      )}
    </div>
  );
  return { value: data?.path === path ? data.value : null, gate, reload, loading };
}
export function useTask(lang: Lang) {
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const run = async (action: () => Promise<string | void>) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      setMessage((await action()) || "");
    } catch (e) {
      setError(failText(lang, e));
    } finally {
      setBusy(false);
      lock.current = false;
    }
  };
  const status = error ? (
    <p role="alert" className="lf-error">
      {error}
    </p>
  ) : message ? (
    <p role="status" className="lf-success">
      {message}
    </p>
  ) : busy ? (
    <p role="status" className="lf-muted">
      {lang === "es" ? "Un momento…" : "Working…"}
    </p>
  ) : null;
  return {
    busy,
    run,
    status,
    error,
    setError,
    clear: () => {
      setError("");
      setMessage("");
    },
  };
}
