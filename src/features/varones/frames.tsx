"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { LibraryRuntime } from "./runtime";
import { isSourceAllowed, site } from "./runtime";
import type { LibraryBook, LibraryEntry } from "./contract";
import {
  bookPath,
  videoFor,
  duration,
  passageFor,
  passageName,
  passagePath,
  pathOf,
  sourceUrl,
  studyPath,
  validPassage,
  type Passage,
} from "./routes";
import { Icon } from "./icons";
import { Cover, Dialog, PausableSource, Save, Share, Study } from "./tools";
import { readValue, remember, writeValue } from "./shelf";
import { usePlayer } from "./player";

type FrameMessage = Record<string, unknown>;
type FrameProps = {
  rt: LibraryRuntime;
  src: string;
  kind: "video" | "biblia" | "voz" | "pdf";
  title: string;
  onAction?: (m: FrameMessage) => void;
  fallback?: React.ReactNode;
};
function SourceFrame({ rt, src, kind, title, onAction, fallback }: FrameProps) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [failure, setFailure] = useState(false);
  const [retry, reload] = useState(0);
  const [ready, setReady] = useState(false);
  const t = usePlayer()?.transport;
  const send = useCallback(
    (type: string) => ref.current?.contentWindow?.postMessage({ app: "tchurch-library", type }, site),
    [],
  );
  const es = rt.lang === "es";
  useEffect(() => {
    if (ready || failure) return;
    // Some WKWebView versions omit the frame load event. Retry only the origin-pinned handshake.
    const retryConnect = window.setInterval(() => send("connect"), 550);
    const timeout = window.setTimeout(() => setFailure(true), 15000);
    return () => {
      window.clearTimeout(timeout);
      window.clearInterval(retryConnect);
    };
  }, [ready, failure, retry, send]);
  useEffect(() => {
    function receive(event: MessageEvent) {
      if (
        event.origin !== site ||
        !ref.current?.contentWindow ||
        event.source !== ref.current.contentWindow ||
        event.data?.app !== "varones-reader"
      )
        return;
      if (event.data.type === "ready") {
        setReady(true);
        setFailure(false);
      } else if (event.data.type === "playing") t?.pause();
      else if (event.data.type === "video-error") {
        setFailure(true);
      } else onAction?.(event.data);
    }
    function pause() {
      send("pause");
    }
    window.addEventListener("message", receive);
    window.addEventListener("tc:vp-play", pause);
    send("connect");
    return () => {
      window.removeEventListener("message", receive);
      window.removeEventListener("tc:vp-play", pause);
    };
  }, [send, t, onAction, retry]);
  return (
    <div className="vp-frame-wrap">
      <div className={"vp-frame vp-frame-" + kind}>
        {!ready && !failure && (
          <div className="vp-frame-status" role="status">
            {es ? "Abriendo…" : "Opening…"}
          </div>
        )}
        <iframe
          ref={ref}
          key={src + retry}
          title={title}
          data-vp={kind + "-frame"}
          src={src}
          allowFullScreen={kind === "video"}
          sandbox={
            kind === "video"
              ? "allow-scripts allow-same-origin allow-presentation"
              : "allow-scripts allow-same-origin allow-forms"
          }
          allow={
            kind === "video"
              ? "autoplay; encrypted-media; picture-in-picture; fullscreen"
              : kind === "voz"
                ? "microphone https://varonespodcast.com"
                : "clipboard-write https://varonespodcast.com"
          }
          referrerPolicy="no-referrer"
          onError={() => setFailure(true)}
          onLoad={() => send("connect")}
        />
      </div>
      {failure && (
        <div className="vp-message" role="alert">
          <span>{es ? "No se pudo cargar todo el contenido." : "Could not load all content."}</span>
          <button
            type="button"
            className="vp-btn"
            onClick={() => {
              setFailure(false);
              setReady(false);
              reload((n) => n + 1);
            }}
          >
            {es ? "Reintentar" : "Retry"}
          </button>
          {fallback}
        </div>
      )}
    </div>
  );
}
export function Bible({
  rt,
  books,
  canPrepare,
}: {
  rt: LibraryRuntime;
  books: LibraryBook[];
  canPrepare: boolean;
}) {
  const es = rt.lang === "es";
  const [first] = useState(() => {
    const q = new URLSearchParams(rt.query);
    const found = passageFor(q);
    const recent = readValue<Passage | null>(rt.scope, "bible", null);
    if (!q.has("libro") && recent && validPassage(recent, books))
      return { ...recent, ...(q.has("version") ? { version: found.version } : {}) };
    return validPassage(found, books) ? found : passageFor(new URLSearchParams());
  });
  const [place, set] = useState(first);
  const path = passagePath(place);
  const label = passageName(place, books);
  const src = site + "/tchurch/biblia/?" + passagePath(first).split("?")[1].replace("view=biblia&", "");
  const canonical = site + "/biblia/?" + path.split("?")[1].replace("view=biblia&", "");
  const study = studyPath(
    place.version === "LBLA" ? "la-biblia-de-las-americas" : "reina-valera-1960",
    place,
  );
  const receive = useCallback(
    (m: FrameMessage) => {
      if (m.type !== "passage") return;
      const p = {
        libro: m.libro,
        capitulo: m.capitulo,
        versiculo: m.versiculo,
        version: m.version,
      } as Passage;
      if (!validPassage(p, books)) return;
      set(p);
      writeValue(rt.scope, "bible", p, false);
      remember(rt.scope, {
        id: "bible",
        kind: "passage",
        title: passageName(p, books),
        label: p.version === "ambas" ? "RVR1960 · LBLA" : p.version,
        path: passagePath(p),
      });
    },
    [books, rt.scope],
  );
  return (
    <section className="vp-stack">
      <div className="vp-line">
        <div>
          <small className="vp-eyebrow">{es ? "Biblia" : "Bible"} · VARONES</small>
          <h1 className="vp-subtitle">{label}</h1>
        </div>
        <div className="vp-actions">
          <Save rt={rt} place={{ id: path, path, title: label, label: place.version, kind: "passage" }} />
          <Share rt={rt} title={label} url={canonical} />
          {canPrepare && <Study rt={rt} href={study} />}
        </div>
      </div>
      <SourceFrame
        rt={rt}
        kind="biblia"
        title={es ? "Biblia en español, lector de VARONES" : "VARONES Bible reader"}
        src={src}
        onAction={receive}
      />
    </section>
  );
}

