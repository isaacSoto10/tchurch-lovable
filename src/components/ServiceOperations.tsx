import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Bell, ChevronDown, ChevronRight, CircleAlert, ClipboardCheck, RefreshCw, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useApi } from "@/hooks/useApi";
import { useAppAuth } from "@/hooks/useAppAuth";
import { useServiceOperations } from "@/hooks/useServiceOperations";
import type { Preparation, ReviewRequest, ReviewResult } from "@/lib/service-operations-contract";
import { preparationChanges, todayActions, volunteerLoad } from "@/lib/serviceOperations";
import { useChurch } from "@/providers/ChurchProvider";

type Tab = "team" | "flow";
const chip = "inline-flex min-h-[44px] items-center justify-center rounded-lg px-3 text-sm font-semibold text-primary hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring";

function useRefreshOnEdit(revision: unknown, refresh: () => void) {
  const previous = useRef(revision);
  useEffect(() => {
    if (revision !== previous.current) {
      previous.current = revision;
      refresh();
    }
  }, [revision, refresh]);
}

function Retry({ onRetry, message }: { onRetry: () => void; message: string }) {
  return <div role="alert" className="flex flex-wrap items-center justify-between gap-2 text-sm text-red-800">
    <span>{message}</span>
    <Button type="button" variant="outline" className="min-h-[44px]" onClick={onRetry}>
      <RefreshCw className="h-4 w-4" aria-hidden /> Reintentar
    </Button>
  </div>;
}

export function TodayActions({ revision }: { revision?: unknown }) {
  const { selectedChurch } = useChurch();
  const { data, loading, failed, refresh } = useServiceOperations();
  useRefreshOnEdit(revision, refresh);
  if (!selectedChurch) return null;
  const admin = selectedChurch.role === "ADMIN" && data?.role === "ADMIN";
  return <section aria-label="Hoy" className="space-y-2">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-xl font-bold tracking-tight text-foreground">Hoy</h2>
      {data && <span className="text-sm font-medium text-muted-foreground">
        {admin ? "Administración" : data.canPlan ? "Planificación" : "Mis turnos"}
      </span>}
    </div>
    {loading && <p role="status" className="text-sm text-muted-foreground">Buscando tus pendientes…</p>}
    {failed && <Retry message="No pudimos actualizar tus pendientes." onRetry={refresh} />}
    {data && <div className="grid gap-2 md:grid-cols-2">
      {todayActions(data).map(action => (
        <Link key={action.to} to={action.to} state={{ fromToday: true }}
          className="flex min-h-16 items-center gap-3 rounded-xl border border-border bg-card p-3 hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring">
          {action.urgent ? <CircleAlert aria-hidden className="h-5 w-5 shrink-0 text-amber-700" /> :
            <ClipboardCheck aria-hidden className="h-5 w-5 shrink-0 text-primary" />}
          <span className="min-w-0 flex-1 break-words">
            <strong className="block text-sm text-foreground">{action.title}</strong>
            <span className="mt-0.5 block text-sm leading-5 text-muted-foreground">{action.detail}</span>
          </span>
          <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground" />
        </Link>
      ))}
    </div>}
    <div className="flex flex-wrap gap-x-1">
      {admin && <Link className={chip} to="/app/visitors">Seguimiento de visitas</Link>}
      {admin && <Link className={chip} to="/app/weekly">Resumen semanal</Link>}
      <Link className={chip} to="/app/training?tab=studies">Estudios en grupo</Link>
    </div>
  </section>;
}

export function VolunteerWorkload({ serviceId, userId }: { serviceId: string; userId: string }) {
  const { data, loading, failed, refresh } = useServiceOperations(serviceId, Boolean(userId && serviceId));
  if (!userId || !serviceId) return null;
  if (loading) return <p role="status" className="text-sm">Consultando turnos anteriores…</p>;
  if (failed) return <Retry onRetry={refresh} message="No pudimos comprobar los turnos anteriores." />;
  if (!data?.canPlan) return null;
  const load = volunteerLoad(data.workloads, userId);
  return <div role="status" className={load.warning
    ? "rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950"
    : "rounded-xl border border-border bg-secondary p-3 text-sm text-foreground"}>
    <p className="flex items-center gap-2 font-semibold"><Users aria-hidden className="h-4 w-4" /> Cuatro semanas anteriores</p>
    <p className="mt-1">{load.count} · {load.streak}</p>
    {load.warning && <p className="mt-1 font-medium">Lleva cuatro domingos seguidos. Considera ofrecerle descanso.</p>}
  </div>;
}

