import { useEffect, useRef, useState } from "react";
import { Download, FileCheck2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useAppAuth } from "@/hooks/useAppAuth";
import { useApi } from "@/hooks/useApi";
import { getChurchId } from "@/lib/api";
import { useChurch } from "@/providers/ChurchProvider";
import { operationStatus } from "@/lib/serviceFlowTransfer";
import {
  offlineServiceList, planningKey, readOfflineService, removeOfflineService, saveOfflineService,
  type OfflinePacket, type PlanningScope,
} from "@/lib/offlineService";
import { formatServiceDate } from "@/lib/serviceDates";

function timestamp(value: string) {
  return new Date(value).toLocaleString("es-US", { dateStyle: "medium", timeStyle: "short" });
}

function SavedProgram({ packet, onDelete }: { packet: OfflinePacket; onDelete: () => void }) {
  const [deleting, setDeleting] = useState(false);
  const songs = packet.items.filter(item => item.lyrics?.trim()).length;
  return <div className="space-y-2">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0 flex-1 basis-48 space-y-1">
        <p className="break-words font-semibold">{packet.title}</p>
        <p className="text-sm text-muted-foreground">Guardado el {timestamp(packet.savedAt)} · Disponible 7 días</p>
        <p className="text-sm">{packet.items.length} {packet.items.length === 1 ? "elemento" : "elementos"} · {songs} {songs === 1 ? "canción con material" : "canciones con material"}</p>
      </div>
      <Dialog onOpenChange={() => setDeleting(false)}>
        <DialogTrigger asChild><Button variant="outline" className="min-h-[44px]">Ver copia guardada</Button></DialogTrigger>
        <DialogContent className="max-h-[86svh] w-[calc(100vw-2rem)] max-w-2xl rounded-2xl p-5">
          <DialogHeader className="pr-5 text-left">
            <DialogTitle className="break-words">{packet.title}</DialogTitle>
            <DialogDescription>
              {formatServiceDate(packet.date)} · Solo lectura. Copia del {timestamp(packet.savedAt)}.
            </DialogDescription>
          </DialogHeader>
          <ol className="min-w-0 divide-y">
            {packet.items.map((item, index) => <li key={index} className="space-y-2 py-3">
              <div className="flex items-start justify-between gap-2">
                <span className="min-w-0 break-words font-medium">{index + 1}. {item.title || item.type}</span>
                <span className="shrink-0 text-sm tabular-nums text-muted-foreground">{[item.key, item.duration ? item.duration + " min" : ""].filter(Boolean).join(" · ")}</span>
              </div>
              {item.lyrics?.trim() && <details>
                <summary className="min-h-[44px] cursor-pointer py-3 font-semibold text-primary">Letra y acordes</summary>
                <pre className="whitespace-pre-wrap break-words rounded-xl border bg-card p-3 font-mono text-base">{item.lyrics}</pre>
              </details>}
            </li>)}
          </ol>
          {deleting ? <div className="space-y-3">
            <p>¿Quitar la copia de este dispositivo? El programa de la iglesia se conservará.</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" className="min-h-[44px]" onClick={() => setDeleting(false)}>Cancelar</Button>
              <Button variant="destructive" className="min-h-[44px]" onClick={onDelete}>Quitar del dispositivo</Button>
            </div>
          </div> : <Button variant="outline" className="min-h-[44px]" onClick={() => setDeleting(true)}>Quitar copia</Button>}
        </DialogContent>
      </Dialog>
    </div>
    {packet.missingMaterials.length > 0 ? <details className="rounded-xl bg-amber-50 px-3 text-sm text-amber-950">
      <summary className="min-h-[44px] cursor-pointer py-3 font-semibold">Materiales pendientes · {packet.missingMaterials.length}</summary>
      <ul className="list-disc break-words pb-3 pl-4">{packet.missingMaterials.map((title, i) => <li key={i}>{title}</li>)}</ul>
    </details> : <p className="flex items-center gap-2 text-sm text-emerald-800"><FileCheck2 className="h-4 w-4" aria-hidden /> Material permitido guardado</p>}
  </div>;
}