export function Voice({ rt }: { rt: LibraryRuntime }) {
  const [pay, setPay] = useState("");
  const [failed, setFailed] = useState(false);
  const receive = useCallback((m: FrameMessage) => {
    if (m.type !== "checkout" || typeof m.url !== "string" || !isSourceAllowed(m.url)) return;
    const domain = new URL(m.url).hostname;
    if (domain === "www.paypal.com" || domain === "checkout.stripe.com") {
      setPay(m.url);
      setFailed(false);
    }
  }, []);
  const es = rt.lang === "es";
  return (
    <section className="vp-stack">
      <div>
        <p className="vp-eyebrow">VARONES · {es ? "En directo" : "Live"}</p>
        <h1 className="vp-subtitle">{es ? "Tu voz en el programa" : "Your voice on the show"}</h1>
      </div>
      <p className="vp-note">
        {es
          ? "El mensaje se comparte con el programa solo si das tu autorización. El aporte se confirma con el proveedor de pago."
          : "Your message is shared with the show only with your consent. Confirm the contribution with the payment provider."}
      </p>
      <SourceFrame
        rt={rt}
        kind="voz"
        title={es ? "Grabadora de VARONES" : "Voice recorder"}
        onAction={receive}
        src={site + "/tchurch/voz/"}
      />
      {pay && (
        <Dialog rt={rt} close={() => setPay("")} title={es ? "Finalizar el aporte" : "Complete contribution"}>
          <p>
            {es
              ? "El pago de US$1 sigue pendiente. Confírmalo en la página segura del proveedor."
              : "The US$1 payment is pending. Confirm on the provider's secure page."}
          </p>
          <button
            type="button"
            className="vp-btn vp-dark"
            onClick={() => {
              void rt
                .openSource(pay)
                .then(() => setPay(""))
                .catch(() => setFailed(true));
            }}
          >
            {es ? "Continuar con " : "Continue with "}
            {new URL(pay).hostname === "www.paypal.com" ? "PayPal" : "Stripe"} <Icon name="link" />
          </button>
          {failed && (
            <p role="alert">
              {es
                ? "No se pudo abrir el pago. Inténtalo de nuevo."
                : "Cannot open the checkout page. Try again."}
            </p>
          )}
        </Dialog>
      )}
    </section>
  );
}
export function FileControl({
  entry,
  format,
  rt,
}: {
  entry: LibraryEntry;
  format: "pdf" | "epub";
  rt: LibraryRuntime;
}) {
  const [busy, setBusy] = useState(false);
  const [fail, setFailure] = useState(false);
  const file = "/libros/" + entry.id + "." + format;
  const es = rt.lang === "es";
  if (entry[format] !== file) return null;
  async function get() {
    setBusy(true);
    setFailure(false);
    try {
      const res = await fetch(site + file, {
        credentials: "omit",
        redirect: "error",
        referrerPolicy: "no-referrer",
      });
      if (!res.ok || Number(res.headers.get("content-length")) > 18_000_000) throw new Error();
      const blob = await res.blob();
      const sig = new Uint8Array(await blob.slice(0, 4).arrayBuffer());
      if (
        blob.size > 18_000_000 ||
        (format === "pdf" ? String.fromCharCode(...sig) !== "%PDF" : sig[0] !== 80 || sig[1] !== 75)
      )
        throw new Error();
      await rt.save(blob, entry.id + "." + format);
    } catch {
      setFailure(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button type="button" data-vp={"download-" + format} className="vp-btn" disabled={busy} onClick={get}>
        <Icon name="download" />
        {busy ? (es ? "Preparando…" : "Preparing…") : (es ? "Guardar " : "Save ") + format.toUpperCase()}
      </button>
      {fail && (
        <span role="alert" className="vp-warning">
          {es ? "No se pudo guardar. Inténtalo de nuevo." : "Could not save. Try again."}
        </span>
      )}
    </>
  );
}
export function DocumentView({ entry: e, rt }: { entry: LibraryEntry; rt: LibraryRuntime }) {
  const es = rt.lang === "es";
  const [initial] = useState(() => readValue(rt.scope, "pdf:" + e.id, 1));
  const receive = useCallback(
    (m: FrameMessage) => {
      if (
        m.type === "pdf-page" &&
        m.id === e.id &&
        typeof m.page === "number" &&
        Number.isSafeInteger(m.page) &&
        m.page > 0 &&
        m.page < 10000
      ) {
        writeValue(rt.scope, "pdf:" + e.id, m.page, false);
        remember(rt.scope, {
          kind: "pdf",
          label: "PDF · " + m.page,
          path: pathOf({ id: e.id, mode: "pdf" }),
          id: e.id,
          title: e.title,
        });
      }
    },
    [e, rt.scope],
  );
  return (
    <section className="vp-stack">
      <div className="vp-line">
        <h1 className="vp-subtitle">{e.title}</h1>
        <div className="vp-actions">
          <button type="button" className="vp-btn" onClick={() => rt.go(bookPath(e.id))}>
            <Icon name="book" />
            {es ? "Versión de texto" : "Text edition"}
          </button>
          <FileControl entry={e} format="pdf" rt={rt} />
        </div>
      </div>
      <SourceFrame
        kind="pdf"
        rt={rt}
        title={"PDF · " + e.title}
        src={site + "/tchurch/pdf/?id=" + encodeURIComponent(e.id) + "&page=" + initial}
        onAction={receive}
      />
    </section>
  );
}
export function Episode({
  entry: e,
  rt,
  entries,
  canPrepare,
}: {
  entry: LibraryEntry;
  rt: LibraryRuntime;
  entries: LibraryEntry[];
  canPrepare: boolean;
}) {
  const es = rt.lang === "es",
    id = videoFor(e);
  const [resume] = useState(() => readValue(rt.scope, "video:" + id, 0));
  const [start, setStart] = useState<number | null>(null);
  const t = usePlayer()?.transport;
  const original = "https://www.youtube.com/watch?v=" + id;
  const play = (second: number) => {
    t?.pause();
    setStart(second);
  };
  const receive = useCallback(
    (m: FrameMessage) => {
      if (
        m.type !== "video-time" ||
        m.id !== id ||
        typeof m.second !== "number" ||
        !Number.isSafeInteger(m.second) ||
        m.second < 0 ||
        m.second >= 86400
      )
        return;
      const time = m.ended ? 0 : m.second;
      writeValue(rt.scope, "video:" + id, time, false);
      remember(rt.scope, {
        title: e.title,
        id: e.id,
        path: bookPath(e.id),
        kind: "episode",
        label: time ? duration(time) : e.topic,
      });
    },
    [e, rt.scope, id],
  );
  return (
    <article className="vp-stack">
      <div className="vp-episode">
        <div>
          {start === null ? (
            <button
              type="button"
              data-vp="video-play"
              className="vp-poster"
              aria-label={es ? "Reproducir episodio" : "Play episode"}
              onClick={() => play(0)}
            >
              <Cover entry={e} priority />
              <span>
                <Icon name="play" size={26} />
              </span>
            </button>
          ) : (
            <SourceFrame
              key={start}
              kind="video"
              title={e.title}
              rt={rt}
              src={site + "/tchurch/video/?id=" + id + "&segundo=" + start}
              onAction={receive}
              fallback={
                <PausableSource rt={rt} url={original} label={es ? "Ver en YouTube" : "Watch on YouTube"} />
              }
            />
          )}
          {start === null && resume > 3 && (
            <button className="vp-link" type="button" onClick={() => play(resume)}>
              {es ? "Continuar desde " : "Resume from "}
              {duration(resume)}
            </button>
          )}
        </div>
        <div className="vp-stack">
          <p className="vp-eyebrow">
            {e.topic} {e.duration && " · " + e.duration}
          </p>
          <h1 className="vp-subtitle">{e.title}</h1>
          <p>{e.description}</p>
          <small className="vp-note">
            {e.author}{" "}
            {e.date &&
              " · " +
                new Date(e.date + "T12:00:00").toLocaleDateString(es ? "es-US" : "en-US", {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                })}
          </small>
          <div className="vp-actions">
            <Save
              rt={rt}
              place={{ id: e.id, kind: "episode", path: bookPath(e.id), label: e.author, title: e.title }}
            />
            <Share rt={rt} title={e.title} url={sourceUrl(e)} />
            {canPrepare && e.study && <Study rt={rt} href={studyPath(e.id)} />}
          </div>
        </div>
      </div>
      {e.moments?.length ? (
        <section className="vp-stack">
          <h2>{es ? "Momentos del episodio" : "Episode chapters"}</h2>
          <div className="vp-outline">
            {e.moments.map((c) => (
              <button type="button" key={c.seconds} onClick={() => play(c.seconds)}>
                <span>{duration(c.seconds)}</span>
                <b>{c.title}</b>
                <Icon name="play" size={17} />
              </button>
            ))}
          </div>
        </section>
      ) : null}
      {e.related?.length ? (
        <section className="vp-stack">
          <h2>{es ? "Lecturas relacionadas" : "Related reading"}</h2>
          <div className="vp-outline">
            {e.related.map((r) => {
              const item = entries.find((row) => row.id === r.id);
              return item ? (
                <button type="button" key={r.id} onClick={() => rt.go(bookPath(r.id))}>
                  <Icon name="book" />
                  <div>
                    <b>{item.title}</b>
                    <p>{r.note}</p>
                  </div>
                  <Icon name="right" />
                </button>
              ) : null;
            })}
          </div>
        </section>
      ) : null}
    </article>
  );
}
export function External({ entry: e, rt }: { entry: LibraryEntry; rt: LibraryRuntime }) {
  const es = rt.lang === "es";
  const [open, setOpen] = useState(false);
  const safe = e.external && isSourceAllowed(e.href);
  const transport = usePlayer()?.transport;
  const isPdf = /\.pdf(?:$|\?)|[?&]format=pdf\b/i.test(e.href);
  return (
    <div className="vp-stack">
      <small className="vp-eyebrow">
        {e.source} · {e.type}
      </small>
      <h1 className="vp-subtitle">{e.title}</h1>
      <p className="vp-note">
        {e.author} · {e.language}
      </p>
      <p>{e.description}</p>
      <div className="vp-actions">
        {safe && !open && (
          <button
            type="button"
            className="vp-btn vp-dark"
            onClick={() => {
              setOpen(true);
              if (e.type === "Audio") transport?.pause();
            }}
          >
            <Icon name={isPdf ? "book" : "layout"} />
            {es ? "Ver aquí" : "View here"}
          </button>
        )}
        <Save
          rt={rt}
          place={{ id: e.id, kind: "resource", path: bookPath(e.id), title: e.title, label: e.author }}
        />
        {safe && <Share rt={rt} title={e.title} url={e.href} />}
      </div>
      {safe && open && (
        <>
          <div className="vp-line">
            <p className="vp-note">
              {es
                ? "El sitio de origen determina si permite la vista integrada."
                : "The source determines whether it can be embedded."}
            </p>
            <PausableSource rt={rt} url={e.href} label={es ? "Abrir original" : "Open original"} />
          </div>
          <iframe
            className="vp-external"
            data-vp="source"
            title={e.title}
            src={e.href}
            referrerPolicy="no-referrer"
            sandbox="allow-scripts allow-same-origin allow-forms allow-downloads"
          />
        </>
      )}
    </div>
  );
}