interface PanelProps {
  serviceId: string;
  revision?: unknown;
  expanded?: boolean;
  onTab: (tab: Tab) => void;
}

export function PreparationPanel(props: PanelProps) {
  const { selectedChurch } = useChurch();
  const { userId } = useAppAuth();
  if (!userId || !selectedChurch || !["ADMIN", "PLANNER"].includes(selectedChurch.role)) return null;
  return <Review key={JSON.stringify([selectedChurch.id, userId, selectedChurch.role, props.serviceId])}
    {...props} churchId={selectedChurch.id} />;
}

function Review({ serviceId, expanded, onTab, revision, churchId }: PanelProps & { churchId: string }) {
  const { fetchApi } = useApi();
  const [open, setOpen] = useState(Boolean(expanded));
  const [confirm, setConfirm] = useState<Preparation | null>(null);
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState("");
  const [error, setError] = useState("");
  const saving = useRef(false);
  const active = useRef(true);
  const { data, loading, failed, refresh } = useServiceOperations(serviceId, open);
  const prep = data?.canPlan ? data.readiness : null;
  useRefreshOnEdit(revision, refresh);

  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  useEffect(() => { if (expanded) setOpen(true); }, [expanded]);
  useEffect(() => {
    if (confirm && confirm.version !== prep?.version) {
      setConfirm(null);
      setError("El servicio cambió. Revisa la lista actualizada antes de avisar.");
    }
  }, [confirm, prep?.version]);

  async function save(action: ReviewRequest["action"]) {
    if (!prep || saving.current || (action === "notify" && confirm?.version !== prep.version)) return;
    saving.current = true;
    setBusy(true);
    setSuccess("");
    setError("");
    try {
      const request: ReviewRequest = { action, version: prep.version, locale: "es" };
      const result = await fetchApi<ReviewResult>(`/services/${encodeURIComponent(serviceId)}/changes`, {
        method: "POST", churchId, body: JSON.stringify(request),
      });
      if (!active.current) return;
      setSuccess(action === "review" ? "Revisión guardada sin enviar avisos." :
        result.notified === 1 ? "Aviso enviado a una persona." : `Avisos enviados a ${result.notified} personas.`);
      refresh();
    } catch (cause) {
      if (!active.current) return;
      if ((cause as { status?: number })?.status === 409) {
        setError("La revisión ya no está vigente. Comprueba los cambios antes de continuar.");
      } else {
        setError("No pudimos confirmar la operación. Comprueba el estado antes de reintentar.");
      }
      refresh();
    } finally {
      saving.current = false;
      if (active.current) {
        setConfirm(null);
        setBusy(false);
      }
    }
  }

  function go(tab: Tab) {
    setOpen(false);
    onTab(tab);
  }

  const canNotify = Boolean(prep?.reviewedAt && prep.changes.length && prep.affected.length);
  return <section className="rounded-xl border border-border bg-card">
    <button type="button" aria-expanded={open} onClick={() => setOpen(value => !value)}
      className="flex min-h-[48px] w-full items-center gap-2 rounded-xl px-4 text-left text-sm font-semibold focus-visible:ring-2 focus-visible:ring-ring">
      <ClipboardCheck aria-hidden className="h-5 w-5 text-primary" /> Revisión del servicio
      <ChevronDown aria-hidden className={`ml-auto h-4 w-4 ${open ? "rotate-180" : ""}`} />
    </button>
    {open && <div className="space-y-3 border-t p-4 text-sm">
      {loading && <p role="status">Comprobando el servicio…</p>}
      {failed && <Retry onRetry={refresh} message="No pudimos cargar la revisión." />}
      {data && !prep && <p>Este servicio no tiene una revisión disponible.</p>}
      {prep && <>
        <p className="text-muted-foreground">{prep.reviewedAt
          ? "Última revisión · " + new Date(prep.reviewedAt).toLocaleString("es-US", { dateStyle: "medium", timeStyle: "short" })
          : "Guarda una revisión al terminar el ensayo para detectar los cambios posteriores."}</p>
        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <p className="font-semibold">Equipo</p>
            {prep.missingPositions.length > 0 && <p className="mt-1 break-words text-amber-800">Sin cubrir · {prep.missingPositions.join(", ")}</p>}
            {prep.pendingPositions.length > 0 && <p className="mt-1 break-words">Sin confirmar · {prep.pendingPositions.join(", ")}</p>}
            {!prep.missingPositions.length && !prep.pendingPositions.length && <p className="mt-1">Sin pendientes registrados.</p>}
            <button type="button" className={chip + " -ml-3"} onClick={() => go("team")}>Revisar equipo</button>
          </div>
          <div>
            <p className="font-semibold">Programa y materiales</p>
            <p className="mt-1">{prep.itemCount ? `${prep.itemCount} ${prep.itemCount === 1 ? "elemento" : "elementos"} · ${prep.songCount} ${prep.songCount === 1 ? "canción" : "canciones"}` : "Falta preparar el programa."}</p>
            {prep.missingMaterials.length > 0 && <p className="mt-1 break-words text-amber-800">Faltan materiales · {prep.missingMaterials.join(", ")}</p>}
            <button type="button" className={chip + " -ml-3"} onClick={() => go("flow")}>Revisar programa</button>
          </div>
        </div>
        {prep.reviewedAt && <div className="border-t pt-3">
          <p className="font-semibold">Desde la última revisión</p>
          <p className="mt-1">{prep.changes.length ? prep.changes.map(change => preparationChanges[change]).join(" · ") : "Sin cambios."}</p>
          {prep.changes.length > 0 && !prep.affected.length && <p>No hay personas afectadas a quienes avisar.</p>}
        </div>}
        <div className="flex flex-wrap gap-2">
          {canNotify ? (
            <Button type="button" className="min-h-[44px]" disabled={busy} onClick={() => setConfirm(prep)}>
              <Bell aria-hidden className="h-4 w-4" /> Revisar aviso ({prep.affected.length})
            </Button>
          ) : (
            <Button type="button" className="min-h-[44px]" disabled={busy} onClick={() => void save("review")}>
              {busy ? "Guardando…" : "Guardar revisión"}
            </Button>
          )}
          <Button type="button" variant="outline" className="min-h-[44px]" disabled={busy} onClick={refresh}>
            <RefreshCw aria-hidden className="h-4 w-4" /> Actualizar
          </Button>
        </div>
      </>}
      {success && <p role="status" className="text-emerald-800">{success}</p>}
      {error && <p role="alert" className="text-red-800">{error}</p>}
    </div>}
    <Dialog open={Boolean(confirm)} onOpenChange={value => { if (!value && !busy) setConfirm(null); }}>
      <DialogContent className="max-h-[85svh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Confirmar aviso de cambios</DialogTitle>
          <DialogDescription>Se enviará una notificación en Tchurch solo a las personas indicadas y se guardará la revisión.</DialogDescription>
        </DialogHeader>
        {confirm && <>
          <p className="break-words text-sm font-semibold">{confirm.title} · {confirm.changes.map(change => preparationChanges[change]).join(", ")}</p>
          <ul className="space-y-1 text-sm">{confirm.affected.map(person =>
            <li key={person.userId} className="break-words">{person.name}</li>)}</ul>
        </>}
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" className="min-h-[44px]" disabled={busy} onClick={() => setConfirm(null)}>Cancelar</Button>
          <Button type="button" className="min-h-[44px]" disabled={busy || !confirm || confirm.version !== prep?.version} onClick={() => void save("notify")}>
            {busy ? "Enviando…" : "Enviar aviso"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </section>;
}
