"use client";

import { useState } from "react";
import {
  choose,
  clampVerse,
  normalized,
  reference,
  resourceFor,
  trackFor,
  verseCount,
  type Catalog,
  type Lang,
  type Material,
  type Week,
} from "./model";
import { Icon, Modal } from "./common";

const numbers = (n: number) =>
  Array.from({ length: n }, (_, i) => (
    <option key={i + 1} value={i + 1}>
      {i + 1}
    </option>
  ));
function MaterialSelector({
  catalog,
  pick,
  close,
  lang,
}: {
  catalog: Catalog;
  pick: (m: Material) => void;
  close: () => void;
  lang: Lang;
}) {
  const [filter, set] = useState("all");
  const [search, find] = useState("");
  const es = lang === "es";
  const labels = [
    ["all", es ? "Todo" : "All"],
    ["read", es ? "Lectura" : "Readings"],
    ["audio", "Audio"],
    ["episode", es ? "Episodios" : "Episodes"],
    ["bible", es ? "Biblia" : "Bible"],
  ];
  const list = catalog.entries.filter((e) => {
    const fields = normalized([e.title, e.author, e.topic, e.type].join(" "));
    return (
      (filter === "all" ||
        (filter === "audio" && e.tracks?.length) ||
        (filter === "read" && e.units?.length) ||
        (filter === "episode" && e.type === "Episodio") ||
        (filter === "bible" && e.type === "Biblia")) &&
      normalized(search)
        .split(/\s+/)
        .every((s) => fields.includes(s))
    );
  });
  return (
    <Modal title={es ? "Biblioteca de VARONES" : "VARONES library"} close={close} lang={lang} wide>
      <label>
        {es ? "Título, autor o tema" : "Title, author or topic"}
        <input
          type="search"
          value={search}
          onChange={(e) => find(e.target.value)}
          placeholder={es ? "Buscar en el catálogo…" : "Search the catalog…"}
        />
      </label>
      <div className="lf-bar">
        {labels.map(([id, label]) => (
          <button
            type="button"
            className="lf-btn"
            key={id}
            onClick={() => set(id)}
            aria-pressed={id === filter}
          >
            {label}
          </button>
        ))}
      </div>
      <p role="status" className="lf-muted">
        {list.length} {es ? "resultados" : "results"}
      </p>
      <div className="lf-items">
        {list.map((m) => (
          <button type="button" key={m.id} data-resource={m.id} className="lf-pick" onClick={() => pick(m)}>
            <Icon
              name={
                m.type === "Episodio"
                  ? "episode"
                  : m.type === "Biblia"
                    ? "bible"
                    : m.type === "Audiolibro"
                      ? "audio"
                      : "book"
              }
            />
            <span>
              <b>{m.title}</b>
              <small>
                {[m.author, m.type, m.tracks?.length && m.type !== "Audiolibro" ? "Audio" : "", m.duration]
                  .filter(Boolean)
                  .join(" · ")}
              </small>
            </span>
            <Icon name="right" />
          </button>
        ))}
      </div>
    </Modal>
  );
}

