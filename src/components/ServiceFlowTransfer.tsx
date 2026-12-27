import { useEffect, useRef, useState } from "react";
import { BookmarkPlus, CopyPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useApi } from "@/hooks/useApi";
import { useAppAuth } from "@/hooks/useAppAuth";
import { useChurch } from "@/providers/ChurchProvider";
import type { FlowItem, FlowPreview, FlowRequest, FlowResult, FlowSource } from "@/lib/service-operations-contract";
import { checkedPreview, flowSources, operationStatus } from "@/lib/serviceFlowTransfer";

type Template = { id: string; name: string };

function cleanName(value: string) {
  return value.trim().replace(/\s+/g, " ").normalize("NFC");
}

type Props = { serviceId: string; onApplied: () => unknown };

export function ServiceFlowTransfer(props: Props) {
  const { userId } = useAppAuth();
  const { selectedChurch } = useChurch();
  if (!userId || !selectedChurch || !["ADMIN", "PLANNER"].includes(selectedChurch.role)) return null;
  return <Transfer key={JSON.stringify([userId, selectedChurch.id, props.serviceId])} {...props} churchId={selectedChurch.id} />;
}

function Transfer({ serviceId, churchId, onApplied }: Props & { churchId: string }) {
  const { fetchApi } = useApi();
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState("");
  const [source, setSource] = useState<FlowSource>("previous");
  const [templates, setTemplates] = useState<Template[]>([]);
  const [creating, setCreating] = useState<"name" | "review" | null>(null);
  const [templateName, setTemplateName] = useState("");
  const [templateError, setTemplateError] = useState("");
  const name = cleanName(templateName);
  const duplicate = templates.some(row => cleanName(row.name).toLowerCase() === name.toLowerCase());
  const [preview, setPreview] = useState<FlowPreview | null>(null);
  const [mode, setMode] = useState<FlowRequest["mode"]>("append");
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [applying, setApplying] = useState(false);
  const currentRead = useRef<AbortController | null>(null);
  const writing = useRef(false);
  const mounted = useRef(true);
  const endpoint = "/services/" + encodeURIComponent(serviceId) + "/flow";

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; currentRead.current?.abort(); };
  }, []);

  useEffect(() => {
    if (!open) return;
    const request = new AbortController();
    setTemplates([]);
    fetchApi<Template[]>("/service-templates", { signal: request.signal, churchId, cache: "no-store" })
      .then(rows => {
        if (!request.signal.aborted && Array.isArray(rows)) {
          const available = rows.filter(row => typeof row?.id === "string" && typeof row.name === "string" && row.name.trim());
          // A late catalog request must not remove a template just saved in this dialog.
          setTemplates(current => [...current, ...available.filter(row => !current.some(item => item.id === row.id))]);
        }
      })
      .catch(() => { /* Older churches may not have custom templates. Built-in choices remain available. */ });
    return () => request.abort();
  }, [open, churchId, fetchApi]);

  async function inspect(next: FlowSource) {
    if (writing.current) return;
    currentRead.current?.abort();
    const request = new AbortController();
    currentRead.current = request;
    setSource(next);
    setPreview(null);
    setPending(true);
    setError("");
    setSaved("");
    setConfirm(false);
    setMode("append");
    try {
      const data = await fetchApi(endpoint + "?source=" + encodeURIComponent(next) + "&locale=es", {
        cache: "no-store", churchId, signal: request.signal,
      });
      if (!request.signal.aborted) setPreview(checkedPreview(data, next));
    } catch (reason) {
      if (request.signal.aborted) return;
      const status = operationStatus(reason);
      setError(status === 403 ? "No tienes permiso para preparar este servicio." :
        status === 404 && next === "previous" ? "No encontramos un culto anterior. Elige una plantilla." :
        "No se pudo cargar el programa. Revisa tu conexión.");
    } finally {
      if (!request.signal.aborted) setPending(false);
    }
  }

  async function saveTemplate() {
    if (writing.current || creating !== "review" || !name || duplicate) return;
    writing.current = true;
    setApplying(true);
    setTemplateError("");
    try {
      const result = await fetchApi<Template & { elements: FlowItem[] }>("/service-templates", {
        method: "POST", churchId, sensitiveBody: true, body: JSON.stringify({ serviceId, name }),
      });
      if (!mounted.current) return;
      if (!result?.id || !result.name?.trim() || !Array.isArray(result.elements) || !result.elements.length) {
        throw new Error("No se recibió la plantilla.");
      }
      setTemplates(rows => [...rows.filter(row => row.id !== result.id), { id: result.id, name: result.name }]);
      setCreating(null);
      setTemplateName("");
      writing.current = false;
      void inspect(`template:${result.id}`);
      setSaved("Plantilla guardada · " + result.name);
    } catch (reason) {
      if (!mounted.current) return;
      const status = operationStatus(reason);
      setCreating("name");
      setTemplateError(status === 400 ? "El programa está vacío. Guarda al menos un elemento en el servicio." :
        status === 403 ? "No tienes permiso para crear plantillas." :
        status === 409 ? "Ya existe una plantilla con ese nombre. Elige otro." :
        status === 503 ? "Las plantillas todavía no están disponibles. Inténtalo más tarde." :
        "No pudimos confirmar el guardado. Puedes volver a intentarlo con el mismo nombre.");
    } finally {
      writing.current = false;
      if (mounted.current) setApplying(false);
    }
  }

  async function apply() {
    if (writing.current || !confirm || !preview?.items.length || preview.alreadyIncluded || source !== preview.source) return;
    writing.current = true;
    setApplying(true);
    try {
      const body: FlowRequest = { source, version: preview.version, locale: "es", mode };
      const data = await fetchApi<FlowResult>(endpoint, { method: "POST", churchId, body: JSON.stringify(body) });
      if (!mounted.current) return;
      if (data?.applied !== preview.items.length) throw new Error("No se recibió confirmación.");
      setOpen(false);
      setSaved("Programa actualizado. " + data.applied + (data.applied === 1 ? " elemento aplicado." : " elementos aplicados."));
      void onApplied();
    } catch (reason) {
      if (!mounted.current) return;
      setPreview(null);
      setConfirm(false);
      const status = operationStatus(reason);
      setError(status === 409 ? "El programa cambió o ya se copió. Revisa la vista previa antes de continuar." :
        status === 403 ? "Ya no tienes permiso para preparar el servicio." :
        "No pudimos confirmar el cambio. Revisa el programa antes de volver a intentarlo.");
      if (!status || status === 409) void onApplied();
    } finally {
      writing.current = false;
      if (mounted.current) setApplying(false);
    }
  }

  return <div>
    <Dialog open={open} onOpenChange={next => {
      if (writing.current) return;
      setOpen(next);
      setCreating(null);
      setTemplateName("");
      setTemplateError("");
      if (next) void inspect("previous");
      else currentRead.current?.abort();
    }}>
      <DialogTrigger asChild><Button variant="outline" className="min-h-[44px] w-full"><CopyPlus aria-hidden /> Reutilizar programa</Button></DialogTrigger>
      <DialogContent className="max-h-[85svh] w-[calc(100vw-2rem)] max-w-xl gap-4 rounded-2xl p-5">
        {creating ? <>
          <DialogHeader className="pr-5 text-left">
            <DialogTitle>{creating === "name" ? "Guardar como plantilla" : "Confirmar plantilla"}</DialogTitle>
            <DialogDescription>
              La plantilla usará el último programa guardado de este servicio.
              No se copiarán las asignaciones, las respuestas ni las notas privadas.
            </DialogDescription>
          </DialogHeader>
          {creating === "name" ? <label className="grid min-w-0 gap-2 text-sm font-semibold">
            Nombre de la plantilla
            <input type="text" name="templateName" autoComplete="off" maxLength={200} value={templateName}
              placeholder="Ej. Domingo de comunión" aria-invalid={duplicate}
              className="min-h-[44px] w-full min-w-0 rounded-xl border bg-card px-3 text-base font-normal"
              onChange={event => { setTemplateName(event.target.value); setTemplateError(""); }} />
          </label> : <p className="break-words rounded-xl border bg-card p-3 text-sm">
            Se creará <strong>{name}</strong> para los planificadores de esta iglesia. El servicio no cambiará.
          </p>}
          {(duplicate || templateError) && <p role="alert" className="text-sm text-red-700">
            {duplicate ? "Ya existe una plantilla con ese nombre. Elige otro." : templateError}
          </p>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" data-flow="cancel-template" variant="outline" className="min-h-[44px]"
              disabled={applying} onClick={() => { setCreating(null); setTemplateName(""); setTemplateError(""); }}>Cancelar</Button>
            {creating === "name" ? <Button type="button" data-flow="review-template" className="min-h-[44px]"
              disabled={!name || duplicate} onClick={() => setCreating("review")}>Revisar plantilla</Button> :
              <Button type="button" data-flow="confirm-template" className="min-h-[44px]" disabled={applying || duplicate}
                onClick={() => void saveTemplate()}>{applying ? "Guardando…" : "Confirmar y guardar"}</Button>}
          </div>
        </> : <>
          <DialogHeader className="pr-5 text-left">
            <DialogTitle>{confirm ? "Confirma el cambio" : "Reutilizar programa"}</DialogTitle>
            <DialogDescription>Se copiarán los elementos en orden. El equipo y sus respuestas no cambiarán.</DialogDescription>
          </DialogHeader>
          {!confirm && <Button type="button" variant="outline" data-flow="save-template"
            className="h-auto min-h-[44px] whitespace-normal" onClick={() => {
              setCreating("name");
              setSaved("");
              setTemplateError("");
            }}>
            <BookmarkPlus aria-hidden /> Guardar este programa como plantilla
          </Button>}
          {!confirm && <div role="group" aria-label="Origen del programa" className="grid grid-cols-2 gap-2">
            {(Object.keys(flowSources) as FlowSource[]).map(key => (
              <Button key={key} variant={key === source ? "default" : "outline"} aria-pressed={key === source}
                className="h-auto min-h-[44px] whitespace-normal px-2" onClick={() => void inspect(key)}>
                {flowSources[key]}
              </Button>
            ))}
          </div>}
          {!confirm && templates.length > 0 && <label className="grid min-w-0 gap-1 text-sm font-medium">
            Plantillas de mi iglesia
            <select className="min-h-[44px] w-full min-w-0 rounded-xl border bg-card px-3" value={source.startsWith("template:") ? source : ""}
              onChange={event => { if (event.target.value) void inspect(event.target.value as FlowSource); }}>
              <option value="" disabled>Selecciona una plantilla</option>
              {templates.map(row => <option key={row.id} value={"template:" + row.id}>{row.name}</option>)}
            </select>
          </label>}
          {saved && <p className="break-words text-sm text-emerald-800" role="status">{saved}</p>}
          {pending && <p role="status">Cargando vista previa…</p>}
          {error && <div role="alert" className="space-y-2 text-sm text-red-800">
            <p>{error}</p>
            <Button className="min-h-[44px]" variant="outline" onClick={() => void inspect(source)}>Actualizar vista previa</Button>
          </div>}
          {preview && <div className="min-w-0 space-y-3">
            <h3 className="break-words font-semibold">{preview.sourceTitle}</h3>
            {!preview.items.length ? <p>Este programa no tiene elementos.</p> : <>
              <ol className="divide-y rounded-xl border bg-card px-3">
                {preview.items.map((item, index) => <li key={index} className="flex justify-between gap-3 py-2 text-sm">
                  <span className="min-w-0 break-words">{index + 1}. {item.title || item.type}</span>
                  {item.duration != null && <span className="shrink-0 tabular-nums text-muted-foreground">{item.duration} min</span>}
                </li>)}
              </ol>
              <p className="text-sm">{preview.items.length} {preview.items.length === 1 ? "elemento" : "elementos"} · {preview.items.reduce((sum, item) => sum + (item.duration || 0), 0)} min programados</p>
              {preview.alreadyIncluded ? <p role="status">Este programa ya está incluido.</p> : <>
                {preview.currentCount > 0 && !confirm && <fieldset>
                  <legend className="text-sm font-semibold">El programa actual tiene {preview.currentCount} {preview.currentCount === 1 ? "elemento" : "elementos"}</legend>
                  {(["append", "replace"] as const).map(value => <label key={value} className="flex min-h-[44px] items-center gap-2">
                    <input type="radio" name="flow-mode" checked={mode === value} onChange={() => setMode(value)} />
                    {value === "append" ? "Añadir al final" : "Reemplazar el programa actual"}
                  </label>)}
                </fieldset>}
                {confirm && <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-950">
                  {mode === "replace" ? (preview.currentCount === 1 ? "Se eliminará el elemento actual." : "Se eliminarán los " + preview.currentCount + " elementos actuales para poner este programa en su lugar.") :
                    (preview.items.length === 1 ? "Se añadirá un elemento al final del programa." : "Se añadirán " + preview.items.length + " elementos al final del programa.")}
                </p>}
                <div className="flex flex-wrap items-center justify-end gap-2">
                  {confirm && <Button variant="outline" className="min-h-[44px]" disabled={applying} onClick={() => setConfirm(false)}>Volver</Button>}
                  <Button className="min-h-[44px]" disabled={applying} variant={confirm && mode === "replace" ? "destructive" : "default"}
                    onClick={() => confirm ? void apply() : setConfirm(true)}>
                    {applying ? "Aplicando…" : !confirm ? "Revisar cambio" : mode === "replace" ? "Confirmar reemplazo" : "Confirmar y añadir"}
                  </Button>
                </div>
              </>}
            </>}
          </div>}
        </>}
      </DialogContent>
    </Dialog>
    {!open && saved && <p role="status" className="mt-2 text-sm text-emerald-800">{saved}</p>}
  </div>;
}
