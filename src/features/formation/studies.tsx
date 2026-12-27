"use client";

import { useState } from "react";
import {
  dateLabel,
  fromSource,
  stepDays,
  validMaterial,
  type Draft,
  type Plan,
  type Sermon,
  type Shelf,
} from "./model";
import { Icon, Modal, type Runtime } from "./common";
import { useRemote, useTask } from "./requests";
import { EditWeek } from "./editor";
import { blankDraft, blankWeek, newId, template } from "./templates";
import { ExportBar, Guide } from "./guide";

type Editing = { draft: Draft; sermon: Sermon | null };
function extract(plan: Plan): Editing {
  const { id, title, revision, ministryId, firstDay, weeks, sermonId, sermon } = plan;
  return { draft: { id, title, revision, ministryId, firstDay, weeks, sermonId }, sermon };
}
function sourceDraft(data: Shelf, rt: Runtime) {
  if (!data.admin && !data.groups.length) return null;
  const es = rt.lang === "es";
  const q = new URLSearchParams(rt.query);
  const draft = blankDraft(data, rt.lang, q.get("ministry"));
  if (data.source) {
    const sermon = data.source;
    draft.title = sermon.title.slice(0, 160);
    draft.sermonId = sermon.id;
    draft.weeks = [
      {
        ...draft.weeks[0],
        name: draft.title.slice(0, 120),
        passage: sermon.scripture.slice(0, 160),
        question: es
          ? "¿Qué nos enseña este pasaje y cómo podemos ponerlo en práctica esta semana?"
          : "What does this passage teach, and how can we live it out this week?",
      },
    ];
    return { draft, sermon };
  }
  const resource = data.catalog && fromSource(draft.weeks[0], data.catalog, q);
  if (resource) {
    draft.title = resource.name;
    draft.weeks = [resource];
    return { draft, sermon: null };
  }
  return null;
}

export function Studies({ rt }: { rt: Runtime }) {
  const params = new URLSearchParams(rt.query);
  const sermon = params.get("sermon");
  const { value, gate, reload } = useRemote<Shelf>(
    rt,
    "/formation" + (sermon ? "?sermon=" + encodeURIComponent(sermon) : ""),
  );
  return (
    <div className="tc-life" data-private-controls="" lang={rt.lang}>
      {value ? (
        <Library rt={rt} data={value} reload={reload} key={value.churchId + rt.query + value.varones} />
      ) : (
        <>
          {gate}
          {sermon && (
            <button className="lf-link" type="button" onClick={() => rt.go("/training?tab=studies", true)}>
              {rt.lang === "es" ? "Ir a estudios" : "Go to studies"}
            </button>
          )}
        </>
      )}
    </div>
  );
}

