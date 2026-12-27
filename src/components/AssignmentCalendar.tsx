import { useEffect, useRef, useState } from "react";
import { CalendarPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAppAuth } from "@/hooks/useAppAuth";
import { useServiceOperations } from "@/hooks/useServiceOperations";
import { assignmentExportState, buildAssignmentCalendar, type ShiftHistory } from "@/lib/assignmentCalendar";
import { shareCalendarFile } from "@/lib/exportEventCalendar";
import { planningKey } from "@/lib/offlineService";
import { useChurch } from "@/providers/ChurchProvider";

function readHistory(key: string): ShiftHistory {
  try {
    const rows = JSON.parse(localStorage.getItem(key) || "{}");
    return Object.fromEntries(Object.entries(rows).filter(([, item]) =>
      item && typeof item === "object" && "date" in item && typeof item.date === "string" &&
      Number.isFinite(Date.parse(item.date)) && "cancelled" in item && typeof item.cancelled === "boolean"
    )) as ShiftHistory;
  } catch { return {}; }
}

export function AssignmentCalendar({ revision = 0 }: { revision?: number }) {
  const { selectedChurch } = useChurch();
  const { userId } = useAppAuth();
  if (!userId || !selectedChurch) return null;
  const key = planningKey({ accountId: userId, churchId: selectedChurch.id, role: selectedChurch.role }, null);
  return <CalendarExport key={key} storageKey={key} revision={revision} />;
}

function CalendarExport({ storageKey, revision }: { storageKey: string; revision: number }) {
  const { data, refresh, failed, loading } = useServiceOperations();
  const [history, setHistory] = useState(() => readHistory(storageKey));
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    const onVisible = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { alive.current = false; document.removeEventListener("visibilitychange", onVisible); };
  }, [refresh]);
  useEffect(() => { if (revision) refresh(); }, [revision, refresh]);
  if (loading) return <p role="status" className="text-sm text-muted-foreground">Comprobando tus turnos…</p>;
  if (failed) return <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
    No se pudo actualizar el calendario personal.
    <Button variant="outline" className="min-h-[44px]" onClick={refresh}>Reintentar</Button>
  </div>;
  if (!data) return null;
  const { changes, exportable, history: next } = assignmentExportState(data.accepted, history);
  if (!exportable.length) return null;
  async function exportFile() {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const text = buildAssignmentCalendar(exportable);
      if (!text) throw new Error();
      if (!await shareCalendarFile(text, "turnos.ics", "Guardar turnos") || !alive.current) return;
      setHistory(next);
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
        setMessage("Archivo listo. Ábrelo en tu calendario para importar los turnos.");
      } catch {
        setMessage("Archivo listo. No se pudo recordar la exportación en este dispositivo.");
      }
    } catch {
      if (alive.current) setMessage("No pudimos preparar el archivo. Inténtalo de nuevo.");
    } finally {
      if (alive.current) setBusy(false);
    }
  }
  return <section aria-label="Calendario personal" className="space-y-3 rounded-2xl border bg-card p-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0 flex-1 basis-48">
        <h2 className="font-semibold">Calendario personal</h2>
        <p className="mt-1 text-sm text-muted-foreground">Una cita por servicio aceptado, aunque tengas varias funciones.</p>
      </div>
      <Button variant="outline" className="min-h-[44px]" disabled={busy} onClick={exportFile}>
        <CalendarPlus aria-hidden /> {busy ? "Preparando…" : "Exportar turnos (.ics)"}
      </Button>
    </div>
    {changes.length > 0 && <div role="status" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-950">
      <p className="font-semibold">Cambios desde tu última exportación</p>
      <ul>{changes.map(row => <li key={row.serviceId}>{row.title} · {row.cancelled ? "Cancelado" :
        new Date(row.date).toLocaleString("es-US", { dateStyle: "medium", timeStyle: "short" })}</li>)}</ul>
    </div>}
    <p className="text-sm text-muted-foreground">El archivo no se sincroniza. Si hay cambios, vuelve a importarlo y revisa las citas anteriores.</p>
    {message && <p role="status" className="text-sm">{message}</p>}
  </section>;
}