export function OfflineService({ serviceId }: { serviceId: string }) {
  const { userId } = useAppAuth();
  const { selectedChurch } = useChurch();
  if (!userId || !selectedChurch || !serviceId) return null;
  const scope = { accountId: userId, churchId: selectedChurch.id, role: selectedChurch.role };
  return <SaveProgram key={planningKey(scope, serviceId)} scope={scope} serviceId={serviceId} />;
}

function SaveProgram({ scope, serviceId }: { scope: PlanningScope; serviceId: string }) {
  const { fetchApi } = useApi();
  const [packet, setPacket] = useState(() => readOfflineService(scope, serviceId));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const current = useRef<AbortController | null>(null);
  useEffect(() => () => current.current?.abort(), []);

  function remove() {
    try {
      removeOfflineService(scope, serviceId);
      setPacket(null);
      setError("");
    } catch { setError("No pudimos quitar la copia de este dispositivo."); }
  }

  async function save() {
    if (current.current) return;
    const request = new AbortController();
    current.current = request;
    setBusy(true);
    setError("");
    try {
      const data = await fetchApi("/services/" + encodeURIComponent(serviceId) + "/offline", {
        churchId: scope.churchId, cache: "no-store", signal: request.signal,
      });
      if (request.signal.aborted) return;
      setPacket(saveOfflineService(scope, serviceId, data));
    } catch (reason) {
      if (request.signal.aborted) return;
      if ([401, 403, 404, 410].includes(operationStatus(reason))) {
        remove();
        setError("No hay acceso a este servicio para guardarlo en el dispositivo.");
      } else {
        setError("No pudimos guardar la última versión. Revisa tu conexión y el espacio disponible.");
      }
    } finally {
      current.current = null;
      if (!request.signal.aborted) setBusy(false);
    }
  }

  return <section aria-label="Preparar sin conexión" className="space-y-3 rounded-xl border bg-card p-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="min-w-0 flex-1 basis-48">
        <h2 className="font-semibold">Sin conexión</h2>
        <p className="text-sm text-muted-foreground">Programa, tonos y letras permitidas. Los videos y enlaces requieren internet.</p>
      </div>
      <Button variant="outline" className="min-h-[44px]" onClick={save} disabled={busy}>
        <Download aria-hidden /> {busy ? "Guardando…" : packet ? "Actualizar copia" : "Guardar programa"}
      </Button>
    </div>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {packet && <SavedProgram packet={packet} onDelete={remove} />}
  </section>;
}

export function OfflineServiceLibrary({ serviceId }: { serviceId?: string }) {
  const { userId } = useAppAuth();
  const { selectedChurch, loading, error } = useChurch();
  const networkFailure = error && /network|internet|load failed|failed to fetch$|conexi[oó]n|timeout/i.test(error);
  const churchId = selectedChurch?.id || (networkFailure ? getChurchId() : null);
  if (!userId || !churchId || loading) return null;
  const role = selectedChurch?.role ?? null;
  return <SavedList key={JSON.stringify([userId, churchId, role, serviceId])} accountId={userId}
    churchId={churchId} role={role} serviceId={serviceId} />;
}

function SavedList({ accountId, churchId, role, serviceId }: {
  accountId: string; churchId: string; role: string | null; serviceId?: string;
}) {
  const [entries, setEntries] = useState(() => offlineServiceList(accountId, churchId, role, serviceId));
  const [error, setError] = useState("");
  if (!entries.length) return null;
  function remove(scope: PlanningScope, id: string) {
    try {
      removeOfflineService(scope, id);
      setEntries(current => current.filter(entry => entry.packet.serviceId !== id));
      setError("");
    } catch { setError("No pudimos quitar la copia de este dispositivo."); }
  }
  return <details className="rounded-xl border bg-card px-4 text-left" open={Boolean(serviceId) || !role}>
    <summary className="min-h-[44px] cursor-pointer py-3 font-semibold">Programas guardados · {entries.length}</summary>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {entries.map(({ packet, scope }) => <div key={packet.serviceId} className="border-t py-3">
      <SavedProgram packet={packet} onDelete={() => remove(scope, packet.serviceId)} />
    </div>)}
  </details>;
}
