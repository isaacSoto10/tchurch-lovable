"use client";

import { useEffect, useId, useRef, useState, type ComponentType, type ReactNode } from "react";
import type { Destination, Lang } from "./model";

export type Runtime = {
  lang: Lang;
  query: string;
  native: boolean;
  request: <T>(path: string, input?: unknown) => Promise<T>;
  go: (href: string, replace?: boolean) => void;
  open?: (url: string) => void;
  preview?: (url: string) => void;
  onDisable?: () => void;
  save: (blob: Blob, name: string) => Promise<void>;
  Code: ComponentType<{ url: string }>;
};
const paths = {
  book: "M12 6Q7 3 2 5V20Q7 18 12 21Q17 18 22 20V5Q17 3 12 6V21",
  bible: "M6 3H19V21H6A2 2 0 0 1 4 19V5A2 2 0 0 1 6 3M4 18H19M12 6V15M9 9H15",
  sermon:
    "M5 4H19A2 2 0 0 1 21 6V16A2 2 0 0 1 19 18H5A2 2 0 0 1 3 16V6A2 2 0 0 1 5 4M10 8L15 11L10 14ZM8 21H16",
  episode: "M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12M10 8L16 12L10 16Z",
  audio: "M3 14V12A9 9 0 0 1 21 12V14M3 14H7V21H5Q3 21 3 19ZM21 14H17V21H19Q21 21 21 19Z",
  qr: "M3 3H10V10H3ZM14 3H21V10H14ZM3 14H10V21H3ZM14 14H17V17H14ZM21 14V18M14 21H17M21 21H20",
  arrow: "M6 18L18 6M6 6H18V18",
  back: "M20 12H4M11 5L4 12L11 19",
  right: "M5 12H20M13 5L20 12L13 19",
  copy: "M8 8H20V21H8ZM15 8V3H3V16H8",
  save: "M12 3V16M7 11L12 16L17 11M4 17V21H20V17",
  print: "M6 9V3H18V9M6 18H3V9H21V18H18M6 14H18V22H6ZM17 11H18",
  close: "M5 5L19 19M19 5L5 19",
  check: "M4 12L9 17L20 6",
  plus: "M12 4V20M4 12H20",
  time: "M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12M12 6V12L16 14",
};
export function Icon({ name }: { name: keyof typeof paths | "read" }) {
  return (
    <svg
      aria-hidden="true"
      width="19"
      height="19"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name === "read" ? "book" : name]} />
    </svg>
  );
}

export function Modal({
  title,
  close,
  lang,
  children,
  wide = false,
}: {
  title: string;
  close: () => void;
  lang: Lang;
  children: ReactNode;
  wide?: boolean;
}) {
  const box = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    el.showModal();
    return () => {
      el.close();
      document.body.style.overflow = prev;
    };
  }, []);
  return (
    <dialog
      ref={box}
      aria-labelledby={id}
      className={"lf-dialog" + (wide ? " lf-wide" : "")}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className="lf-row lf-dialog-head">
        <h2 id={id}>{title}</h2>
        <button
          type="button"
          aria-label={lang === "es" ? "Cerrar" : "Close"}
          onClick={close}
          className="lf-btn lf-icon"
        >
          <Icon name="close" />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function DestinationLink({ rt, link }: { rt: Runtime; link: Destination }) {
  return (
    <a
      href={link.url}
      target="_blank"
      rel="noreferrer noopener"
      onClick={(event) => {
        if (link.kind === "sermon") {
          event.preventDefault();
          rt.go(new URL(link.url).pathname);
        } else if (rt.preview && link.url.startsWith("https://varonespodcast.com/")) {
          event.preventDefault();
          rt.preview(link.url);
        } else if (rt.open) {
          event.preventDefault();
          rt.open(link.url);
        }
      }}
    >
      <Icon name={link.kind} />
      <span>{link.title}</span>
      <Icon name="arrow" />
    </a>
  );
}
export function QrView({ rt, links, close }: { rt: Runtime; links: Destination[]; close: () => void }) {
  const [idx, setIdx] = useState(0);
  const es = rt.lang === "es";
  const link = links[idx];
  return (
    <Modal title={es ? "Escanea el código" : "Scan the code"} close={close} lang={rt.lang}>
      {links.length > 1 && (
        <div className="lf-bar">
          {links.map((d, i) => (
            <button
              key={d.kind}
              type="button"
              className="lf-btn"
              aria-pressed={i === idx}
              onClick={() => setIdx(i)}
            >
              {d.title}
            </button>
          ))}
        </div>
      )}
      <div className="lf-projection">
        <rt.Code key={link.url} url={link.url} />
        <h3>{link.title}</h3>
        <a
          href={link.url}
          rel="noopener noreferrer"
          target="_blank"
          onClick={(e) => {
            if (rt.preview && link.url.startsWith("https://varonespodcast.com/")) {
              e.preventDefault();
              close();
              rt.preview(link.url);
            }
          }}
        >
          {link.url}
        </a>
      </div>
    </Modal>
  );
}
