import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronLeft, ChevronRight, Clock, MapPin, RotateCw, Search } from "lucide-react";
import { SectionNav } from "@/components/SectionNav";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useAppAuth } from "@/hooks/useAppAuth";
import { useChurch } from "@/providers/ChurchProvider";
import { matchesAgendaSearch } from "@/lib/agendaTools";
import { useApi } from "@/hooks/useApi";
import { agendaDay, shiftAgendaMonth, toCalendarQueryDate } from "@/lib/calendar";
import { formatServiceTime, getServiceDateKey } from "@/lib/serviceDates";
import { readSessionSnapshot, sessionSnapshotKey, writeSessionSnapshot } from "@/lib/sessionSnapshots";
import { getEventTypeLabel } from "@/types/events";

type AgendaFilter = "all" | "service" | "event";

interface CalendarEvent {
  id: string;
  title: string;
  date: string;
  type: string | null;
  location: string | null;
}

interface CalendarService {
  id: string;
  title: string;
  date: string;
  status: string | null;
}

interface AgendaItem {
  id: string;
  title: string;
  date: string;
  kind: "service" | "event";
  typeLabel: string | null;
  location: string | null;
  status: string | null;
}

type Preferences = { day: string; filter: AgendaFilter; view: "month" | "today" | "list"; search: string };

function isPreferences(value: unknown): value is Preferences {
  const prefs = value as Partial<Preferences> | null;
  return !!prefs && typeof prefs.day === "string" && !!agendaDay(prefs.day) &&
    typeof prefs.search === "string" && ["all", "service", "event"].includes(prefs.filter ?? "") &&
    ["month", "today", "list"].includes(prefs.view ?? "");
}

function localDateKey(value: string | Date) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function itemDateKey(item: AgendaItem) {
  return item.kind === "service" ? getServiceDateKey(item.date) : localDateKey(item.date);
}

function itemHref(item: AgendaItem) {
  return item.kind === "service" ? `/app/services/${item.id}` : `/app/events/${item.id}`;
}


function formatItemTime(item: AgendaItem) {
  if (item.kind === "service") return formatServiceTime(item.date, "es-US");
  return new Date(item.date).toLocaleTimeString("es-US", { hour: "numeric", minute: "2-digit" });
}

function monthRange(date: Date) {
  const start = new Date(date.getFullYear(), date.getMonth(), 1);
  start.setDate(start.getDate() - start.getDay());
  const end = new Date(date.getFullYear(), date.getMonth() + 1, 0);
  end.setDate(end.getDate() + (6 - end.getDay()));
  return { start, end };
}