function Library({ rt, data, reload }: { rt: Runtime; data: Shelf; reload: () => Promise<void> }) {
  const lang = rt.lang,
    es = lang === "es";
  const { catalog, churchName, admin, groups, plans } = data;
  const params = new URLSearchParams(rt.query);
  const qGroup = params.get("ministry");
  const groupAll = es ? "Toda la iglesia" : "Whole church";
  const allowed = admin || groups.length > 0;
  const task = useTask(lang);
  const [confirm, setConfirm] = useState<"retire" | "enable" | "review" | "leave" | "remove" | null>(null);
  const [notify, setNotify] = useState(false);
  const [edit, setEdit] = useState<Editing | null>(() => sourceDraft(data, rt));
  const [dirty, setDirty] = useState(false);
  const [selected, setSelected] = useState<string | null>(params.get("plan"));
  const [week, setWeek] = useState<number | null>(null);
  const [groupFilter, setGroupFilter] = useState(qGroup || "");
  const plan = plans.find((p) => p.id === selected);
  const draft = edit?.draft || plan;
  const index = Math.min(
    week ?? plan?.weeks.findIndex((_, i) => !plan.completed.includes(i)) ?? 0,
    (draft?.weeks.length ?? 1) - 1,
  );
  const i = Math.max(0, index);
  const sermon = edit?.sermon ?? plan?.sermon ?? null;
  const group = draft?.ministryId
    ? groups.find((g) => g.id === draft.ministryId)?.name || plan?.groupName || ""
    : groupAll;
  const info = draft ? { draft, group, catalog, lang, sermon } : null;
  const control = admin || groups.length > 0;
  const queryPlan = params.get("plan");
  const toTop = () =>
    requestAnimationFrame(() =>
      document.querySelector(".tc-life .lf-title")?.scrollIntoView({ block: "start" }),
    );
  const show = (next: Editing | null, id: string | null = null) => {
    task.clear();
    setEdit(next);
    setSelected(id);
    setWeek(null);
    setDirty(false);
    setConfirm(null);
    setNotify(false);
    toTop();
  };
  const home = () => {
    show(null);
    if (queryPlan || params.has("sermon") || params.has("vp")) rt.go("/training?tab=studies", true);
  };
  function update(patch: Partial<Draft>) {
    if (!edit) return;
    setDirty(true);
    setEdit({ ...edit, draft: { ...edit.draft, ...patch } });
    task.clear();
  }
  function create(example: boolean) {
    const blank = blankDraft(data, lang, groupFilter);
    if (example && catalog) {
      blank.title = es ? "Cristo y su iglesia" : "Christ and his church";
      blank.weeks = template(lang, catalog);
    }
    show({ draft: blank, sermon: null });
  }
  function validate(publish: boolean) {
    if (!edit) return false;
    const d = edit.draft;
    if (!d.title.trim() || !/^20\d{2}-\d\d-\d\d$/.test(d.firstDay)) {
      task.setError(
        es
          ? "Completa el título y la fecha de la primera reunión."
          : "Enter the title and first meeting date.",
      );
      return false;
    }
    const idx = d.weeks.findIndex(
      (w) =>
        !w.name.trim() ||
        !validMaterial(w, catalog) ||
        (publish && (!w.question.trim() || (!w.resource && !w.passage.trim()))),
    );
    if (idx >= 0) {
      setWeek(idx);
      task.setError(
        (es
          ? "Revisa el tema, el pasaje y la pregunta de la semana "
          : "Check the topic, passage and question for week ") +
          (idx + 1) +
          ".",
      );
      return false;
    }
    return true;
  }
  const save = (publish: boolean) => {
    if (!edit || !validate(publish)) return;
    void task.run(async () => {
      const receipt = await rt.request<{ id: string; revision: number; notified: number }>("/formation", {
        action: "save",
        ...edit.draft,
        lang,
        publish,
        notify: publish && notify,
      });
      setDirty(false);
      setConfirm(null);
      setNotify(false);
      if (publish) {
        setEdit(null);
        setSelected(receipt.id);
        setWeek(0);
        toTop();
      } else setEdit({ ...edit, draft: { ...edit.draft, revision: receipt.revision } });
      await reload();
      if (!publish)
        return es
          ? "Borrador guardado. Puedes continuar en otro dispositivo."
          : "Draft saved. Continue on any device.";
      return (
        (es ? "Estudio publicado. Avisos en Tchurch enviados: " : "Study published. In-app notices sent: ") +
        receipt.notified
      );
    });
  };
  const mark = (action: "meeting" | "reading", checked: boolean) => {
    if (!plan) return;
    // Keep the current guide visible when marking it. Resume on the next unread week on re-entry.
    setWeek(i);
    void task.run(async () => {
      await rt.request("/formation", { action, id: plan.id, week: i, checked });
      await reload();
    });
  };
  const ready = plan?.completed.includes(i);
  const met = plan?.met.includes(i);
  const allGroups = [
    ...new Map(
      [
        ...groups,
        ...plans
          .filter((p) => p.groupName && p.ministryId)
          .map((p) => ({ id: p.ministryId!, name: p.groupName! })),
      ].map((g) => [g.id, g]),
    ).values(),
  ];
  const visible = plans.filter(
    (p) => !groupFilter || p.ministryId === groupFilter || (!p.ministryId && p.published),
  );
  return (
    <div className="lf-stack lf-main">
      {draft && info ? (
        <>
          <div className="lf-row lf-title">
            <button type="button" className="lf-link" onClick={() => (dirty ? setConfirm("leave") : home())}>
              <Icon name="back" />
              {es ? "Mis estudios" : "My studies"}
            </button>
            <ExportBar rt={rt} info={info} />
          </div>
          <header>
            <h1>{edit ? (es ? "Prepara un estudio" : "Prepare a study") : draft.title}</h1>
            <p className="lf-muted">
              {edit
                ? es
                  ? "Elige el grupo y prepara una guía para cada reunión."
                  : "Choose the group and prepare each meeting."
                : group +
                  " · " +
                  plan?.completed.length +
                  " / " +
                  draft.weeks.length +
                  (es ? " leídas" : " read")}
            </p>
          </header>
          {data.backup && (
            <p className="lf-muted">
              {es
                ? "Usando el último catálogo verificado de VARONES."
                : "Using the last verified VARONES catalog."}
            </p>
          )}
          <div className="lf-weeks" aria-label={es ? "Semanas" : "Weeks"}>
            {draft.weeks.map((w, j) => (
              <button
                type="button"
                key={j}
                data-week={j + 1}
                aria-pressed={i === j}
                onClick={() => {
                  setWeek(j);
                  task.clear();
                }}
              >
                <span>{!edit && plan?.completed.includes(j) ? <Icon name="check" /> : j + 1}</span>
                <span>
                  <small>
                    {dateLabel(stepDays(draft.firstDay, j * 7), lang) || (es ? "Semana " : "Week ") + (j + 1)}
                  </small>
                  <b>{w.name || (es ? "Sin título" : "Untitled")}</b>
                </span>
              </button>
            ))}
            {edit && !draft.sermonId && draft.weeks.length < 4 && (
              <button
                type="button"
                onClick={() => {
                  setWeek(draft.weeks.length);
                  update({ weeks: [...draft.weeks, blankWeek(lang, draft.weeks.length + 1)] });
                }}
              >
                <Icon name="plus" />
                {es ? "Añadir semana" : "Add week"}
              </button>
            )}
          </div>
          <div className={"lf-grid" + (edit ? "" : " lf-reader")}>
            {edit && (
              <section className="lf-panel lf-stack">
                <div className="lf-row">
                  <h2>{es ? "Guía del líder" : "Leader guide"}</h2>
                  {draft.weeks.length > 1 && (
                    <button type="button" className="lf-link" onClick={() => setConfirm("remove")}>
                      {es ? "Quitar semana" : "Remove week"}
                    </button>
                  )}
                </div>
                <label>
                  {es ? "Título del estudio" : "Study title"}
                  <input
                    maxLength={160}
                    required
                    value={draft.title}
                    onChange={(e) => update({ title: e.target.value })}
                    placeholder={es ? "Ej. Cristo y su iglesia" : "E.g. Christ and his church"}
                  />
                </label>
                <div className="lf-pair">
                  <label>
                    {es ? "Grupo" : "Group"}
                    <select
                      value={draft.ministryId || ""}
                      onChange={(e) => update({ ministryId: e.target.value || null })}
                    >
                      {admin && <option value="">{groupAll}</option>}
                      {groups.map((g) => (
                        <option value={g.id} key={g.id}>
                          {g.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {es ? "Primera reunión" : "First meeting"}
                    <input
                      type="date"
                      min="2000-01-01"
                      max="2099-12-31"
                      required
                      value={draft.firstDay}
                      onChange={(e) => update({ firstDay: e.target.value })}
                    />
                  </label>
                </div>
                {sermon && (
                  <div className="lf-summary">
                    <small>{es ? "Sermón de la iglesia" : "Church sermon"}</small>
                    <strong>{sermon.title}</strong>
                  </div>
                )}
                <EditWeek
                  week={draft.weeks[i]}
                  lang={lang}
                  catalog={catalog}
                  onChange={(w) => update({ weeks: draft.weeks.map((a, j) => (i === j ? w : a)) })}
                />
                {!confirm && task.status}
                <div className="lf-bar lf-even">
                  <button
                    type="button"
                    className="lf-btn"
                    data-life="guardar"
                    disabled={task.busy}
                    onClick={() => save(false)}
                  >
                    {es ? "Guardar borrador" : "Save draft"}
                  </button>
                  <button
                    type="button"
                    className="lf-btn lf-solid"
                    data-life="revisar"
                    disabled={task.busy}
                    onClick={() => {
                      if (validate(true)) {
                        task.clear();
                        setNotify(false);
                        setConfirm("review");
                      }
                    }}
                  >
                    {es ? "Revisar y publicar" : "Review and publish"}
                    <Icon name="right" />
                  </button>
                </div>
                {draft.revision > 0 && (
                  <button
                    className="lf-link lf-danger"
                    type="button"
                    disabled={task.busy}
                    onClick={() => setConfirm("retire")}
                  >
                    {es ? "Retirar borrador" : "Retire draft"}
                  </button>
                )}
              </section>
            )}
            <Guide rt={rt} key={i} info={info} index={i} preview={Boolean(edit)} />
            {!edit && plan && (
              <div className="lf-panel lf-stack">
                <h2>{es ? "Mi progreso" : "My progress"}</h2>
                <p className="lf-muted">
                  {es ? "Tu marca de lectura es privada." : "Your reading progress is private."}
                </p>
                <button
                  type="button"
                  data-life="lectura"
                  className="lf-btn lf-solid"
                  disabled={task.busy}
                  aria-pressed={ready}
                  onClick={() => mark("reading", !ready)}
                >
                  {ready
                    ? es
                      ? "Marcar sin leer"
                      : "Mark unread"
                    : es
                      ? "Marcar como leída"
                      : "Mark as read"}
                </button>
                {i < draft.weeks.length - 1 && (
                  <button
                    type="button"
                    className="lf-btn"
                    onClick={() => {
                      setWeek(i + 1);
                      toTop();
                    }}
                  >
                    {es ? "Siguiente semana" : "Next week"}
                    <Icon name="right" />
                  </button>
                )}
                {plan.canEdit && (
                  <div className="lf-block lf-stack">
                    <h3>{es ? "Para el líder" : "For leaders"}</h3>
                    <button
                      type="button"
                      data-life="reunion"
                      className="lf-btn"
                      disabled={task.busy}
                      aria-pressed={met}
                      onClick={() => mark("meeting", !met)}
                    >
                      {met
                        ? es
                          ? "Deshacer confirmación"
                          : "Undo confirmation"
                        : es
                          ? "Confirmar reunión realizada"
                          : "Confirm meeting took place"}
                    </button>
                    <p className="lf-muted">
                      {met
                        ? es
                          ? "Reunión incluida en el informe."
                          : "Meeting included in the report."
                        : es
                          ? "Confirma solo después de reunirse."
                          : "Only confirm after meeting."}
                    </p>
                    <button
                      type="button"
                      className="lf-btn"
                      onClick={() =>
                        show({ draft: { ...extract(plan).draft, id: newId(), revision: 0 }, sermon })
                      }
                    >
                      <Icon name="copy" />
                      {es ? "Duplicar como borrador" : "Copy to draft"}
                    </button>
                    <button type="button" className="lf-link lf-danger" onClick={() => setConfirm("retire")}>
                      {es ? "Retirar estudio" : "Retire study"}
                    </button>
                  </div>
                )}
                {!confirm && task.status}
              </div>
            )}
          </div>
        </>
      ) : (
        <>
          <header className="lf-row lf-title">
            <div>
              <h1>{es ? "Estudios semanales" : "Weekly studies"}</h1>
              <p className="lf-muted">
                {churchName} · {es ? "Capacitación" : "Training"}
              </p>
            </div>
            {allowed && (
              <button
                type="button"
                data-life="nuevo-estudio"
                className="lf-btn lf-solid"
                onClick={() => create(false)}
              >
                <Icon name="plus" />
                {es ? "Nuevo estudio" : "New study"}
              </button>
            )}
          </header>
          {(params.get("vp") || params.get("sermon")) && !control && (
            <p role="status" className="lf-summary">
              {es
                ? "Pide al líder del ministerio que prepare este material."
                : "Ask a ministry leader to prepare this resource."}
            </p>
          )}
          {params.get("vp") && control && !catalog && (
            <p role="status" className="lf-summary">
              {es
                ? "Un administrador debe activar VARONES para usar este enlace."
                : "An admin must enable VARONES to use this link."}
            </p>
          )}
          {selected && !plan && (
            <p className="lf-muted">
              {es
                ? "Este estudio no está disponible para tu grupo."
                : "This study is not available for your group."}
            </p>
          )}
          {(catalog || admin) && (
            <div className="lf-catalog-band">
              <div>
                <strong className="lf-wordmark">VARONES</strong>
                <p>
                  {catalog
                    ? es
                      ? "Lee, escucha y compara pasajes dentro de Tchurch."
                      : "Read, listen and compare Bible passages in Tchurch."
                    : es
                      ? "Activa la biblioteca para que los líderes puedan elegir recursos de varonespodcast.com."
                      : "Let leaders choose resources from varonespodcast.com."}
                </p>
              </div>
              <div className="lf-bar">
                {catalog && (
                  <button
                    type="button"
                    data-life="biblioteca"
                    className="lf-btn lf-solid"
                    onClick={() => rt.go("/biblioteca")}
                  >
                    {es ? "Biblioteca VARONES" : "VARONES Library"}
                  </button>
                )}
                {catalog && control && (
                  <button type="button" data-life="ejemplo" className="lf-btn" onClick={() => create(true)}>
                    {es ? "Usar las 4 semanas" : "Use 4-week example"}
                  </button>
                )}
                {admin && (
                  <button
                    type="button"
                    className="lf-link"
                    data-life="activar"
                    disabled={task.busy}
                    onClick={() => setConfirm("enable")}
                  >
                    {catalog ? (es ? "Desactivar" : "Disable") : es ? "Activar VARONES" : "Enable VARONES"}
                  </button>
                )}
              </div>
            </div>
          )}
          {allGroups.length > 0 && (
            <label className="lf-filter">
              {es ? "Ver por ministerio" : "Filter by ministry"}
              <select value={groupFilter} onChange={(e) => setGroupFilter(e.target.value)}>
                <option value="">{es ? "Todos" : "All"}</option>
                {allGroups.map((g) => (
                  <option value={g.id} key={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {!confirm && task.status}
          {visible.length ? (
            <div className="lf-items">
              {visible.map((p) => (
                <button
                  type="button"
                  key={p.id}
                  className="lf-pick"
                  onClick={() => {
                    if (p.published) show(null, p.id);
                    else show(extract(p));
                  }}
                >
                  <Icon name="book" />
                  <span>
                    <b>{p.title}</b>
                    <small>
                      {[
                        p.groupName || groupAll,
                        dateLabel(p.firstDay, lang),
                        p.published ? p.completed.length + " / " + p.weeks.length : es ? "Borrador" : "Draft",
                      ].join(" · ")}
                    </small>
                  </span>
                  <Icon name="right" />
                </button>
              ))}
            </div>
          ) : (
            <div className="lf-panel lf-stack">
              <h2>{es ? "Aún no hay guías" : "No guides yet"}</h2>
              <p className="lf-muted">
                {allowed
                  ? es
                    ? "Crea una guía desde un sermón o comienza con un estudio en blanco."
                    : "Start from a sermon or prepare a blank study."
                  : es
                    ? "Las guías compartidas con tu grupo aparecerán aquí."
                    : "Studies shared with your group will appear here."}
              </p>
              {allowed && (
                <button type="button" className="lf-link" onClick={() => rt.go("/media")}>
                  {es ? "Ir a sermones" : "Browse sermons"}
                  <Icon name="right" />
                </button>
              )}
            </div>
          )}
        </>
      )}
      {confirm && (
        <Modal
          lang={lang}
          title={
            confirm === "review"
              ? es
                ? "Antes de publicar"
                : "Before publishing"
              : confirm === "enable"
                ? "VARONES"
                : es
                  ? "Confirmar cambio"
                  : "Confirm change"
          }
          close={() => {
            if (!task.busy) setConfirm(null);
          }}
        >
          {confirm === "enable" && (
            <>
              <p>
                {data.varones
                  ? es
                    ? "Se ocultarán los estudios de VARONES en esta iglesia. Podrás recuperarlos reactivando la biblioteca."
                    : "VARONES studies will be hidden in this church. Re-enable the library to restore them."
                  : es
                    ? "Los miembros podrán explorar Biblioteca VARONES en Tchurch. Los líderes eligen qué compartir con su grupo. Las listas personales y el avance de lectura de la biblioteca se guardan en el dispositivo."
                    : "Members can explore the VARONES library in Tchurch. Leaders choose what to share. Personal lists and library reading progress are stored on the device."}
              </p>
              <button
                type="button"
                className="lf-btn lf-solid"
                disabled={task.busy}
                onClick={() =>
                  task.run(async () => {
                    await rt.request("/formation", { action: "varones", enabled: !data.varones });
                    if (data.varones) rt.onDisable?.();
                    setConfirm(null);
                    await reload();
                  })
                }
              >
                {data.varones
                  ? es
                    ? "Desactivar en esta iglesia"
                    : "Disable for this church"
                  : es
                    ? "Activar en esta iglesia"
                    : "Enable for this church"}
              </button>
            </>
          )}
          {confirm === "review" && draft && (
            <>
              <p>
                <strong>{draft.title}</strong>
              </p>
              <div className="lf-summary">
                <small>{churchName}</small>
                <strong>{group}</strong>
              </div>
              {draft.weeks.map((w, j) => (
                <div key={j} className="lf-stack lf-block">
                  <b>
                    {dateLabel(stepDays(draft.firstDay, 7 * j), lang)} · {w.name}
                  </b>
                  <p className="lf-muted">{w.question}</p>
                  <button
                    className="lf-link"
                    type="button"
                    onClick={() => {
                      setWeek(j);
                      setConfirm(null);
                      toTop();
                    }}
                  >
                    {es ? "Revisar semana" : "Review week"} {j + 1}
                  </button>
                </div>
              ))}
              <label className="lf-check">
                <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
                {es
                  ? "Enviar también un aviso en Tchurch a los miembros de este grupo."
                  : "Also notify the members of this group inside Tchurch."}
              </label>
              <p className="lf-muted">
                {es
                  ? "El estudio estará visible en Capacitación. Puedes retirarlo después."
                  : "The study will appear in Training. You can retire it later."}
              </p>
              <button
                type="button"
                data-life="publicar"
                className="lf-btn lf-solid"
                disabled={task.busy}
                onClick={() => save(true)}
              >
                {notify
                  ? es
                    ? "Publicar y avisar"
                    : "Publish and notify"
                  : es
                    ? "Publicar sin avisar"
                    : "Publish without notifying"}
              </button>
            </>
          )}
          {confirm === "retire" && draft && (
            <>
              <p>
                {es
                  ? "Esta guía dejará de aparecer en Capacitación para todo el grupo."
                  : "This guide will disappear from Training for the entire group."}
              </p>
              <button
                className="lf-btn lf-danger"
                type="button"
                disabled={task.busy}
                onClick={() =>
                  task.run(async () => {
                    await rt.request("/formation", {
                      action: "retire",
                      id: draft.id,
                      revision: draft.revision,
                    });
                    home();
                    await reload();
                  })
                }
              >
                {es ? "Retirar guía" : "Retire guide"}
              </button>
            </>
          )}
          {confirm === "remove" && draft && (
            <>
              <p>
                {draft.weeks[i].name} ·{" "}
                {es
                  ? "Las fechas siguientes se adelantarán una semana."
                  : "Later meetings will move up one week."}
              </p>
              <button
                type="button"
                className="lf-btn lf-danger"
                onClick={() => {
                  update({ weeks: draft.weeks.filter((_, j) => j !== i) });
                  setWeek(Math.max(0, i - 1));
                  setConfirm(null);
                }}
              >
                {es ? "Quitar esta semana" : "Remove this week"}
              </button>
            </>
          )}
          {confirm === "leave" && (
            <>
              <p>{es ? "Hay cambios sin guardar." : "There are unsaved changes."}</p>
              <button type="button" className="lf-btn" onClick={() => setConfirm(null)}>
                {es ? "Seguir editando" : "Continue editing"}
              </button>
              <button type="button" className="lf-link lf-danger" onClick={home}>
                {es ? "Salir sin guardar" : "Leave without saving"}
              </button>
            </>
          )}
          {task.status}
        </Modal>
      )}
    </div>
  );
}
