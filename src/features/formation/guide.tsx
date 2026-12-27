"use client";

import { useRef, useState } from "react";
import { dateLabel, destinations, detail, reference, resourceFor, stepDays, asText } from "./model";
import { DestinationLink, Icon, Modal, QrView, type Runtime } from "./common";
import { copyText, useTask } from "./requests";
import type { SheetProps } from "./handout";

export function Guide({
  rt,
  info,
  index,
  preview = false,
}: {
  rt: Runtime;
  info: SheetProps;
  index: number;
  preview?: boolean;
}) {
  const { draft, catalog, lang, sermon, group } = info;
  const w = draft.weeks[index];
  const entry = resourceFor(w, catalog);
  const links = destinations(w, catalog, lang, sermon);
  const es = lang === "es";
  const [qr, setQr] = useState(false);
  const task = useTask(lang);
  const body = asText(draft, group, catalog, lang, sermon, index);
  const title = entry?.type === "Biblia" ? reference(w, catalog) : entry?.title || sermon?.title || w.name;
  return (
    <section className="lf-stack lf-preview">
      <div className="lf-row">
        <h2>{preview ? (es ? "Así lo verá el grupo" : "Group preview") : w.name}</h2>
        {links.length > 0 && (
          <button type="button" data-life="qr" className="lf-btn lf-quiet" onClick={() => setQr(true)}>
            <Icon name="qr" />
            {es ? "Mostrar QR" : "Show QR"}
          </button>
        )}
      </div>
      <article className={"lf-sheet" + (entry ? " lf-varones" : "")}>
        <div className="lf-mast">
          <div>
            {entry ? (
              <>
                <b>VARONES</b> <span>con Isaac Soto</span>
              </>
            ) : (
              <b>Tchurch</b>
            )}
          </div>
          <span>
            {es ? "Semana " : "Week "}
            {index + 1}
          </span>
        </div>
        <div className="lf-paper">
          <p>{[group, dateLabel(stepDays(draft.firstDay, index * 7), lang)].filter(Boolean).join(" · ")}</p>
          <h3>{title}</h3>
          <p>{detail(w, catalog) || reference(w, catalog)}</p>
          {w.resource && !entry && (
            <p role="alert">
              {es
                ? "El material ya no aparece en el catálogo."
                : "This resource is no longer in the catalog."}
            </p>
          )}
          <div className="lf-links">
            {links.map((link) => (
              <DestinationLink key={link.kind} rt={rt} link={link} />
            ))}
          </div>
          {w.question.trim() && (
            <div className="lf-question">
              <h4>{es ? "Para conversar" : "For discussion"}</h4>
              <p>{w.question}</p>
            </div>
          )}
        </div>
      </article>
      <div className="lf-bar lf-even">
        <button
          type="button"
          className="lf-btn lf-solid"
          disabled={task.busy}
          onClick={() =>
            task.run(async () => {
              await copyText(body);
              return es ? "Guía copiada." : "Guide copied.";
            })
          }
        >
          <Icon name="copy" />
          {es ? "Copiar guía" : "Copy guide"}
        </button>
        <button
          type="button"
          className="lf-btn"
          disabled={task.busy}
          onClick={() =>
            task.run(async () => {
              await rt.save(
                new Blob([body], { type: "text/plain;charset=utf-8" }),
                "Tchurch-" + draft.firstDay + "-" + (index + 1) + ".txt",
              );
            })
          }
        >
          <Icon name="save" />
          {es ? "Guardar texto" : "Save text"}
        </button>
      </div>
      {task.status}
      {entry && (
        <p className="lf-muted">
          {es
            ? "Los recursos se abren en Biblioteca VARONES. Puedes volver a la guía sin perder tus cambios."
            : "Resources open in the VARONES Library. Return to your guide without losing edits."}
        </p>
      )}
      {qr && links.length > 0 && <QrView rt={rt} links={links} close={() => setQr(false)} />}
    </section>
  );
}

export function ExportBar({ rt, info }: { rt: Runtime; info: SheetProps }) {
  const { lang, draft, group, sermon, catalog } = info;
  const es = lang === "es";
  const task = useTask(lang);
  const [pdf, setPdf] = useState(false);
  const codes = useRef<HTMLDivElement>(null);
  const links = draft.weeks.flatMap((w) => destinations(w, catalog, lang, sermon));
  return (
    <div className="lf-stack">
      <div className="lf-bar">
        {draft.weeks.length > 1 && (
          <button
            type="button"
            className="lf-btn"
            disabled={task.busy}
            onClick={() =>
              task.run(() =>
                rt.save(
                  new Blob([asText(draft, group, catalog, lang, sermon)], {
                    type: "text/plain;charset=utf-8",
                  }),
                  "Tchurch-" + draft.firstDay + ".txt",
                ),
              )
            }
          >
            <Icon name="save" />
            {es ? "Descargar texto" : "Download text"}
          </button>
        )}
        <button
          type="button"
          className="lf-btn"
          onClick={() => {
            task.clear();
            setPdf(true);
          }}
        >
          <Icon name="print" />
          {es ? "Guías para imprimir" : "Print guides"}
        </button>
      </div>
      {!pdf && task.status}
      {pdf && (
        <Modal
          title={es ? "Guías para imprimir" : "Print guides"}
          lang={lang}
          close={() => {
            if (!task.busy) setPdf(false);
          }}
        >
          <p>
            <strong>{draft.title}</strong> · {group}
          </p>
          <p className="lf-muted">
            {es
              ? "El PDF incluye una guía por semana y un código por enlace."
              : "One handout per week with a code for each link."}
          </p>
          <div className="lf-stack">
            {draft.weeks.map((w, i) => (
              <div className="lf-summary lf-row" key={i}>
                <strong>
                  {i + 1}. {w.name}
                </strong>
                <span>{dateLabel(stepDays(draft.firstDay, 7 * i), lang)}</span>
              </div>
            ))}
          </div>
          <div ref={codes} hidden>
            {links.map((link, i) => (
              <rt.Code key={i + link.url} url={link.url} />
            ))}
          </div>
          {task.status}
          <button
            type="button"
            data-life="pdf"
            className="lf-btn lf-solid"
            disabled={task.busy}
            onClick={() =>
              task.run(async () => {
                const { handout } = await import("./handout");
                const data = Array.from(codes.current?.querySelectorAll("canvas") ?? []).map((el) =>
                  el.toDataURL("image/png"),
                );
                const result = handout(info, data);
                await rt.save(result, "Tchurch-" + draft.firstDay + ".pdf");
                if (!rt.native)
                  return es
                    ? "PDF preparado. Ábrelo para imprimir las guías."
                    : "PDF ready. Open your download to print.";
              })
            }
          >
            <Icon name="save" />
            {es ? "Guardar PDF" : "Save PDF"}
          </button>
        </Modal>
      )}
    </div>
  );
}
