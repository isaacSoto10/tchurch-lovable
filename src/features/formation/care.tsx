"use client";

import { useEffect, useState } from "react";
import {
  appOrigin,
  dayString,
  dateLabel,
  stepDays,
  normalized,
  type Visit,
  type VisitInbox,
  type Report,
} from "./model";
import { Icon, Modal, QrView, type Runtime } from "./common";
import { copyText, useRemote, useTask } from "./requests";

export function Visitors({ rt }: { rt: Runtime }) {
  const { value, gate, reload } = useRemote<VisitInbox>(rt, "/formation/visits");
  return (
    <div className="tc-life" data-private-controls="" lang={rt.lang}>
      {value ? <Care rt={rt} data={value} key={value.churchId} reload={reload} /> : gate}
    </div>
  );
}

function Care({ rt, data, reload }: { rt: Runtime; data: VisitInbox; reload: () => Promise<void> }) {
  const { churchName, visits, owners, userId, enabled, slug } = data;
  const es = rt.lang === "es";
  const [filter, setFilter] = useState("open");
  const [find, setFind] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [mode, setMode] = useState<"add" | "qr" | "close" | "enable" | "note" | null>(null);
  const [target, setTarget] = useState<Visit | null>(null);
  const task = useTask(rt.lang);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  const link = appOrigin + "/iglesia/" + encodeURIComponent(slug) + "/visita?lang=" + rt.lang + "#visita";
  const remaining = (v: Visit) => new Date(v.dueAt).getTime() - now;
  const pending = visits.filter((v) => !v.contactedAt);
  const counts = [
    ["open", es ? "Pendientes" : "Pending", pending.length],
    ["late", es ? "Más de 48 h" : "Over 48 hrs", pending.filter((v) => remaining(v) < 0).length],
    ["mine", es ? "A mi cargo" : "Assigned to me", pending.filter((v) => v.ownerId === userId).length],
    ["done", es ? "Contactadas" : "Contacted", visits.length - pending.length],
  ] as const;
  const list = visits.filter(
    (v) =>
      (filter === "done"
        ? v.contactedAt
        : !v.contactedAt &&
          (filter === "open" ||
            (filter === "late" && remaining(v) < 0) ||
            (filter === "mine" && v.ownerId === userId))) &&
      normalized([v.name, v.email, v.phone].join(" ")).includes(normalized(find)),
  );
  const submit = (body: Record<string, unknown>, msg: string) =>
    task.run(async () => {
      await rt.request("/formation/visits", body);
      setMode(null);
      setTarget(null);
      setNow(Date.now());
      if (body.action === "add") {
        setFilter("open");
        setFind("");
      }
      await reload();
      return msg;
    });
  const open = (type: typeof mode) => {
    task.clear();
    setMode(type);
  };
  const date = (s: string) =>
    new Date(s).toLocaleString(es ? "es-US" : "en-US", {
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
    });
  return (
    <section className="lf-main lf-stack">
      <header className="lf-row lf-title">
        <div>
          <h1>{es ? "Seguimiento de visitas" : "Visitor follow-up"}</h1>
          <p className="lf-muted">
            {churchName} · {es ? "Solo administradores" : "Administrators only"}
          </p>
        </div>
        {enabled && (
          <button
            type="button"
            data-life="visita-nueva"
            className="lf-btn lf-solid"
            onClick={() => open("add")}
          >
            <Icon name="plus" />
            {es ? "Registrar visita" : "Add visitor"}
          </button>
        )}
      </header>
      <div className="lf-panel lf-row">
        <div>
          <h2>{es ? "Primer contacto en 48 horas" : "First contact within 48 hours"}</h2>
          <p className="lf-muted">
            {enabled
              ? es
                ? "Comparte el formulario de tu iglesia. Solo las personas que acepten el contacto llegarán aquí."
                : "Share the church form. Only visitors requesting contact will appear here."
              : es
                ? "Al activarlo, el formulario de visitas ofrecerá la opción de pedir contacto al equipo."
                : "Enable follow-up to let visitors request contact from your team."}
          </p>
        </div>
        <div className="lf-bar">
          {enabled && slug && (
            <>
              <button className="lf-btn" type="button" onClick={() => open("qr")}>
                <Icon name="qr" />
                {es ? "Mostrar QR" : "Show QR"}
              </button>
              <button
                className="lf-btn"
                type="button"
                onClick={() =>
                  task.run(async () => {
                    await copyText(link);
                    return es ? "Enlace copiado." : "Link copied.";
                  })
                }
              >
                <Icon name="copy" />
                {es ? "Copiar enlace" : "Copy link"}
              </button>
            </>
          )}
          <button
            className={enabled ? "lf-link" : "lf-btn lf-solid"}
            type="button"
            onClick={() => open("enable")}
          >
            {enabled
              ? es
                ? "Pausar solicitudes"
                : "Pause requests"
              : es
                ? "Activar seguimiento"
                : "Enable follow-up"}
          </button>
        </div>
      </div>
      <div className="lf-counts">
        {counts.map(([key, title, count]) => (
          <button type="button" key={key} aria-pressed={key === filter} onClick={() => setFilter(key)}>
            <b>{count}</b>
            {title}
          </button>
        ))}
      </div>
      <div className="lf-row">
        <label className="lf-filter">
          {es ? "Buscar visita" : "Find a visitor"}
          <input
            type="search"
            value={find}
            onChange={(e) => setFind(e.target.value)}
            placeholder={es ? "Nombre, teléfono o correo" : "Name, phone or email"}
          />
        </label>
        <button type="button" onClick={reload} className="lf-link">
          {es ? "Actualizar" : "Refresh"}
        </button>
      </div>
      {!mode && task.status}
      {list.length === 0 && (
        <div className="lf-panel lf-muted">
          {es ? "No hay visitas con este filtro." : "No matching visits."}
        </div>
      )}
      {list.map((v) => {
        const late = remaining(v) < 0;
        const owner = owners.find((a) => a.id === v.ownerId);
        return (
          <article key={v.id} className="lf-panel lf-visit">
            <div className="lf-stack">
              <h2>{v.name}</h2>
              <p className="lf-muted">
                {es ? "Consentimiento" : "Consent"} · {date(v.consentAt)}
              </p>
              <p className={v.contactedAt ? "lf-success" : late ? "lf-error" : "lf-clock"}>
                <Icon name={v.contactedAt ? "check" : "time"} />
                {v.contactedAt
                  ? (es ? "Contacto registrado · " : "Contacted · ") + date(v.contactedAt)
                  : (late
                      ? es
                        ? "Plazo vencido · "
                        : "Overdue · "
                      : es
                        ? "Contactar antes del "
                        : "Contact by ") + date(v.dueAt)}
              </p>
              <div className="lf-contact">
                {v.email && /^[^\s@?]+@[^\s@?]+\.[^\s@?]+$/.test(v.email) && (
                  <a href={"mailto:" + encodeURIComponent(v.email).replace("%40", "@")}>{v.email}</a>
                )}
                {v.phone && /^\+?[() 0-9.-]+$/.test(v.phone) && (
                  <a href={"tel:" + v.phone.replace(/[^+0-9]/g, "")}>{v.phone}</a>
                )}
              </div>
            </div>
            <div className="lf-stack">
              {v.contactedAt ? (
                <p className="lf-muted">{owner?.name}</p>
              ) : (
                <>
                  <label>
                    {es ? "Responsable" : "Assigned to"}
                    <select
                      disabled={task.busy}
                      value={v.ownerId || ""}
                      onChange={(e) =>
                        submit(
                          {
                            action: "assign",
                            id: v.id,
                            revision: v.revision,
                            ownerId: e.target.value || null,
                          },
                          es ? "Responsable actualizado." : "Assignment saved.",
                        )
                      }
                    >
                      <option value="">{es ? "Sin asignar" : "Unassigned"}</option>
                      {owners.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    data-life="contactar"
                    className="lf-btn lf-solid"
                    disabled={task.busy}
                    onClick={() =>
                      submit(
                        { action: "contact", id: v.id, revision: v.revision },
                        es ? "Contacto registrado." : "Contact recorded.",
                      )
                    }
                  >
                    <Icon name="check" />
                    {es ? "Ya contacté a esta persona" : "I contacted this visitor"}
                  </button>
                </>
              )}
              {v.ownerId === userId && (
                <button
                  data-life="nota"
                  type="button"
                  className="lf-btn"
                  disabled={task.busy}
                  onClick={() => {
                    setTarget(v);
                    open("note");
                  }}
                >
                  {v.nextStep
                    ? es
                      ? "Ver siguiente paso"
                      : "View next step"
                    : es
                      ? "Anotar siguiente paso"
                      : "Add next step"}
                </button>
              )}
              <button
                className="lf-link"
                type="button"
                disabled={task.busy}
                onClick={() => {
                  setTarget(v);
                  open("close");
                }}
              >
                {es ? "Cerrar seguimiento" : "Close follow-up"}
              </button>
            </div>
          </article>
        );
      })}
      {mode === "qr" && (
        <QrView rt={rt} close={() => open(null)} links={[{ title: churchName, kind: "read", url: link }]} />
      )}
      {mode && mode !== "qr" && (
        <Modal
          lang={rt.lang}
          close={() => {
            if (!task.busy) open(null);
          }}
          title={
            mode === "note"
              ? es
                ? "Siguiente paso"
                : "Next step"
              : mode === "add"
                ? es
                  ? "Registrar visita"
                  : "Add visitor"
                : mode === "enable"
                  ? es
                    ? "Solicitudes de contacto"
                    : "Contact requests"
                  : es
                    ? "Cerrar seguimiento"
                    : "Close follow-up"
          }
        >
          {mode === "enable" && (
            <>
              <p>
                {enabled
                  ? es
                    ? "El formulario dejará de recibir solicitudes de seguimiento. Las visitas actuales seguirán aquí."
                    : "The form will stop accepting follow-up requests. Existing requests will stay here."
                  : es
                    ? "El formulario pedirá permiso antes de añadir a una persona. Las visitas anteriores quedan fuera del seguimiento."
                    : "The form asks permission first. Existing visits are not enrolled."}
              </p>
              <button
                type="button"
                disabled={task.busy}
                className="lf-btn lf-solid"
                onClick={() =>
                  submit(
                    { action: "enable", enabled: !enabled },
                    es ? "Preferencia guardada." : "Preference saved.",
                  )
                }
              >
                {enabled ? (es ? "Pausar" : "Pause") : es ? "Activar" : "Enable"}
              </button>
            </>
          )}
          {mode === "note" && target && target.ownerId === userId && (
            <form
              className="lf-stack"
              onSubmit={(event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                void submit(
                  {
                    action: "note",
                    id: target.id,
                    revision: target.revision,
                    nextStep: form.get("nextStep"),
                  },
                  es ? "Siguiente paso guardado." : "Next step saved.",
                );
              }}
            >
              <label>
                {target.name}
                <textarea
                  rows={4}
                  maxLength={500}
                  name="nextStep"
                  defaultValue={target.nextStep ?? ""}
                  placeholder={
                    es
                      ? "Ej. Llamar el martes para confirmar la próxima visita."
                      : "E.g. Call on Tuesday to confirm their next visit."
                  }
                />
              </label>
              <p className="lf-muted">
                {es
                  ? "Solo la persona responsable puede ver esta nota. Si reasignas la visita, pasará a la nueva persona responsable. Se elimina al cerrar el seguimiento."
                  : "Only the assigned administrator can see this note. It transfers when reassigned and is deleted on closure."}
              </p>
              <button className="lf-btn lf-solid" data-life="guardar-nota" disabled={task.busy} type="submit">
                {es ? "Guardar siguiente paso" : "Save next step"}
              </button>
            </form>
          )}
          {mode === "close" && target && (
            <>
              <p>
                {target.name} ·{" "}
                {es
                  ? "Esta visita saldrá del seguimiento y se borrará la nota. La iglesia conservará el registro original."
                  : "This request and its note will leave the queue. The note will be deleted and the original visit record will remain."}
              </p>
              <button
                type="button"
                className="lf-btn lf-danger"
                disabled={task.busy}
                onClick={() =>
                  submit(
                    {
                      action: "close",
                      id: target.id,
                      revision: target.revision,
                    },
                    es ? "Seguimiento cerrado." : "Follow-up closed.",
                  )
                }
              >
                {es ? "Confirmar cierre" : "Confirm closure"}
              </button>
            </>
          )}
          {mode === "add" && (
            <form
              className="lf-stack"
              onSubmit={(event) => {
                event.preventDefault();
                const fd = new FormData(event.currentTarget);
                void submit(
                  {
                    action: "add",
                    name: fd.get("name"),
                    contact: fd.get("contact"),
                    consent: fd.get("consent") === "on",
                  },
                  es ? "Visita a tu cargo." : "Visitor assigned to you.",
                );
              }}
            >
              <label>
                {es ? "Nombre" : "Name"}
                <input name="name" required maxLength={160} autoComplete="off" />
              </label>
              <label>
                {es ? "Teléfono o correo" : "Phone or email"}
                <input name="contact" required minLength={5} maxLength={180} autoComplete="off" />
              </label>
              <label className="lf-check">
                <input type="checkbox" name="consent" required />
                {es
                  ? "La persona autorizó que nuestra iglesia la contacte sobre su visita."
                  : "The visitor authorized our church to contact them about this visit."}
              </label>
              <p className="lf-muted">
                {es
                  ? "El plazo de 48 horas empieza al guardar. Tú quedas como responsable."
                  : "Your 48-hour follow-up starts when you save."}
              </p>
              <button className="lf-btn lf-solid" type="submit" disabled={task.busy}>
                {es ? "Guardar visita" : "Save visitor"}
              </button>
            </form>
          )}
          {task.status}
        </Modal>
      )}
    </section>
  );
}

export function Weekly({ rt }: { rt: Runtime }) {
  const [offset, setOffset] = useState(0);
  const [today] = useState(() => new Date());
  const es = rt.lang === "es";
  const from = stepDays(dayString(today), -((today.getDay() + 6) % 7) + offset * 7);
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const {
    value: r,
    gate,
    reload,
  } = useRemote<Report>(rt, "/formation/weekly?" + new URLSearchParams({ from, zone }));
  const weeks = dateLabel(from, rt.lang) + " – " + dateLabel(stepDays(from, 6), rt.lang);
  const task = useTask(rt.lang);
  const panels = r
    ? [
        {
          title: es ? "Servicios y equipo" : "Services and team",
          href: "/services",
          rows: [
            [es ? "Servicios" : "Services", r.services],
            [es ? "Turnos aceptados" : "Accepted shifts", r.accepted],
            [es ? "Sin respuesta" : "Awaiting reply", r.pending],
            [es ? "Declinados" : "Declined", r.declined],
          ],
          note: es
            ? "Una persona cuenta una vez por servicio. Si le falta una respuesta, aparece como pendiente."
            : "One count per person per service. An unanswered role counts as pending.",
        },
        {
          title: es ? "Visitas" : "Visits",
          href: "/visitors",
          rows: [
            [es ? "Solicitudes" : "Requests", r.requests],
            [es ? "Contacto en 48 h" : "Contact within 48 hours", r.onTime],
            [es ? "Sin contactar" : "Awaiting contact", r.unanswered],
            [es ? "Fuera de plazo" : "Past due", r.overdue],
          ],
          note: es
            ? "Solicitudes recibidas esa semana. El plazo empieza al dar permiso."
            : "Requests from this week. The clock starts at consent.",
        },
        {
          title: es ? "Estudios" : "Studies",
          href: "/training?tab=studies",
          rows: [
            [es ? "Reuniones programadas" : "Scheduled meetings", r.planned],
            [es ? "Realizadas" : "Held", r.meetings],
            [es ? "Ministerios reunidos" : "Ministries that met", r.groups],
          ],
          note: es
            ? "Solo cuentan como realizadas las reuniones confirmadas por un líder."
            : "Meetings count as held only after leader confirmation.",
        },
      ]
    : [];
  return (
    <div className="tc-life" data-private-controls="" lang={rt.lang}>
      <section className="lf-main lf-stack">
        <header className="lf-title lf-row">
          <div>
            <h1>{es ? "Informe pastoral" : "Pastoral report"}</h1>
            <p className="lf-muted">
              {r?.churchName} · {es ? "Resumen semanal" : "Weekly summary"} · {zone}
            </p>
          </div>
          <button
            className="lf-btn"
            type="button"
            disabled={!r || task.busy}
            onClick={() =>
              task.run(async () => {
                await copyText(
                  [
                    r?.churchName,
                    weeks,
                    ...panels.map((p) => [p.title, ...p.rows.map((row) => row.join(" · "))].join("\n")),
                  ].join("\n\n"),
                );
                return es ? "Resumen copiado sin datos personales." : "Summary copied without personal data.";
              })
            }
          >
            <Icon name="copy" />
            {es ? "Copiar resumen" : "Copy summary"}
          </button>
        </header>
        <div className="lf-row lf-panel">
          <button
            type="button"
            className="lf-btn"
            data-life="semana-anterior"
            onClick={() => {
              task.clear();
              setOffset(offset - 1);
            }}
          >
            <Icon name="back" />
            {es ? "Anterior" : "Previous"}
          </button>
          <strong aria-live="polite">{weeks}</strong>
          <div className="lf-bar">
            {offset !== 0 && (
              <button className="lf-link" type="button" onClick={() => setOffset(0)}>
                {es ? "Esta semana" : "This week"}
              </button>
            )}
            <button
              className="lf-btn"
              type="button"
              disabled={offset === 0}
              onClick={() => {
                task.clear();
                setOffset(offset + 1);
              }}
            >
              {es ? "Siguiente" : "Next"}
              <Icon name="right" />
            </button>
          </div>
        </div>
        {task.status}
        {r ? (
          <div className="lf-reports">
            {panels.map((p) => (
              <section key={p.href} className="lf-panel lf-stack">
                <h2>{p.title}</h2>
                <dl>
                  {p.rows.map(([label, value]) => (
                    <div className="lf-stat" key={label}>
                      <dt>{label}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                </dl>
                <p className="lf-muted">{p.note}</p>
                <button type="button" className="lf-link" onClick={() => rt.go(p.href)}>
                  {p.title} <Icon name="right" />
                </button>
              </section>
            ))}
          </div>
        ) : (
          gate
        )}
        {r && (
          <button className="lf-link" type="button" onClick={reload}>
            {es ? "Actualizar informe" : "Refresh report"}
          </button>
        )}
      </section>
    </div>
  );
}