export function EditWeek({
  week: w,
  catalog,
  lang,
  onChange,
}: {
  week: Week;
  catalog: Catalog | null;
  lang: Lang;
  onChange: (week: Week) => void;
}) {
  const es = lang === "es";
  const [picker, setPicker] = useState(false);
  const entry = resourceFor(w, catalog);
  const track = entry && trackFor(w, entry);
  const change = (update: Partial<Week>) =>
    onChange(catalog ? clampVerse({ ...w, ...update }, catalog) : { ...w, ...update });
  return (
    <>
      <label>
        {es ? "Tema de la semana" : "Week topic"}
        <input maxLength={120} required value={w.name} onChange={(e) => change({ name: e.target.value })} />
      </label>
      {catalog && (
        <div className="lf-block lf-stack">
          <div className="lf-row">
            <h3>{es ? "Recurso de VARONES" : "VARONES resource"}</h3>
            <button
              type="button"
              data-life="catalogo"
              className="lf-link"
              onClick={() => setPicker(true)}
              aria-haspopup="dialog"
            >
              {entry ? (es ? "Cambiar recurso" : "Change resource") : es ? "Buscar recurso" : "Find resource"}
            </button>
          </div>
          {entry ? (
            <>
              <div className="lf-pick">
                <Icon name="book" />
                <div>
                  <b>{entry.title}</b>
                  <small>
                    {entry.author} · {entry.type}
                  </small>
                </div>
                <button
                  type="button"
                  aria-label={es ? "Quitar recurso" : "Remove resource"}
                  className="lf-btn lf-icon"
                  onClick={() => {
                    const passage = reference(w, catalog);
                    onChange({ ...choose(w), passage });
                  }}
                >
                  <Icon name="close" />
                </button>
              </div>
              {entry.units && (
                <label>
                  {es ? "Sección de la obra" : "Reading section"}
                  <select value={w.unit ?? ""} onChange={(e) => onChange(choose(w, entry, e.target.value))}>
                    {entry.units.map((u, i) => (
                      <option key={u.id} value={u.id}>
                        {i + 1}. {u.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {entry.type === "Audiolibro" && (
                <label>
                  {es ? "Capítulo del audiolibro" : "Audiobook chapter"}
                  <select
                    value={w.track ?? ""}
                    onChange={(e) => onChange(choose(w, entry, undefined, Number(e.target.value)))}
                  >
                    {entry.tracks?.map((t) => (
                      <option key={t.n} value={t.n}>
                        {t.n}. {t.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {track && entry.type !== "Audiolibro" && (
                <div className="lf-row">
                  <label className="lf-check">
                    <input
                      type="checkbox"
                      checked={w.audio}
                      onChange={(e) => change({ audio: e.target.checked })}
                    />
                    {es ? "Incluir enlace al audio" : "Include audio link"}
                  </label>
                  <small>
                    {Math.floor(track.time / 60)} min {track.time % 60} s
                  </small>
                </div>
              )}
            </>
          ) : (
            <p className="lf-muted">
              {es
                ? "Opcional. Elige una lectura, un audio, un episodio o una versión de la Biblia."
                : "Optional. Choose a reading, audio, an episode or a Bible version."}
            </p>
          )}
          {picker && (
            <MaterialSelector
              catalog={catalog}
              lang={lang}
              close={() => setPicker(false)}
              pick={(m) => {
                const next = choose(w, m);
                if (!entry && /^(Semana|Week) \d+$/.test(w.name)) next.name = m.title.slice(0, 120);
                onChange(clampVerse(next, catalog));
                setPicker(false);
              }}
            />
          )}
        </div>
      )}
      <div className="lf-block lf-stack">
        {catalog && entry ? (
          <>
            <h3>{es ? "Pasaje bíblico" : "Bible passage"}</h3>
            <div className="lf-passage">
              <label>
                {es ? "Libro" : "Book"}
                <select
                  value={w.book}
                  onChange={(e) => change({ book: Number(e.target.value), chapter: 1, verse: 0 })}
                >
                  {catalog.books.map((b, i) => (
                    <option key={b.name} value={i + 1}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {es ? "Capítulo" : "Chapter"}
                <select
                  value={w.chapter}
                  onChange={(e) => change({ chapter: Number(e.target.value), verse: 0 })}
                >
                  {numbers(catalog.books[w.book - 1].chapters.length)}
                </select>
              </label>
              <label>
                {es ? "Versículo" : "Verse"}
                <select value={w.verse} onChange={(e) => change({ verse: Number(e.target.value) })}>
                  <option value={0}>{es ? "Todo" : "All"}</option>
                  {numbers(verseCount(w, catalog))}
                </select>
              </label>
              <label>
                {es ? "Versión" : "Version"}
                <select
                  value={w.edition}
                  onChange={(e) => change({ edition: e.target.value as Week["edition"] })}
                >
                  <option value="ambas">{es ? "Ambas" : "Both"}</option>
                  <option>RVR1960</option>
                  <option>LBLA</option>
                </select>
              </label>
            </div>
          </>
        ) : (
          <label>
            {es ? "Pasaje bíblico" : "Bible passage"}
            <input
              placeholder={es ? "Juan 1:14" : "John 1:14"}
              value={w.passage}
              maxLength={160}
              onChange={(e) => change({ passage: e.target.value })}
            />
          </label>
        )}
        <label>
          {es ? "Pregunta para conversar" : "Question for discussion"}
          <textarea
            rows={4}
            maxLength={1000}
            value={w.question}
            onChange={(e) => change({ question: e.target.value })}
            placeholder={
              es
                ? "¿Qué aprendimos y cómo lo pondremos en práctica?"
                : "What did we learn and how will we put it into practice?"
            }
          />
        </label>
      </div>
    </>
  );
}