function monthDays(date: Date) {
  const { start, end } = monthRange(date);
  const days: Date[] = [];
  const cursor = new Date(start);
  while (cursor <= end) {
    days.push(new Date(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return days;
}

function AgendaRow({ item, onOpen }: { item: AgendaItem; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex min-h-16 w-full items-start gap-3 rounded-xl border border-border bg-card p-3 text-left transition-colors hover:border-primary/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className={`mt-1 h-10 w-1 shrink-0 rounded-full ${item.kind === "service" ? "bg-primary" : "bg-blue-500"}`} />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="truncate font-semibold text-foreground">{item.title}</span>
          <Badge variant="secondary" className="shrink-0 text-[11px]">
            {item.kind === "service" ? "Servicio" : getEventTypeLabel(item.typeLabel)}
          </Badge>
        </span>
        <span className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" />{formatItemTime(item)}</span>
          {item.location && <span className="inline-flex min-w-0 items-center gap-1"><MapPin className="h-3.5 w-3.5" /><span className="truncate">{item.location}</span></span>}
        </span>
      </span>
      <ChevronRight className="mt-3 h-4 w-4 shrink-0 text-muted-foreground" />
    </button>
  );
}

export default function Calendar() {
  const { selectedChurch } = useChurch();
  const { userId } = useAppAuth();
  if (!selectedChurch?.id || !userId) return <p role="status">Selecciona una iglesia para ver la agenda.</p>;
  const scope = JSON.stringify([userId, selectedChurch.id]);
  return <ChurchAgenda key={scope} scope={scope} churchId={selectedChurch.id} />;
}

function ChurchAgenda({ scope, churchId }: { scope: string; churchId: string }) {
  const { fetchApi } = useApi();
  const navigate = useNavigate();
  const key = sessionSnapshotKey("tchurch_agenda_view_v1", scope);
  const today = localDateKey(new Date());
  const [prefs, setPrefs] = useState<Preferences>(() => {
    const saved = readSessionSnapshot<Preferences>(key, { validate: isPreferences, ttlMs: 86_400_000, nativeOnly: false });
    return saved?.data ?? { day: today, filter: "all", view: "month", search: "" };
  });
  const { filter, view, search } = prefs;
  const day = view === "today" ? today : prefs.day;
  const selected = agendaDay(day)!;
  const year = selected.getFullYear();
  const month = selected.getMonth();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ request: string; items: AgendaItem[] | null } | null>(null);
  const first = useMemo(() => new Date(year, month, 1), [year, month]);
  const days = useMemo(() => monthDays(first), [first]);
  const request = [year, month, attempt].join("/");
  const update = (change: Partial<Preferences>) => setPrefs(prev => ({ ...prev, ...change }));

  useEffect(() => {
    writeSessionSnapshot(key, prefs, { nativeOnly: false });
  }, [key, prefs]);

  useEffect(() => {
    setResult(null);
    const controller = new AbortController();
    const { start, end } = monthRange(first);
    // Include boundary instants that translate into the displayed days in local time.
    start.setDate(start.getDate() - 1);
    end.setDate(end.getDate() + 1);
    const path = "/calendar?start=" + toCalendarQueryDate(start) + "&end=" + toCalendarQueryDate(end);
    fetchApi<{ events: CalendarEvent[]; services: CalendarService[] }>(
      path, { churchId, signal: controller.signal, cache: "no-store" },
    ).then(data => {
      if (controller.signal.aborted) return;
      const items = [
        ...data.events.map((event): AgendaItem => ({ ...event, kind: "event", typeLabel: event.type, status: null })),
        ...data.services.map((service): AgendaItem => ({ ...service, kind: "service", typeLabel: service.status, location: null })),
      ].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
      setResult({ request, items });
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ request, items: null });
    });
    return () => controller.abort();
  }, [fetchApi, first, churchId, request]);

  const loading = result?.request !== request;
  const error = !loading && !result?.items;
  const byDay = useMemo(() => {
    const grouped = new Map<string, AgendaItem[]>();
    if (loading) return grouped;
    for (const item of result?.items ?? []) {
      if (filter !== "all" && filter !== item.kind) continue;
      if (!matchesAgendaSearch(search, item.title, item.location)) continue;
      const date = itemDateKey(item);
      if (!grouped.has(date)) grouped.set(date, []);
      grouped.get(date)!.push(item);
    }
    return grouped;
  }, [filter, loading, result, search]);
  const showMonth = view === "month";
  const visibleDays = view === "list" ? days.filter(d => d.getMonth() === month && byDay.has(localDateKey(d))) : [selected];
  const count = visibleDays.reduce((sum, d) => sum + (byDay.get(localDateKey(d))?.length || 0), 0);
  const hasFilters = !!search || filter !== "all";

  function changeMonth(offset: number) {
    setPrefs(prev => {
      const next = shiftAgendaMonth(agendaDay(prev.view === "today" ? today : prev.day)!, offset);
      if (next.getFullYear() < 1000 || next.getFullYear() > 9999) return prev;
      return { ...prev, day: localDateKey(next), view: prev.view === "today" ? "month" : prev.view };
    });
  }

  return (
    <div className="mobile-page mx-auto max-w-6xl space-y-4">
      <SectionNav section="agenda" label="Agenda" />
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Agenda de la iglesia</h1>
        <div className="flex items-center justify-between gap-1 rounded-xl border bg-card">
          <Button className="h-[44px] w-[44px]" variant="ghost" size="icon" onClick={() => changeMonth(-1)} aria-label="Mes anterior"><ChevronLeft /></Button>
          <p aria-live="polite" className="min-w-40 text-center text-sm font-semibold first-letter:uppercase">
            {first.toLocaleDateString("es-US", { month: "long", year: "numeric" })}
          </p>
          <Button className="h-[44px] w-[44px]" variant="ghost" size="icon" onClick={() => changeMonth(1)} aria-label="Mes siguiente"><ChevronRight /></Button>
        </div>
      </header>

      <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
        <div className="relative">
          <Search aria-hidden className="absolute left-3 top-3.5 h-4 w-4 text-muted-foreground" />
          <Input type="search" aria-label="Buscar en la agenda del mes" placeholder="Buscar por título o lugar" className="h-[44px] rounded-xl bg-card pl-9"
            value={search} onChange={e => update({ search: e.target.value, view: "list" })} />
        </div>
        <label className="flex items-center justify-between gap-3 rounded-xl border bg-card px-3 text-sm font-medium">
          Ir a fecha
          <input aria-label="Ir a fecha" type="date" className="h-[44px] min-w-0 bg-transparent text-base" min="1000-01-01" max="9999-12-31" value={day}
            onChange={e => { if (agendaDay(e.target.value)) update({ day: e.target.value, view: "month" }); }} />
        </label>
      </div>
      <div className="flex flex-wrap justify-between gap-2">
        <div className="flex gap-1" role="group" aria-label="Vista de agenda">
          {(["month", "today", "list"] as const).map(mode => (
            <Button key={mode} className="h-[44px] min-w-[44px] px-3" aria-pressed={view === mode} variant={view === mode ? "default" : "outline"}
              onClick={() => update({ view: mode, day: mode === "today" ? today : day })}>
              {mode === "today" ? "Hoy" : mode === "list" ? "Lista" : "Mes"}
            </Button>
          ))}
        </div>
        <div className="flex gap-1" role="group" aria-label="Filtrar agenda">
          {([["all", "Todo"], ["service", "Servicios"], ["event", "Eventos"]] as const).map(([value, label]) => (
            <Button key={value} className="h-[44px] min-w-[44px] px-3" aria-pressed={filter === value} variant={filter === value ? "secondary" : "ghost"}
              onClick={() => update({ filter: value })}>{label}</Button>
          ))}
        </div>
      </div>
      {hasFilters && <div className="flex items-center justify-between gap-2 text-sm">
        {!loading && !error && <span role="status">{count} {count === 1 ? "resultado" : "resultados"} {view === "list" ? "este mes" : "este día"}</span>}
        <Button variant="ghost" className="h-[44px] text-primary" onClick={() => update({ filter: "all", search: "" })}>Limpiar filtros</Button>
      </div>}
      {loading ? (
        <div className="space-y-3" role="status" aria-label="Cargando agenda">
          {[0, 1, 2].map(row => <div key={row} className="h-24 animate-pulse rounded-xl border bg-card" />)}
        </div>
      ) : error ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800" role="alert">
          <p className="font-semibold">No pudimos cargar la agenda.</p>
          <Button variant="outline" className="mt-3 h-[44px]" onClick={() => setAttempt(n => n + 1)}>
            <RotateCw className="h-4 w-4" /> Reintentar
          </Button>
        </div>
      ) : (
        <div className={showMonth ? "grid min-w-0 gap-4 md:grid-cols-[minmax(0,1fr)_18rem]" : ""}>
          {showMonth && <Card className="app-card min-w-0 self-start">
            <CardContent className="p-1 sm:p-3">
              <div className="grid grid-cols-7 gap-y-1 sm:gap-1">
                {["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"].map(name => (
                  <div key={name} className="py-2 text-center text-xs font-semibold text-muted-foreground">{name}</div>
                ))}
                {days.map(date => {
                  const value = localDateKey(date);
                  const items = byDay.get(value) ?? [];
                  return (
                    <button type="button" key={value} onClick={() => update({ day: value })}
                      aria-label={date.toLocaleDateString("es-US", { dateStyle: "full" }) + ", " + items.length + (items.length === 1 ? " actividad" : " actividades")}
                      aria-pressed={value === day} aria-current={value === today ? "date" : undefined}
                      className={[
                        "min-h-[44px] min-w-0 rounded-lg border text-center text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:min-h-24 md:p-1.5 md:text-left",
                        value === day ? "border-primary bg-secondary text-primary" : "border-transparent hover:bg-muted",
                        date.getMonth() === month ? "" : "text-muted-foreground",
                      ].join(" ")}
                    >
                      <span className={value === today ? "rounded-md bg-primary px-1.5 py-0.5 text-primary-foreground" : ""}>{date.getDate()}</span>
                      <span className="mt-1 block h-4 text-[11px] leading-4 text-primary md:hidden">{items.length || ""}</span>
                      <span className="mt-2 hidden space-y-1 text-[11px] font-medium text-foreground md:block">
                        {items.slice(0, 2).map(item => <span key={item.kind + item.id} className="block truncate">{item.title}</span>)}
                        {items.length > 2 && <span className="block text-primary">+{items.length - 2} más</span>}
                      </span>
                    </button>
                  );
                })}
              </div>
            </CardContent>
          </Card>}
          <div className="min-w-0 space-y-4">
            {visibleDays.map(date => {
              const value = localDateKey(date);
              return <section className="space-y-2" key={value}>
                <h2 className="text-base font-semibold first-letter:uppercase" aria-live={showMonth ? "polite" : undefined}>
                  {date.toLocaleDateString("es-US", { weekday: "long", month: "long", day: "numeric" })}
                </h2>
                {byDay.get(value)?.map(item => (
                  <AgendaRow key={item.kind + item.id} item={item}
                    onOpen={() => navigate(itemHref(item), { state: { fromAgenda: true } })} />
                ))}
              </section>;
            })}
            {!count && <div className="rounded-xl border border-dashed bg-card p-4 text-sm text-muted-foreground">
              {hasFilters ? "No hay coincidencias con estos filtros." : "No hay actividades para este período."}
            </div>}
          </div>
        </div>
      )}
    </div>
  );
}
