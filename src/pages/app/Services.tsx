import { VolunteerWorkload } from "@/components/ServiceOperations";
import { OfflineServiceLibrary } from "@/components/OfflineService";
import { useEffect, useMemo, useRef, useState, useCallback, type PointerEvent, type SyntheticEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Plus, Pencil, Trash2, Search, ChevronUp, ChevronDown, Music, FileText, Bell, X, Check, Clock, Users, GripVertical, FileDown, Maximize2, PlayCircle, Loader2, Link2, Radio, Gamepad2, CalendarDays } from "lucide-react";
import { useApi } from "@/hooks/useApi";
import { useToast } from "@/components/ui/use-toast";
import { useChurch } from "@/providers/ChurchProvider";
import { isNativeMobileAuth } from "@/lib/mobileAuth";
import { sessionSnapshotKey } from "@/lib/sessionSnapshots";
import { ChordProPreview } from "@/components/ChordProPreview";
import { ServiceSongPicker } from "@/components/ServiceSongPicker";
import {
  filterExistingSongRecommendations,
  getExistingServiceSongIds,
  normalizeSongRecommendationResponse,
} from "@/lib/songRecommendations";
import {
  getSongDisplayKey,
  getSongChordPro,
  getSongYoutubeUrl,
  isSongItemType,
  type SongLike,
} from "@/lib/songDisplay";
import { normalizeKey, transposeChordPro } from "@/lib/musicUtils";
import {
  addWeeksToServiceDateValue,
  formatServiceDate,
  formatServiceTime,
  getServiceDateInputValue,
  parseServiceDate,
  toServiceApiDateValue,
} from "@/lib/serviceDates";
import { hasLocalServiceBlockoutConflict, type ServiceBlockoutLike } from "@/lib/serviceBlockouts";
import { sortSongsByLastUsedDesc } from "@/lib/songUsage";
import {
  buildSongNotesWithYoutubeUrl,
  getSongYoutubeDraft,
  normalizeYouTubeUrlInput,
  updateSongYoutubeUrlInServiceItems,
} from "@/lib/songYoutube";
import { matchesPreparation, matchesServiceSearch, type PreparationFilter } from "@/lib/servicePlanning";
import { getAssignmentPositionOptions, getAssignmentResponseStatus } from "@/lib/serviceAssignments";
import { isLiveDestinationSelectable, isMediaEndpointUnavailableError, type LiveDestination } from "@/lib/media";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

interface Service {
  id: string;
  title: string;
  date: string;
  type: string;
  status: string;
  notes?: string;
}

interface ServiceItem {
  id: string;
  serviceId: string;
  songId?: string;
  title: string;
  type: "song" | "header" | "item" | "announcement" | "video" | "sermon" | "livestream";
  position: number;
  duration?: number;
  details?: Record<string, unknown>;
  song?: SongLike | null;
}

interface ServiceAssignment {
  id: string;
  serviceId: string;
  userId: string;
  position: string;
  confirmed: boolean;
  responseStatus?: "pending" | "accepted" | "declined" | null;
  user?: {
    id: string;
    firstName?: string;
    lastName?: string;
    email?: string;
  };
}

interface MyAssignment {
  position?: string;
  confirmed?: boolean;
  id: string;
  serviceId: string;
  responseStatus?: "pending" | "accepted" | "declined" | null;
  service?: {
    id: string;
    date?: string;
  };
}

type ServiceListPayload = Service & {
  items?: ServiceItem[];
  assignments?: ServiceAssignment[];
};

type ServicesSnapshot = {
  savedAt: number;
  services: ServiceListPayload[];
  myAssignments: MyAssignment[];
};

interface Member {
  id: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  role?: string;
}

type PlanningNoteKey = "vocals" | "band" | "audioVisual" | "person";

type PlanningDetails = {
  timing?: string;
  serviceKey?: string;
  selectedKey?: string;
  key?: string;
  destinationId?: string;
  liveDestinationId?: string;
  notes?: Partial<Record<PlanningNoteKey, string>>;
  [key: string]: unknown;
};

type ServiceFormPayload = {
  title: string;
  date: string;
  type: string;
  status: string;
  notes: string | null;
};

const NOTE_LABELS: Record<PlanningNoteKey, string> = {
  vocals: "Voces",
  band: "Banda",
  audioVisual: "Audio / Visual",
  person: "Persona",
};

const SERVICE_TYPES = [
  { label: "Servicio dominical", value: "Sunday Service" },
  { label: "Estudio bíblico", value: "Wednesday Bible Study" },
  { label: "Evento especial", value: "Special Event" },
  { label: "Ensayo", value: "Rehearsal" },
];

const ITEM_TYPES = [
  { label: "Canción", value: "song", icon: Music },
  { label: "Encabezado", value: "header", icon: FileText },
  { label: "Elemento", value: "item", icon: FileText },
  { label: "Anuncio", value: "announcement", icon: Bell },
  { label: "Video", value: "video", icon: PlayCircle },
  { label: "Sermón", value: "sermon", icon: FileText },
  { label: "Livestream", value: "livestream", icon: Link2 },
];

const MEDIA_PROVIDERS = [
  { label: "Automático", value: "auto" },
  { label: "Facebook Live", value: "facebook" },
  { label: "Resi", value: "resi" },
  { label: "Tchurch / OBS", value: "cloudflare" },
  { label: "HLS", value: "hls" },
  { label: "YouTube", value: "youtube" },
  { label: "Vimeo", value: "vimeo" },
  { label: "Personalizado", value: "custom" },
];

function liveDestinationLabel(destination: LiveDestination) {
  const provider = destination.provider ? ` · ${destination.provider}` : "";
  return `${destination.name || "Destino en vivo"}${provider}`;
}

const TEMPLATE_ITEMS = [
  { title: "Bienvenida", type: "header" },
  { title: "Llamado a la adoración", type: "header" },
  { title: "Alabanza y adoración", type: "header" },
  { title: "Ofrenda", type: "header" },
  { title: "Oración", type: "header" },
  { title: "Mensaje", type: "header" },
  { title: "Llamado al altar", type: "header" },
  { title: "Bendición final", type: "header" },
  { title: "Santa cena", type: "header" },
  { title: "Lectura bíblica", type: "item" },
  { title: "Testimonio", type: "item" },
  { title: "Música especial", type: "item" },
  { title: "Momento de niños", type: "item" },
  { title: "Lectura congregacional", type: "item" },
  { title: "Convivio", type: "item" },
  { title: "Anuncio general", type: "announcement" },
  { title: "Próximos eventos", type: "announcement" },
  { title: "Cumpleaños", type: "announcement" },
];

const MAX_SERVICE_WEEKS = 52;
const SERVICES_SNAPSHOT_TTL_MS = 2 * 60 * 1000;
const SERVICES_SNAPSHOT_PREFIX = "tchurch_ios_services_snapshot_v2";

function ServiceListSkeleton() {
  return (
    <div className="space-y-3" aria-label="Cargando servicios" role="status">
      {Array.from({ length: 3 }, (_, index) => (
        <div key={index} className="app-card overflow-hidden p-4">
          <div className="flex items-center gap-3">
            <div className="h-12 w-12 shrink-0 rounded-2xl bg-muted animate-pulse" />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="h-4 w-3/5 rounded-full bg-muted animate-pulse" />
              <div className="h-3 w-2/5 rounded-full bg-muted/80 animate-pulse" />
            </div>
            <div className="h-10 w-10 rounded-xl bg-muted/80 animate-pulse" />
          </div>
        </div>
      ))}
      <span className="sr-only">Cargando la agenda de servicios</span>
    </div>
  );
}

function serviceTypeLabel(type: string) {
  return SERVICE_TYPES.find((serviceType) => serviceType.value === type)?.label || type;
}

function normalizeRole(role?: string | null) {
  return String(role || "").toUpperCase();
}

function getServiceWeeksToCreate(value: string) {
  const parsed = Number.parseInt(value, 10);
  if (Number.isNaN(parsed)) return 1;
  return Math.min(Math.max(parsed, 1), MAX_SERVICE_WEEKS);
}

function isServicePayload(value: unknown): value is ServiceListPayload {
  if (!value || typeof value !== "object") return false;

  const service = value as Partial<Service>;
  return (
    typeof service.id === "string" &&
    typeof service.title === "string" &&
    typeof service.date === "string" &&
    typeof service.type === "string" &&
    typeof service.status === "string"
  );
}

function normalizeServicesPayload(data: unknown): ServiceListPayload[] {
  return Array.isArray(data) ? data.filter(isServicePayload) : [];
}

function serviceSummary(service: ServiceListPayload): Service {
  return {
    id: service.id,
    title: service.title,
    date: service.date,
    type: service.type,
    status: service.status,
    notes: service.notes,
  };
}

function sortServicesLikeApi(services: Service[]) {
  // Keep local edits in the same planning order as the server's initial list.
  const today = new Date().setHours(0, 0, 0, 0);
  return [...services].sort((a, b) => {
    const left = parseServiceDate(a.date)?.getTime() ?? 0;
    const right = parseServiceDate(b.date)?.getTime() ?? 0;
    if ((left >= today) !== (right >= today)) return left >= today ? -1 : 1;
    return (left >= today ? left - right : right - left) || a.id.localeCompare(b.id);
  });
}

function mergeServices(current: Service[], incoming: Service[]) {
  const incomingById = new Map(incoming.map((service) => [service.id, service]));
  const merged = current.map((service) => incomingById.get(service.id) ?? service);

  incoming.forEach((service) => {
    if (!current.some((currentService) => currentService.id === service.id)) {
      merged.push(service);
    }
  });

  return sortServicesLikeApi(merged);
}

function serviceFromPayload(base: Service, payload: ServiceFormPayload) {
  return {
    ...base,
    title: payload.title,
    date: payload.date,
    type: payload.type,
    status: payload.status,
    notes: payload.notes ?? undefined,
  };
}

function readServicesSnapshot(key: string | null): ServicesSnapshot | null {
  if (!isNativeMobileAuth || !key) return null;

  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return null;

    const snapshot = JSON.parse(raw) as ServicesSnapshot;
    if (!snapshot?.savedAt || Date.now() - snapshot.savedAt > SERVICES_SNAPSHOT_TTL_MS) return null;
    if (!Array.isArray(snapshot.services) || !Array.isArray(snapshot.myAssignments)) return null;

    return {
      savedAt: snapshot.savedAt,
      services: normalizeServicesPayload(snapshot.services),
      myAssignments: snapshot.myAssignments,
    };
  } catch {
    return null;
  }
}

function saveServicesSnapshot(key: string, snapshot: Omit<ServicesSnapshot, "savedAt">) {
  if (!isNativeMobileAuth) return;

  try {
    window.sessionStorage.setItem(
      key,
      JSON.stringify({ ...snapshot, savedAt: Date.now() } satisfies ServicesSnapshot),
    );
  } catch {
    // Snapshot restore is only a native perceived-performance hint.
  }
}

export default function Services() {
  const navigate = useNavigate();
  const { selectedChurch } = useChurch();
  const selectedChurchId = selectedChurch?.id ?? null;
  const isAdmin = normalizeRole(selectedChurch?.role) === "ADMIN";
  const { fetchApi } = useApi();
  const { toast } = useToast();
  const [services, setServices] = useState<Service[]>([]);
  const [myAssignments, setMyAssignments] = useState<MyAssignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [preparation, setPreparation] = useState<PreparationFilter>("all");
  const [filterType, setFilterType] = useState<string>("all");

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingService, setEditingService] = useState<Service | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formData, setFormData] = useState({
    title: "",
    date: "",
    type: "Sunday Service",
    status: "confirmed",
    notes: "",
  });
  const [weeksToCreate, setWeeksToCreate] = useState("1");

  const [expandedService, setExpandedService] = useState<string | null>(null);
  const [expandedSongItems, setExpandedSongItems] = useState<Record<string, boolean>>({});
  const [chartSelection, setChartSelection] = useState<{ serviceId: string; itemId: string } | null>(null);
  const [youtubeEditing, setYoutubeEditing] = useState<{ serviceId: string; itemId: string } | null>(null);
  const [youtubeDraft, setYoutubeDraft] = useState("");
  const [savingYoutube, setSavingYoutube] = useState(false);
  const [detailsEditing, setDetailsEditing] = useState<{ serviceId: string; itemId: string } | null>(null);
  const [detailDuration, setDetailDuration] = useState("");
  const [detailTiming, setDetailTiming] = useState("during");
  const [detailNotes, setDetailNotes] = useState<Record<PlanningNoteKey, string>>({
    vocals: "",
    band: "",
    audioVisual: "",
    person: "",
  });
  const [detailMedia, setDetailMedia] = useState({
    mediaProvider: "auto",
    destinationId: "",
    livestreamUrl: "",
    videoUrl: "",
    audioUrl: "",
    thumbnailUrl: "",
    speaker: "",
    scripture: "",
    series: "",
    description: "",
  });
  const [liveDestinations, setLiveDestinations] = useState<LiveDestination[]>([]);
  const selectableLiveDestinations = useMemo(
    () => liveDestinations.filter(isLiveDestinationSelectable),
    [liveDestinations],
  );
  const [savingDetails, setSavingDetails] = useState(false);
  const [serviceItems, setServiceItems] = useState<Record<string, ServiceItem[]>>({});
  const [serviceAssignments, setServiceAssignments] = useState<Record<string, ServiceAssignment[]>>({});
  const [itemsLoading, setItemsLoading] = useState<Record<string, boolean>>({});
  const [draggingItemId, setDraggingItemId] = useState<string | null>(null);
  const [dragOverItemId, setDragOverItemId] = useState<string | null>(null);
  const [dragServiceId, setDragServiceId] = useState<string | null>(null);
  const suppressNextCardClickRef = useRef(false);
  const chartItem = chartSelection
    ? (serviceItems[chartSelection.serviceId] || []).find((item) => item.id === chartSelection.itemId) || null
    : null;
  const youtubeEditingItem = youtubeEditing
    ? (serviceItems[youtubeEditing.serviceId] || []).find((item) => item.id === youtubeEditing.itemId) || null
    : null;
  const [addItemDialogOpen, setAddItemDialogOpen] = useState(false);
  const [assignDialogOpen, setAssignDialogOpen] = useState(false);
  const [selectedServiceId, setSelectedServiceId] = useState<string | null>(null);
  const [newItemType, setNewItemType] = useState<"song" | "template">("template");
  const [songSearch, setSongSearch] = useState("");
  const [songs, setSongs] = useState<SongLike[]>([]);
  const [selectedTemplate, setSelectedTemplate] = useState<typeof TEMPLATE_ITEMS[0] | null>(null);
  const [selectedSongs, setSelectedSongs] = useState<SongLike[]>([]);
  const [itemType, setItemType] = useState<ServiceItem["type"]>("song");
  const [itemTitle, setItemTitle] = useState("");

  const [memberSearch, setMemberSearch] = useState("");
  const [members, setMembers] = useState<Member[]>([]);
  const [selectedMember, setSelectedMember] = useState<Member | null>(null);
  const [selectedPosition, setSelectedPosition] = useState("");
  const [addingCustomPosition, setAddingCustomPosition] = useState(false);
  const assignmentPositionOptions = useMemo(
    () => getAssignmentPositionOptions(selectedServiceId ? serviceAssignments[selectedServiceId] || [] : []),
    [selectedServiceId, serviceAssignments],
  );
  const selectedServiceSongIds = useMemo(
    () => selectedServiceId ? getExistingServiceSongIds(serviceItems[selectedServiceId]) : new Set<string>(),
    [selectedServiceId, serviceItems],
  );

  const applyServicesPayload = useCallback((serviceRows: ServiceListPayload[], assignmentRows: MyAssignment[]) => {
    setServices(serviceRows.map(serviceSummary));
    setMyAssignments(assignmentRows);

    const nextItems: Record<string, ServiceItem[]> = {};
    const nextAssignments: Record<string, ServiceAssignment[]> = {};

    serviceRows.forEach((service) => {
      if (Array.isArray(service.items)) nextItems[service.id] = service.items;
      if (Array.isArray(service.assignments)) nextAssignments[service.id] = service.assignments;
    });

    setServiceItems(nextItems);
    setServiceAssignments(nextAssignments);
  }, []);

  const loadServices = useCallback((options?: { silent?: boolean; preferSnapshot?: boolean }) => {
    const snapshotKey = sessionSnapshotKey(SERVICES_SNAPSHOT_PREFIX, selectedChurchId);
    const snapshot = selectedChurchId && options?.preferSnapshot !== false
      ? readServicesSnapshot(snapshotKey)
      : null;

    if (snapshot && !options?.silent) {
      applyServicesPayload(snapshot.services, snapshot.myAssignments);
      setLoading(false);
    } else if (!options?.silent) {
      setLoading(true);
    }

    Promise.all([
      fetchApi("/services?order=planning", { cache: "no-store" }),
      fetchApi<MyAssignment[]>("/service-assignments/mine", { cache: "no-store" }).catch(() => []),
    ])
      .then(([data, assignments]) => {
        const serviceRows = normalizeServicesPayload(data);
        const assignmentRows = Array.isArray(assignments) ? assignments : [];
        applyServicesPayload(serviceRows, assignmentRows);
        if (selectedChurchId && snapshotKey && snapshotKey === sessionSnapshotKey(SERVICES_SNAPSHOT_PREFIX, selectedChurchId)) {
          saveServicesSnapshot(snapshotKey, {
            services: serviceRows,
            myAssignments: assignmentRows,
          });
        }
      })
      .catch((e) => console.error("No se pudieron cargar los servicios:", e))
      .finally(() => {
        if (!options?.silent) setLoading(false);
      });
  }, [applyServicesPayload, fetchApi, selectedChurchId]);

  useEffect(() => {
    loadServices();
  }, [loadServices]);

  useEffect(() => {
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") {
        loadServices({ silent: true, preferSnapshot: false });
      }
    };

    document.addEventListener("visibilitychange", refreshWhenVisible);
    window.addEventListener("pageshow", refreshWhenVisible);
    return () => {
      document.removeEventListener("visibilitychange", refreshWhenVisible);
      window.removeEventListener("pageshow", refreshWhenVisible);
    };
  }, [loadServices]);

  const loadServiceDetails = useCallback(async (serviceId: string) => {
    if ((serviceItems[serviceId] && serviceAssignments[serviceId]) || itemsLoading[serviceId]) return;

    setItemsLoading((prev) => ({ ...prev, [serviceId]: true }));
    try {
      const serviceRes = await fetchApi(`/services/${serviceId}`, { cache: "no-store" });
      if (serviceRes && typeof serviceRes === 'object') {
        const { items, assignments } = serviceRes as ServiceListPayload;
        if (Array.isArray(items)) setServiceItems((prev) => ({ ...prev, [serviceId]: items }));
        if (Array.isArray(assignments)) setServiceAssignments((prev) => ({ ...prev, [serviceId]: assignments }));
      }
    } catch (e) {
      console.error("No se pudieron cargar los detalles del servicio:", e);
    } finally {
      setItemsLoading((prev) => ({ ...prev, [serviceId]: false }));
    }
  }, [fetchApi, serviceItems, serviceAssignments, itemsLoading]);

  const toggleExpand = async (serviceId: string) => {
    if (expandedService === serviceId) {
      setExpandedService(null);
    } else {
      setExpandedService(serviceId);
      await loadServiceDetails(serviceId);
    }
  };

  const toggleSongItem = (itemId: string) => {
    setExpandedSongItems((prev) => ({ ...prev, [itemId]: !prev[itemId] }));
  };

  const stopInteractiveTap = (event: SyntheticEvent) => {
    event.stopPropagation();
  };

  function openYoutubeEditor(serviceId: string, item: ServiceItem) {
    if (!item.song) return;
    setYoutubeEditing({ serviceId, itemId: item.id });
    setYoutubeDraft(getSongYoutubeDraft(item.song));
  }

  function handleYoutubeDialogOpenChange(open: boolean) {
    if (!open) {
      setYoutubeEditing(null);
      setYoutubeDraft("");
    }
  }

  async function handleSaveSongYoutube(event?: React.FormEvent) {
    event?.preventDefault();
    if (!youtubeEditingItem?.song) return;

    const normalized = normalizeYouTubeUrlInput(youtubeDraft);
    if (normalized.error) {
      toast({ title: normalized.error, variant: "destructive" });
      return;
    }

    const songId = youtubeEditingItem.song.id;
    const notes = buildSongNotesWithYoutubeUrl(youtubeEditingItem.song, normalized.url);

    setSavingYoutube(true);
    try {
      await fetchApi(`/songs/${songId}`, {
        method: "PUT",
        body: JSON.stringify({ notes }),
      });

      setServiceItems((prev) => {
        const next: Record<string, ServiceItem[]> = {};
        for (const [serviceId, items] of Object.entries(prev)) {
          next[serviceId] = updateSongYoutubeUrlInServiceItems(items, songId, normalized.url);
        }
        return next;
      });
      setYoutubeEditing(null);
      setYoutubeDraft("");
      toast({ title: normalized.url ? "Link de YouTube guardado" : "Link de YouTube quitado" });
    } catch (error) {
      console.error("No se pudo guardar el link de YouTube:", error);
      toast({ title: "No se pudo guardar el link de YouTube", variant: "destructive" });
    } finally {
      setSavingYoutube(false);
    }
  }

  const getItemOriginalKey = (item: ServiceItem) => item.song ? getSongDisplayKey(item.song) : null;

  const getItemSavedKey = (item: ServiceItem) => {
    const details = item.details || {};
    const key =
      typeof details.serviceKey === "string" ? details.serviceKey :
      typeof details.selectedKey === "string" ? details.selectedKey :
      typeof details.key === "string" ? details.key :
      null;

    return normalizeKey(key);
  };

  const getItemDisplayKey = (item: ServiceItem) => getItemSavedKey(item) || getItemOriginalKey(item);

  const getPlanningDetails = (item: ServiceItem) => (item.details || {}) as PlanningDetails;

  const getPlanningNotes = (item: ServiceItem) => {
    const notes = getPlanningDetails(item).notes;
    return notes && typeof notes === "object" ? notes as Partial<Record<PlanningNoteKey, string>> : {};
  };

  const getVocalNote = (item: ServiceItem) => getPlanningNotes(item).vocals?.trim() || "";

  const hasPlanningNotes = (item: ServiceItem) => {
    const notes = getPlanningNotes(item);
    return (Object.keys(NOTE_LABELS) as PlanningNoteKey[]).some((key) => Boolean(notes[key]?.trim()));
  };

  const getPlanningNoteEntries = (item: ServiceItem) => {
    const notes = getPlanningNotes(item);
    return (Object.keys(NOTE_LABELS) as PlanningNoteKey[])
      .map((key) => ({ key, label: NOTE_LABELS[key], note: notes[key]?.trim() || "" }))
      .filter((entry) => entry.note);
  };

  const getItemDisplayChordPro = (item: ServiceItem) => {
    if (!item.song) return null;
    const chordPro = getSongChordPro(item.song);
    if (!chordPro) return null;

    const originalKey = getItemOriginalKey(item);
    const displayKey = getItemDisplayKey(item);
    if (!originalKey || !displayKey || originalKey === displayKey) return chordPro;

    return transposeChordPro(chordPro, originalKey, displayKey);
  };

  async function handleSaveItemKey(serviceId: string, item: ServiceItem, key: string) {
    const nextDetails = { ...(item.details || {}), serviceKey: key };
    setServiceItems((prev) => ({
      ...prev,
      [serviceId]: (prev[serviceId] || []).map((serviceItem) =>
        serviceItem.id === item.id ? { ...serviceItem, details: nextDetails } : serviceItem
      ),
    }));

    try {
      await fetchApi(`/service-items/${item.id}`, {
        method: "PUT",
        body: JSON.stringify({ details: nextDetails }),
      });
    } catch (error) {
      console.error("No se pudo guardar el tono:", error);
      toast({ title: "No se pudo guardar el tono", variant: "destructive" });
    }
  }

  const isEditingItemDetails = (serviceId: string, itemId: string) =>
    detailsEditing?.serviceId === serviceId && detailsEditing.itemId === itemId;

  function startItemDetails(serviceId: string, item: ServiceItem) {
    if (isEditingItemDetails(serviceId, item.id)) {
      setDetailsEditing(null);
      return;
    }

    const details = getPlanningDetails(item);
    const notes = getPlanningNotes(item);
    setDetailsEditing({ serviceId, itemId: item.id });
    setDetailDuration(item.duration ? String(item.duration) : "");
    setDetailTiming(typeof details.timing === "string" ? details.timing : "during");
    setDetailNotes({
      vocals: notes.vocals || "",
      band: notes.band || "",
      audioVisual: notes.audioVisual || "",
      person: notes.person || "",
    });
    setDetailMedia({
      mediaProvider: typeof details.mediaProvider === "string" ? details.mediaProvider : typeof details.provider === "string" ? details.provider : "auto",
      destinationId: typeof details.destinationId === "string" ? details.destinationId : typeof details.liveDestinationId === "string" ? details.liveDestinationId : "",
      livestreamUrl: typeof details.livestreamUrl === "string" ? details.livestreamUrl : typeof details.liveUrl === "string" ? details.liveUrl : "",
      videoUrl: typeof details.videoUrl === "string" ? details.videoUrl : typeof details.youtubeUrl === "string" ? details.youtubeUrl : "",
      audioUrl: typeof details.audioUrl === "string" ? details.audioUrl : "",
      thumbnailUrl: typeof details.thumbnailUrl === "string" ? details.thumbnailUrl : typeof details.imageUrl === "string" ? details.imageUrl : "",
      speaker: typeof details.speaker === "string" ? details.speaker : typeof details.preacher === "string" ? details.preacher : "",
      scripture: typeof details.scripture === "string" ? details.scripture : typeof details.scriptureRef === "string" ? details.scriptureRef : "",
      series: typeof details.series === "string" ? details.series : typeof details.seriesTitle === "string" ? details.seriesTitle : "",
      description: typeof details.description === "string" ? details.description : typeof details.summary === "string" ? details.summary : "",
    });
  }

  async function saveItemDetails(serviceId: string, item: ServiceItem) {
    const duration = detailDuration ? Number(detailDuration) : null;
    if (duration !== null && Number.isNaN(duration)) {
      toast({ title: "La duración debe ser un número", variant: "destructive" });
      return;
    }

    const nextDetails: PlanningDetails = {
      ...(item.details || {}),
      timing: detailTiming,
      notes: {
        vocals: detailNotes.vocals.trim(),
        band: detailNotes.band.trim(),
        audioVisual: detailNotes.audioVisual.trim(),
        person: detailNotes.person.trim(),
      },
      mediaProvider: detailMedia.mediaProvider === "auto" ? undefined : detailMedia.mediaProvider,
      destinationId: detailMedia.destinationId.trim() || undefined,
      liveDestinationId: detailMedia.destinationId.trim() || undefined,
      livestreamUrl: detailMedia.livestreamUrl.trim() || undefined,
      videoUrl: detailMedia.videoUrl.trim() || undefined,
      audioUrl: detailMedia.audioUrl.trim() || undefined,
      thumbnailUrl: detailMedia.thumbnailUrl.trim() || undefined,
      speaker: detailMedia.speaker.trim() || undefined,
      scripture: detailMedia.scripture.trim() || undefined,
      series: detailMedia.series.trim() || undefined,
      description: detailMedia.description.trim() || undefined,
    };

    setSavingDetails(true);
    try {
      await fetchApi(`/service-items/${item.id}`, {
        method: "PUT",
        body: JSON.stringify({ duration, details: nextDetails }),
      });

      setServiceItems((prev) => ({
        ...prev,
        [serviceId]: (prev[serviceId] || []).map((serviceItem) =>
          serviceItem.id === item.id ? { ...serviceItem, duration: duration ?? undefined, details: nextDetails } : serviceItem
        ),
      }));
      setDetailsEditing(null);
      toast({ title: "Detalles guardados" });
    } catch (error) {
      console.error("No se pudieron guardar los detalles:", error);
      toast({ title: "No se pudieron guardar los detalles", variant: "destructive" });
    } finally {
      setSavingDetails(false);
    }
  }

  async function handleGenerateServicePdf(service: Service) {
    const items = (serviceItems[service.id] || [])
      .filter((item) => isSongItemType(item.type) && item.song && getItemDisplayChordPro(item))
      .map((item) => ({
        title: item.song?.title || item.title,
        artist: item.song?.author || null,
        key: getItemDisplayKey(item),
        chordPro: getItemDisplayChordPro(item) || "",
      }));

    if (items.length === 0) {
      toast({ title: "Este servicio no tiene canciones con acordes todavía.", variant: "destructive" });
      return;
    }

    try {
      const { generateServiceChordChartsPdf } = await import("@/lib/chordChartPdf");
      await generateServiceChordChartsPdf({
        serviceTitle: service.title,
        serviceDate: service.date,
        items,
      });
    } catch (error) {
      console.error("No se pudo crear el PDF del servicio:", error);
      toast({ title: "No se pudo crear el PDF del servicio", variant: "destructive" });
    }
  }

  const isPlanner = ["ADMIN", "PLANNER"].includes(normalizeRole(selectedChurch?.role));
  useEffect(() => {
    let cancelled = false;

    setLiveDestinations([]);

    if (!isPlanner || !selectedChurchId) {
      return () => {
        cancelled = true;
      };
    }

    fetchApi<{ destinations?: LiveDestination[] }>("/live-destinations")
      .then((data) => {
        if (!cancelled) setLiveDestinations(Array.isArray(data.destinations) ? data.destinations : []);
      })
      .catch((error) => {
        if (!cancelled) setLiveDestinations([]);
        if (!isMediaEndpointUnavailableError(error)) {
          console.warn("No se pudieron cargar destinos de transmisión:", error);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [fetchApi, isPlanner, selectedChurchId]);

  const rolesByService = useMemo(() => {
    const grouped = new Map<string, MyAssignment[]>();
    for (const assignment of myAssignments) {
      const id = assignment.serviceId || assignment.service?.id;
      if (!id) continue;
      if (!grouped.has(id)) grouped.set(id, []);
      grouped.get(id)!.push(assignment);
    }
    return grouped;
  }, [myAssignments]);

  const visibleServices = services.filter(s => isPlanner ||
    rolesByService.get(s.id)?.some(role => getAssignmentResponseStatus(role) !== "declined"));
  const filteredServices = visibleServices.filter(s => {
    if (filterType !== "all" && s.type !== filterType) return false;
    const plan = { ...s, items: serviceItems[s.id], assignments: serviceAssignments[s.id] };
    return matchesPreparation(plan, preparation) && matchesServiceSearch(plan, search);
  });

  const openNewDialog = () => {
    setEditingService(null);
    setFormData({ title: "", date: "", type: "Sunday Service", status: "confirmed", notes: "" });
    setWeeksToCreate("1");
    setDialogOpen(true);
  };

  const openEditDialog = (service: Service) => {
    setEditingService(service);
    setFormData({
      title: service.title,
      date: getServiceDateInputValue(service.date),
      type: service.type,
      status: service.status === "completed" ? "completed" : "confirmed",
      notes: service.notes || "",
    });
    setWeeksToCreate("1");
    setDialogOpen(true);
  };

  const handleSubmit = async () => {
    if (!formData.title.trim() || !formData.date) return;

    setSubmitting(true);
    try {
      const baseDate = toServiceApiDateValue(formData.date);
      if (!baseDate) {
        toast({ title: "Selecciona una fecha válida", variant: "destructive" });
        return;
      }

      const buildPayload = (serviceDate: string): ServiceFormPayload => ({
        title: formData.title.trim(),
        date: serviceDate,
        type: formData.type,
        status: formData.status === "completed" ? "completed" : "confirmed",
        notes: formData.notes || null,
      });

      if (editingService) {
        const payload = buildPayload(baseDate);
        const updated = await fetchApi<Service>(`/services/${editingService.id}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
        const nextService = isServicePayload(updated) ? serviceSummary(updated) : serviceFromPayload(editingService, payload);
        setServices((prev) => mergeServices(prev, [nextService]));
        toast({ title: "Servicio actualizado" });
      } else {
        const serviceWeeks = getServiceWeeksToCreate(weeksToCreate);
        const serviceDates = Array.from({ length: serviceWeeks }, (_, index) =>
          addWeeksToServiceDateValue(baseDate, index)
        );

        if (serviceDates.some((serviceDate) => !serviceDate)) {
          toast({ title: "Selecciona una fecha válida", variant: "destructive" });
          return;
        }

        const createdServices: Service[] = [];
        for (const serviceDate of serviceDates) {
          const created = await fetchApi<Service>("/services", {
            method: "POST",
            body: JSON.stringify(buildPayload(serviceDate)),
          });
          if (isServicePayload(created)) {
            createdServices.push(serviceSummary(created));
          }
        }

        if (createdServices.length > 0) {
          setServices((prev) => mergeServices(prev, createdServices));
        }
        toast({ title: serviceWeeks === 1 ? "Servicio creado" : `${serviceWeeks} servicios creados` });
      }
      setDialogOpen(false);
      loadServices({ silent: true, preferSnapshot: false });
    } catch (e) {
      toast({ title: e instanceof Error ? e.message : "No se pudo guardar el servicio", variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteId) return;

    try {
      await fetchApi(`/services/${deleteId}`, { method: "DELETE" });
      toast({ title: "Servicio eliminado" });
      const deletedServiceId = deleteId;
      setDeleteId(null);
      setServices((prev) => prev.filter((service) => service.id !== deletedServiceId));
      setServiceItems((prev) => {
        const next = { ...prev };
        delete next[deletedServiceId];
        return next;
      });
      setServiceAssignments((prev) => {
        const next = { ...prev };
        delete next[deletedServiceId];
        return next;
      });
      loadServices({ silent: true, preferSnapshot: false });
    } catch (e) {
      toast({ title: "No se pudo eliminar el servicio", variant: "destructive" });
    }
  };

  const openAddItemDialog = (serviceId: string) => {
    setSelectedServiceId(serviceId);
    setNewItemType("template");
    setSongSearch("");
    setSongs([]);
    setSelectedTemplate(null);
    setSelectedSongs([]);
    setItemType("song");
    setItemTitle("");
    setAddItemDialogOpen(true);
  };

  const searchSongs = useCallback(async (query: string) => {
    const trimmedQuery = query.trim();
    if (!selectedServiceId) {
      setSongs([]);
      return;
    }

    try {
      if (trimmedQuery.length < 2) {
        try {
          const recommended = await fetchApi(
            `/songs/recommendations?serviceId=${encodeURIComponent(selectedServiceId)}&limit=12`,
          );
          setSongs(
            filterExistingSongRecommendations(
              normalizeSongRecommendationResponse<SongLike>(recommended),
              selectedServiceSongIds,
            ).slice(0, 12),
          );
          return;
        } catch (error) {
          console.warn("No se pudieron cargar recomendaciones de canciones:", error);
        }
      }

      const params = new URLSearchParams({
        limit: trimmedQuery.length >= 2 ? "30" : "20",
        sort: "lastUsed",
      });
      if (trimmedQuery.length >= 2) params.set("q", trimmedQuery);
      const data = await fetchApi(`/songs?${params.toString()}`);
      const candidates = normalizeSongRecommendationResponse<SongLike>(data);
      setSongs(filterExistingSongRecommendations(sortSongsByLastUsedDesc(candidates), selectedServiceSongIds).slice(0, 12));
    } catch (e) {
      console.error("No se pudieron buscar canciones:", e);
      setSongs([]);
    }
  }, [fetchApi, selectedServiceId, selectedServiceSongIds]);

  useEffect(() => {
    if (!addItemDialogOpen || newItemType !== "song") {
      setSongs([]);
      return;
    }

    const timer = window.setTimeout(() => {
      void searchSongs(songSearch);
    }, songSearch.trim().length >= 2 ? 250 : 0);

    return () => window.clearTimeout(timer);
  }, [addItemDialogOpen, newItemType, songSearch, searchSongs]);

  const handleAddItem = async () => {
    if (!selectedServiceId) return;

    const existingItems = serviceItems[selectedServiceId] || [];
    const position = existingItems.length;

    if (newItemType === "song") {
      if (selectedSongs.length === 0) {
        toast({ title: "Selecciona al menos una canción", variant: "destructive" });
        return;
      }

      try {
        await Promise.all(selectedSongs.map((song, index) =>
          fetchApi("/service-items", {
            method: "POST",
            body: JSON.stringify({
              serviceId: selectedServiceId,
              title: song.title,
              songId: song.id,
              type: "song",
              position: position + index,
              duration: null,
              details: {},
            }),
          })
        ));
        toast({ title: `${selectedSongs.length} canción${selectedSongs.length === 1 ? "" : "es"} agregada${selectedSongs.length === 1 ? "" : "s"}` });
        setAddItemDialogOpen(false);

        const serviceRes = await fetchApi(`/services/${selectedServiceId}`, { cache: "no-store" });
        if (serviceRes && typeof serviceRes === 'object') {
          const items = (serviceRes as Record<string, unknown>).items || [];
          setServiceItems((prev) => ({ ...prev, [selectedServiceId]: Array.isArray(items) ? items as ServiceItem[] : [] }));
        }
      } catch (e) {
        toast({ title: "No se pudieron agregar las canciones", variant: "destructive" });
      }
      return;
    }

    let title = itemTitle;
    let type = itemType;

    if (newItemType === "template" && selectedTemplate) {
      title = selectedTemplate.title;
      type = selectedTemplate.type as ServiceItem["type"];
    }

    if (!title.trim()) {
      toast({ title: "Selecciona o escribe un título", variant: "destructive" });
      return;
    }

    try {
      await fetchApi("/service-items", {
        method: "POST",
        body: JSON.stringify({
          serviceId: selectedServiceId,
          title,
          songId: null,
          type,
          position,
          duration: null,
          details: {},
        }),
      });
      toast({ title: "Elemento agregado" });
      setAddItemDialogOpen(false);

      const serviceRes = await fetchApi(`/services/${selectedServiceId}`, { cache: "no-store" });
      if (serviceRes && typeof serviceRes === 'object') {
        const items = (serviceRes as Record<string, unknown>).items || [];
        setServiceItems((prev) => ({ ...prev, [selectedServiceId]: Array.isArray(items) ? items as ServiceItem[] : [] }));
      }
    } catch (e) {
      toast({ title: "No se pudo agregar el elemento", variant: "destructive" });
    }
  };

  const toggleSelectedSong = (song: SongLike) => {
    setSelectedSongs((current) =>
      current.some((selected) => selected.id === song.id)
        ? current.filter((selected) => selected.id !== song.id)
        : [...current, song]
    );
  };

  const handleDeleteItem = async (serviceId: string, itemId: string) => {
    try {
      await fetchApi(`/service-items/${itemId}`, { method: "DELETE" });
      setServiceItems((prev) => ({
        ...prev,
        [serviceId]: (prev[serviceId] || []).filter((i) => i.id !== itemId),
      }));
      toast({ title: "Elemento eliminado" });
    } catch (e) {
      toast({ title: "No se pudo eliminar el elemento", variant: "destructive" });
    }
  };

  const handleDragStart = (e: React.DragEvent, serviceId: string, itemId: string) => {
    e.dataTransfer.effectAllowed = "move";
    suppressNextCardClickRef.current = true;
    setDraggingItemId(itemId);
    setDragServiceId(serviceId);
  };

  const handleDragOver = (e: React.DragEvent, itemId: string) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (dragOverItemId !== itemId) {
      setDragOverItemId(itemId);
    }
  };

  const persistItemOrder = async (targetServiceId: string, newItems: ServiceItem[], previousItems: ServiceItem[]) => {
    setServiceItems((prev) => ({ ...prev, [targetServiceId]: newItems }));

    const updates = newItems.map((item, idx) => ({
      id: item.id,
      position: idx,
    }));

    try {
      await fetchApi("/service-items/reorder", {
        method: "PATCH",
        body: JSON.stringify({ items: updates }),
      });
    } catch (e) {
      toast({ title: "No se pudo reordenar", variant: "destructive" });
      setServiceItems((prev) => ({ ...prev, [targetServiceId]: previousItems }));
    }
  };

  const reorderItem = async (targetServiceId: string, draggedItemId: string, targetItemId: string) => {
    if (draggedItemId === targetItemId) return;

    const items = serviceItems[targetServiceId] || [];
    const draggingIndex = items.findIndex((i) => i.id === draggedItemId);
    const targetIndex = items.findIndex((i) => i.id === targetItemId);

    if (draggingIndex === -1 || targetIndex === -1) return;

    const newItems = [...items];
    const [draggedItem] = newItems.splice(draggingIndex, 1);
    newItems.splice(targetIndex, 0, draggedItem);
    await persistItemOrder(targetServiceId, newItems, items);
  };

  const handleDrop = async (e: React.DragEvent, targetServiceId: string, targetItemId: string) => {
    e.preventDefault();
    if (!draggingItemId || !dragServiceId || draggingItemId === targetItemId) {
      setDraggingItemId(null);
      setDragOverItemId(null);
      setDragServiceId(null);
      return;
    }

    await reorderItem(targetServiceId, draggingItemId, targetItemId);

    setDraggingItemId(null);
    setDragOverItemId(null);
    setDragServiceId(null);
  };

  const handleDragEnd = () => {
    setDraggingItemId(null);
    setDragOverItemId(null);
    setDragServiceId(null);
    window.setTimeout(() => {
      suppressNextCardClickRef.current = false;
    }, 0);
  };

  const handleMoveItem = async (serviceId: string, itemId: string, direction: "up" | "down") => {
    const items = serviceItems[serviceId] || [];
    const itemIndex = items.findIndex((i) => i.id === itemId);
    if (itemIndex === -1) return;

    const newIndex = direction === "up" ? itemIndex - 1 : itemIndex + 1;
    if (newIndex < 0 || newIndex >= items.length) return;

    const newItems = [...items];
    [newItems[itemIndex], newItems[newIndex]] = [newItems[newIndex], newItems[itemIndex]];

    await persistItemOrder(serviceId, newItems, items);
  };

  const handlePointerMove = (event: PointerEvent<Element>) => {
    if (!draggingItemId || !dragServiceId) return;
    event.preventDefault();
    const target = document
      .elementFromPoint(event.clientX, event.clientY)
      ?.closest<HTMLElement>("[data-service-item-id]");
    const targetItemId = target?.dataset.serviceItemId;
    if (targetItemId && target.dataset.serviceId === dragServiceId) {
      setDragOverItemId(targetItemId);
    }
  };

  const handlePointerUp = async (event: PointerEvent<Element>) => {
    event.preventDefault();
    event.stopPropagation();
    suppressNextCardClickRef.current = true;
    if (draggingItemId && dragOverItemId && dragServiceId) {
      await reorderItem(dragServiceId, draggingItemId, dragOverItemId);
    }
    setDraggingItemId(null);
    setDragOverItemId(null);
    setDragServiceId(null);
    window.setTimeout(() => {
      suppressNextCardClickRef.current = false;
    }, 0);
  };

  const openAssignDialog = (serviceId: string) => {
    setSelectedServiceId(serviceId);
    setMemberSearch("");
    setMembers([]);
    setSelectedMember(null);
    setSelectedPosition("");
    setAddingCustomPosition(false);
    setAssignDialogOpen(true);
  };

  const searchMembers = async (query: string) => {
    if (!query.trim()) {
      setMembers([]);
      return;
    }
    try {
      const data = await fetchApi(`/members?search=${encodeURIComponent(query)}`);
      setMembers(Array.isArray(data) ? data.slice(0, 10) : []);
    } catch (e) {
      console.error("No se pudieron buscar miembros:", e);
    }
  };

  const handleAssignMember = async () => {
    const position = selectedPosition.trim();
    if (!selectedServiceId || !selectedMember || !position) {
      toast({ title: !selectedMember ? "Selecciona un miembro" : "Selecciona o agrega una posición", variant: "destructive" });
      return;
    }

    const assignmentPayload = {
      serviceId: selectedServiceId,
      userId: selectedMember.id,
      position,
    };
    const submitAssignment = (overrideBlock = false) => fetchApi("/service-assignments", {
        method: "POST",
        body: JSON.stringify({
          ...assignmentPayload,
          ...(overrideBlock ? { overrideBlock: true } : {}),
        }),
      });
    const refreshSelectedServiceAssignments = async () => {
      const serviceRes = await fetchApi(`/services/${selectedServiceId}`, { cache: "no-store" });
      if (serviceRes && typeof serviceRes === 'object') {
        const assignments = (serviceRes as Record<string, unknown>).assignments || [];
        setServiceAssignments((prev) => ({ ...prev, [selectedServiceId]: Array.isArray(assignments) ? assignments as ServiceAssignment[] : [] }));
      }
    };
    const finishAssignment = async () => {
      toast({ title: "Miembro asignado" });
      setAssignDialogOpen(false);
      setSelectedPosition("");
      setAddingCustomPosition(false);
      await refreshSelectedServiceAssignments();
    };

    try {
      await submitAssignment();
      await finishAssignment();
    } catch (e: unknown) {
      let error = e as { blocked?: boolean; message?: string };
      if (error?.blocked) {
        const serviceDate = services.find((service) => service.id === selectedServiceId)?.date;
        const blockouts = serviceDate
          ? await fetchApi<ServiceBlockoutLike[]>(`/blockouts?userId=${selectedMember.id}`).catch(() => null)
          : null;

        if (serviceDate && Array.isArray(blockouts) && !hasLocalServiceBlockoutConflict(serviceDate, blockouts)) {
          try {
            await submitAssignment(true);
            await finishAssignment();
            return;
          } catch (retryError: unknown) {
            error = retryError as { blocked?: boolean; message?: string };
          }
        }

        if (error?.blocked) {
          toast({ title: "El miembro no está disponible en esa fecha", variant: "destructive" });
          return;
        }
      }

      toast({ title: error?.message || "No se pudo asignar el miembro", variant: "destructive" });
    }
  };

  const handleToggleAssignment = async (serviceId: string, assignment: ServiceAssignment) => {
    try {
      await fetchApi(`/service-assignments/${assignment.id}`, {
        method: "PUT",
        body: JSON.stringify({ confirmed: !assignment.confirmed }),
      });
      setServiceAssignments((prev) => ({
        ...prev,
        [serviceId]: (prev[serviceId] || []).map((a) =>
          a.id === assignment.id ? { ...a, confirmed: !a.confirmed, responseStatus: a.confirmed ? "pending" : "accepted" } : a
        ),
      }));
      setMyAssignments(prev => prev.map(a => a.id === assignment.id
        ? { ...a, confirmed: !assignment.confirmed, responseStatus: assignment.confirmed ? "pending" : "accepted" }
        : a));
    } catch (e) {
      toast({ title: e instanceof Error ? e.message : "No se pudo actualizar la asignación", variant: "destructive" });
    }
  };

  const handleRemoveAssignment = async (serviceId: string, assignmentId: string) => {
    try {
      await fetchApi(`/service-assignments/${assignmentId}`, { method: "DELETE" });
      setServiceAssignments((prev) => ({
        ...prev,
        [serviceId]: (prev[serviceId] || []).filter((a) => a.id !== assignmentId),
      }));
      setMyAssignments(prev => prev.filter(a => a.id !== assignmentId));
      toast({ title: "Asignación eliminada" });
    } catch (e) {
      toast({ title: e instanceof Error ? e.message : "No se pudo eliminar la asignación", variant: "destructive" });
    }
  };

  const getItemIcon = (type: string) => {
    const itemType = ITEM_TYPES.find((t) => t.value === type);
    const Icon = itemType?.icon || FileText;
    return <Icon className="w-4 h-4" />;
  };

  const serviceWeeks = editingService ? 1 : getServiceWeeksToCreate(weeksToCreate);
  const submitLabel = editingService ? "Actualizar" : serviceWeeks === 1 ? "Crear servicio" : `Crear ${serviceWeeks} servicios`;
  const submittingLabel = editingService ? "Guardando..." : serviceWeeks === 1 ? "Creando..." : "Creando servicios...";
  const servicePreviewDates =
    !editingService && formData.date && serviceWeeks > 1
      ? Array.from({ length: serviceWeeks }, (_, index) => addWeeksToServiceDateValue(formData.date, index)).filter(Boolean)
      : [];

  return (
    <div className="mobile-page space-y-5">
      <div className="service-page-hero overflow-hidden p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="mobile-section-title">Planificación</p>
            <h1 className="mt-1 text-2xl font-black tracking-tight text-zinc-950 sm:text-3xl">Servicios</h1>
            <p className="mt-1 text-sm text-muted-foreground">Organiza el flujo, canciones y equipo de cada reunión.</p>
          </div>
          <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
            {isNativeMobileAuth && <Button type="button" size="sm" variant="outline" onClick={() => navigate("/app/studio-stage")} className="h-11 rounded-2xl px-3 shadow-sm">
              <Radio className="mr-1 h-4 w-4" /> Stage LAN
            </Button>}
            {isNativeMobileAuth && <Button type="button" size="sm" variant="outline" onClick={() => navigate("/app/studio-production")} className="h-11 rounded-2xl px-3 shadow-sm">
              <Gamepad2 className="mr-1 h-4 w-4" /> Control LAN
            </Button>}
            {isPlanner && <Button size="sm" onClick={openNewDialog} className="h-11 rounded-2xl px-4 shadow-sm">
              <Plus className="mr-1 h-4 w-4" /> Nuevo
            </Button>}
          </div>
        </div>
        <p className="mt-3 text-xs font-semibold text-muted-foreground">
          {filteredServices.length} de {visibleServices.length} {visibleServices.length === 1 ? "servicio" : "servicios"}
        </p>
      </div>

      <OfflineServiceLibrary />

      <div className="service-toolbar grid grid-cols-2 gap-2 lg:grid-cols-[minmax(0,1fr)_180px_180px]">
        <div className="col-span-2 min-w-0 lg:col-span-1">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              aria-label="Buscar servicios"
              placeholder="Servicio, persona, rol o canción"
              className="h-[44px] rounded-xl border-zinc-200 bg-white pl-9 pr-10 shadow-none"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button
                type="button"
                className="absolute right-1 top-1/2 flex h-[44px] w-[44px] -translate-y-1/2 items-center justify-center rounded-xl text-zinc-600 transition-transform hover:bg-zinc-100 hover:text-zinc-900 active:scale-95 motion-reduce:transition-none motion-reduce:active:scale-100"
                onClick={() => setSearch("")}
                aria-label="Limpiar búsqueda"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
        <Select value={filterType} onValueChange={setFilterType}>
          <SelectTrigger aria-label="Filtrar por tipo" className="h-[44px] rounded-xl border-zinc-200 bg-white shadow-none">
            <SelectValue placeholder="Tipo" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos los tipos</SelectItem>
            {SERVICE_TYPES.map((t) => (
              <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={preparation} onValueChange={value => setPreparation(value as PreparationFilter)}>
          <SelectTrigger aria-label="Filtrar por preparación" className="h-[44px] rounded-xl border-zinc-200 bg-white shadow-none">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Preparación</SelectItem>
            <SelectItem value="no-team">Sin equipo</SelectItem>
            <SelectItem value="no-songs">Sin canciones</SelectItem>
            <SelectItem value="pending">Pendientes</SelectItem>
            <SelectItem value="declined">Con rechazos</SelectItem>
            <SelectItem value="ready">Listos</SelectItem>
          </SelectContent>
        </Select>
        {(preparation !== "all" || filterType !== "all" || search) && (
          <Button variant="ghost" className="col-span-full h-[44px] justify-self-end text-primary"
            onClick={() => { setSearch(""); setFilterType("all"); setPreparation("all"); }}>
            Limpiar filtros
          </Button>
        )}
      </div>

      <Dialog open={Boolean(chartItem)} onOpenChange={(open) => { if (!open) setChartSelection(null); }}>
        <DialogContent className="flex h-[100svh] max-h-[100svh] w-screen max-w-none flex-col gap-0 overflow-hidden rounded-none border-0 p-0 sm:h-[92vh] sm:max-w-5xl sm:rounded-[2rem] sm:border">
          {chartItem?.song && (
            <>
              <DialogHeader className="border-b border-zinc-100 px-3 py-2 text-left sm:px-4 sm:py-3">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <DialogTitle className="line-clamp-1 text-base font-black leading-tight text-zinc-950 sm:text-lg">
                      {chartItem.song.title}
                    </DialogTitle>
                    <div className="flex flex-wrap gap-1 pt-0.5 text-[11px] text-zinc-500 sm:gap-1.5 sm:text-xs">
                      {chartItem.song.author && <span>{chartItem.song.author}</span>}
                      {chartItem.song.author && getItemDisplayKey(chartItem) && <span aria-hidden="true">·</span>}
                      {getItemDisplayKey(chartItem) && <span>Tono {getItemDisplayKey(chartItem)}</span>}
                    </div>
                  </div>
                  <DialogClose asChild>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-10 shrink-0 rounded-2xl px-3"
                      aria-label="Cerrar acordes"
                    >
                      <X className="h-4 w-4 sm:mr-1" />
                      <span className="hidden sm:inline">Cerrar</span>
                    </Button>
                  </DialogClose>
                </div>
              </DialogHeader>
              <div className="min-h-0 flex-1 overflow-auto bg-zinc-50 p-1 sm:p-4">
                {getVocalNote(chartItem) && (
                  <div className="mb-2 rounded-2xl border border-primary/10 bg-white p-3 shadow-sm">
                    <p className="text-sm font-semibold leading-5 text-primary">Canta: {getVocalNote(chartItem)}</p>
                  </div>
                )}
                <ChordProPreview
                  value={getSongChordPro(chartItem.song)}
                  originalKey={getItemOriginalKey(chartItem)}
                  selectedKey={getItemDisplayKey(chartItem)}
                  onSelectedKeyChange={(key) => {
                    if (chartSelection) void handleSaveItemKey(chartSelection.serviceId, chartItem, key);
                  }}
                  title={chartItem.song.title}
                  artist={chartItem.song.author}
                  emptyText="Esta canción todavía no tiene acordes guardados."
                  fullHeight
                />
              </div>
              <div className="shrink-0 border-t border-zinc-100 bg-white/95 p-3 backdrop-blur">
                <DialogClose asChild>
                  <Button type="button" className="h-11 w-full rounded-2xl sm:ml-auto sm:w-auto">
                    Cerrar acordes
                  </Button>
                </DialogClose>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(youtubeEditingItem)} onOpenChange={handleYoutubeDialogOpenChange}>
        <DialogContent className="top-auto bottom-0 max-w-none translate-y-0 gap-0 rounded-t-3xl p-0 sm:bottom-auto sm:top-[50%] sm:max-w-md sm:translate-y-[-50%] sm:rounded-2xl">
          {youtubeEditingItem?.song && (
            <>
              <DialogHeader className="border-b border-zinc-100 px-5 pb-4 pt-5 text-left">
                <DialogTitle>{getSongYoutubeUrl(youtubeEditingItem.song) ? "Editar YouTube" : "Agregar YouTube"}</DialogTitle>
              </DialogHeader>
              <form onSubmit={handleSaveSongYoutube} className="space-y-4 p-4 sm:p-5">
                <div className="rounded-2xl bg-zinc-50 px-3 py-2">
                  <p className="line-clamp-1 text-sm font-bold text-zinc-950">{youtubeEditingItem.song.title}</p>
                  {youtubeEditingItem.song.author && (
                    <p className="line-clamp-1 text-xs text-zinc-500">{youtubeEditingItem.song.author}</p>
                  )}
                </div>

                {getSongYoutubeUrl(youtubeEditingItem.song) && (
                  <Button asChild type="button" variant="outline" className="h-11 w-full rounded-2xl">
                    <a href={getSongYoutubeUrl(youtubeEditingItem.song) || "#"} target="_blank" rel="noreferrer">
                      <PlayCircle className="h-4 w-4" />
                      Abrir link actual
                    </a>
                  </Button>
                )}

                <div className="space-y-2">
                  <Label htmlFor="services-song-youtube-url">Link de YouTube</Label>
                  <Input
                    id="services-song-youtube-url"
                    type="url"
                    inputMode="url"
                    autoFocus
                    value={youtubeDraft}
                    onChange={(event) => setYoutubeDraft(event.target.value)}
                    placeholder="https://youtube.com/watch?v=..."
                    className="h-11 rounded-2xl"
                    disabled={savingYoutube}
                  />
                  <p className="text-xs leading-5 text-zinc-500">Déjalo vacío para quitar el link guardado.</p>
                </div>

                <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  <Button
                    type="button"
                    variant="outline"
                    className="h-11 rounded-2xl"
                    onClick={() => handleYoutubeDialogOpenChange(false)}
                    disabled={savingYoutube}
                  >
                    Cancelar
                  </Button>
                  <Button type="submit" className="h-11 rounded-2xl" disabled={savingYoutube}>
                    {savingYoutube ? <Loader2 className="h-4 w-4 animate-spin" /> : "Guardar"}
                  </Button>
                </div>
              </form>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogTrigger />
        <DialogContent className="max-h-[calc(100svh-2rem)] overflow-y-auto sm:max-w-xl md:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {editingService ? "Editar servicio" : "Nuevo servicio"}
            </DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="service-title">Título</Label>
              <Input
                id="service-title"
                placeholder="Título del servicio"
                value={formData.title}
                onChange={(e) =>
                  setFormData({ ...formData, title: e.target.value })
                }
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="service-date">Fecha</Label>
              <Input
                id="service-date"
                type="date"
                value={formData.date}
                onChange={(e) =>
                  setFormData({ ...formData, date: e.target.value })
                }
              />
            </div>
            {!editingService && (
              <div className="space-y-2">
                <Label htmlFor="service-weeks">Semanas a crear</Label>
                <Input
                  id="service-weeks"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={MAX_SERVICE_WEEKS}
                  value={weeksToCreate}
                  onChange={(e) => setWeeksToCreate(e.target.value)}
                  onBlur={() => setWeeksToCreate(String(serviceWeeks))}
                />
                {servicePreviewDates.length > 0 && (
                  <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm text-zinc-600">
                    <span className="font-medium text-zinc-900">Primeras fechas:</span>{" "}
                    {servicePreviewDates.slice(0, 3).map((date) =>
                      formatServiceDate(date, "es-US", { month: "short", day: "numeric" })
                    ).join(", ")}
                    {servicePreviewDates.length > 3 && ` y ${servicePreviewDates.length - 3} más`}
                  </div>
                )}
              </div>
            )}
            <div className="space-y-2">
              <Label>Tipo</Label>
              <Select
                value={formData.type}
                onValueChange={(v) =>
                  setFormData({ ...formData, type: v })
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Selecciona el tipo" />
                </SelectTrigger>
                <SelectContent>
                  {SERVICE_TYPES.map((t) => (
                    <SelectItem key={t.value} value={t.value}>
                      {t.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="service-notes">Notas</Label>
              <Textarea
                id="service-notes"
                placeholder="Notas (opcional)"
                value={formData.notes}
                onChange={(e) =>
                  setFormData({ ...formData, notes: e.target.value })
                }
                rows={3}
              />
            </div>
            <div className="flex gap-2 md:col-span-2">
              <Button onClick={handleSubmit} disabled={submitting}>
                {submitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {submitting ? submittingLabel : submitLabel}
              </Button>
              <Button
                variant="outline"
                onClick={() => setDialogOpen(false)}
              >
                Cancelar
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteId} onOpenChange={() => setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Eliminar servicio</AlertDialogTitle>
            <AlertDialogDescription>
              ¿Seguro que quieres eliminar este servicio? Esta acción no se puede deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setDeleteId(null)}>
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete}>
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={addItemDialogOpen} onOpenChange={setAddItemDialogOpen}>
        <DialogContent className="top-auto bottom-0 max-w-none translate-y-0 gap-0 rounded-t-3xl p-0 sm:bottom-auto sm:top-[50%] sm:max-w-xl sm:translate-y-[-50%] sm:rounded-2xl md:max-w-2xl">
          <DialogHeader className="border-b border-zinc-100 px-5 pb-4 pt-5 text-left">
            <DialogTitle>Agregar elemento al servicio</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 p-4 sm:p-5">
            <div className="flex gap-2">
              <Button
                variant={newItemType === "template" ? "default" : "outline"}
                size="sm"
                onClick={() => setNewItemType("template")}
              >
                Plantilla
              </Button>
              <Button
                variant={newItemType === "song" ? "default" : "outline"}
                size="sm"
                onClick={() => setNewItemType("song")}
              >
                Canción
              </Button>
            </div>

            {newItemType === "template" ? (
              <div className="space-y-2">
                <Select
                  value={itemType}
                  onValueChange={(v) => setItemType(v as ServiceItem["type"])}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Tipo de elemento" />
                  </SelectTrigger>
                  <SelectContent>
                    {ITEM_TYPES.map((t) => (
                      <SelectItem key={t.value} value={t.value}>
                        {t.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <div className="grid grid-cols-2 gap-2 max-h-60 overflow-y-auto md:grid-cols-3">
                  {TEMPLATE_ITEMS.filter((t) => t.type === itemType || itemType === "song").map((t) => (
                    <Button
                      key={t.title}
                      variant={selectedTemplate?.title === t.title ? "default" : "outline"}
                      size="sm"
                      onClick={() => {
                        setSelectedTemplate(t);
                        setItemTitle(t.title);
                        setItemType(t.type as ServiceItem["type"]);
                      }}
                      className="justify-start"
                    >
                      {getItemIcon(t.type)} <span className="ml-2">{t.title}</span>
                    </Button>
                  ))}
                </div>
                {itemType !== "song" && !TEMPLATE_ITEMS.find((t) => t.title === itemTitle) && (
                  <Input
                    placeholder="O escribe un título personalizado"
                    value={itemTitle}
                    onChange={(e) => setItemTitle(e.target.value)}
                  />
                )}
              </div>
            ) : (
              <ServiceSongPicker
                search={songSearch}
                songs={songs}
                selectedSongs={selectedSongs}
                onSearchChange={(value) => {
                  setSongSearch(value);
                }}
                onToggleSong={toggleSelectedSong}
              />
            )}

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="outline" onClick={() => setAddItemDialogOpen(false)}>
                Cancelar
              </Button>
              <Button onClick={handleAddItem} disabled={newItemType === "song" ? selectedSongs.length === 0 : !itemTitle.trim()}>
                {newItemType === "song" && selectedSongs.length > 1 ? `Agregar ${selectedSongs.length} canciones` : "Agregar elemento"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={assignDialogOpen}
        onOpenChange={(open) => {
          setAssignDialogOpen(open);
          if (!open) {
            setSelectedPosition("");
            setAddingCustomPosition(false);
          }
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Asignar miembro del equipo</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder="Buscar miembros..."
                className="pl-9"
                value={memberSearch}
                onChange={(e) => {
                  setMemberSearch(e.target.value);
                  searchMembers(e.target.value);
                }}
              />
            </div>
            <div className="max-h-40 overflow-y-auto space-y-1">
              {members.map((member) => (
                <Button
                  key={member.id}
                  variant={selectedMember?.id === member.id ? "default" : "ghost"}
                  size="sm"
                  className="w-full justify-start"
                  onClick={() => setSelectedMember(member)}
                >
                  <Users className="w-4 h-4 mr-2" />
                  <span>{member.firstName} {member.lastName}</span>
                  {member.role && <span className="ml-2 text-xs text-muted-foreground">({member.role})</span>}
                </Button>
              ))}
            </div>
            {selectedMember && selectedServiceId &&
              <VolunteerWorkload serviceId={selectedServiceId} userId={selectedMember.id} />}
            <div className="space-y-2">
              <Label>Posición</Label>
              <div className="grid grid-cols-2 gap-2">
                {assignmentPositionOptions.map((position) => (
                  <button
                    key={position}
                    type="button"
                    onClick={() => {
                      setSelectedPosition(position);
                      setAddingCustomPosition(false);
                    }}
                    className={`min-h-11 rounded-xl border px-3 py-2 text-left text-sm font-semibold transition-colors ${
                      !addingCustomPosition && selectedPosition === position
                        ? "border-primary bg-primary text-primary-foreground shadow-sm"
                        : "border-zinc-200 bg-white text-zinc-700 hover:border-primary/40 hover:bg-primary/5"
                    }`}
                  >
                    {position}
                  </button>
                ))}
                <Button
                  type="button"
                  variant={addingCustomPosition ? "default" : "outline"}
                  className="min-h-11 rounded-xl"
                  onClick={() => {
                    setSelectedPosition("");
                    setAddingCustomPosition(true);
                  }}
                  aria-label="Agregar una posición personalizada"
                  title="Agregar una posición personalizada"
                >
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
              {addingCustomPosition && (
                <Input
                  value={selectedPosition}
                  onChange={(e) => setSelectedPosition(e.target.value)}
                  placeholder="Nombre de la posición"
                  autoFocus
                />
              )}
            </div>
            <div className="flex gap-2 justify-end">
              <Button
                variant="outline"
                onClick={() => {
                  setAssignDialogOpen(false);
                  setSelectedPosition("");
                  setAddingCustomPosition(false);
                }}
              >
                Cancelar
              </Button>
              <Button onClick={handleAssignMember} disabled={!selectedMember || !selectedPosition.trim()}>
                Asignar
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <div className="grid gap-3">
        {loading && <ServiceListSkeleton />}
        {!loading && filteredServices.length === 0 && (
          <div className="app-card p-8 text-center">
            <Music className="mx-auto mb-3 h-9 w-9 text-zinc-300" />
            <p className="text-sm text-muted-foreground">No se encontraron servicios.</p>
          </div>
        )}
        {!loading &&
          filteredServices.map((svc) => {
            const serviceTime = formatServiceTime(svc.date);
            const showServiceTime = Boolean(serviceTime && serviceTime !== "12:00 AM");

            return (
              <Card
                key={svc.id}
                data-expanded={expandedService === svc.id}
                className="app-card overflow-hidden border-zinc-200/80 transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:shadow-md motion-reduce:transition-none"
              >
              <CardContent className="p-2.5 sm:p-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                    <CalendarDays className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      className="max-w-full rounded-lg text-left text-base font-bold leading-tight text-zinc-950 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 sm:text-lg"
                      onClick={(event) => {
                        event.stopPropagation();
                        navigate(`/app/services/${svc.id}`);
                      }}
                    >
                      {svc.title}
                    </button>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {svc.date
                        ? formatServiceDate(svc.date, "es-US", {
                            weekday: "short",
                            month: "short",
                            day: "numeric",
                          })
                        : ""}
                      {showServiceTime ? ` · ${serviceTime}` : ""}
                    </p>
                    <div className="mt-1 flex min-w-0 items-center gap-2 text-[11px] font-medium text-muted-foreground">
                      <span className="truncate">{serviceTypeLabel(svc.type)}</span>
                      {serviceItems[svc.id] ? <span className="shrink-0">{serviceItems[svc.id].length} elementos</span> : null}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1" onClick={(e) => e.stopPropagation()}>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-11 w-11 rounded-xl text-lg font-bold text-muted-foreground hover:bg-primary/10 hover:text-primary"
                      onClick={() => toggleExpand(svc.id)}
                      aria-expanded={expandedService === svc.id}
                      aria-controls={`service-preview-${svc.id}`}
                      aria-label={expandedService === svc.id ? "Contraer detalles del servicio" : "Expandir detalles del servicio"}
                    >
                      {expandedService === svc.id ? <ChevronUp className="h-5 w-5" /> : <ChevronDown className="h-5 w-5" />}
                    </Button>
                    {isAdmin && (
                      <>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="hidden h-11 w-11 rounded-xl sm:inline-flex"
                          onClick={() => openEditDialog(svc)}
                          aria-label={`Editar ${svc.title}`}
                        >
                          <Pencil className="w-4 h-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="hidden h-11 w-11 rounded-xl sm:inline-flex"
                          onClick={() => setDeleteId(svc.id)}
                          aria-label={`Eliminar ${svc.title}`}
                        >
                          <Trash2 className="w-4 h-4 text-destructive" />
                        </Button>
                      </>
                    )}
                  </div>
                </div>

                {rolesByService.has(svc.id) && (
                  <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Mis funciones">
                    {rolesByService.get(svc.id)?.map(role => {
                      const status = getAssignmentResponseStatus(role);
                      return <li key={role.id} className={status === "pending"
                        ? "rounded-lg bg-amber-50 px-2 py-1 text-xs font-medium text-amber-900"
                        : "rounded-lg bg-secondary px-2 py-1 text-xs font-medium text-secondary-foreground"}>
                        {role.position || "Asignación"} · {status === "pending" ? "Pendiente" : status === "declined" ? "Rechazada" : "Confirmada"}
                      </li>;
                    })}
                  </ul>
                )}
                <div
                  id={`service-preview-${svc.id}`}
                  className="service-disclosure"
                  data-open={expandedService === svc.id}
                  aria-hidden={expandedService !== svc.id}
                >
                  <div>
                  <div className="mt-3 space-y-5 border-t border-zinc-100 pt-4 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(260px,0.42fr)] lg:gap-5 lg:space-y-0" onClick={stopInteractiveTap}>
                    {svc.notes && (
                      <p className="text-sm text-muted-foreground lg:col-span-2">{svc.notes}</p>
                    )}

                    <div className="min-w-0">
                      <div className="mb-3 flex items-center justify-between">
                        <h4 className="text-sm font-bold text-zinc-950">Flujo del servicio</h4>
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-10 rounded-xl"
                            onClick={() => handleGenerateServicePdf(svc)}
                          >
                            <FileDown className="w-3 h-3 mr-1" /> PDF
                          </Button>
                          {isPlanner && <Button size="sm" variant="outline" className="h-10 rounded-xl" onClick={() => openAddItemDialog(svc.id)}>
                            <Plus className="w-3 h-3 mr-1" /> Agregar
                          </Button>}
                          {isAdmin && (
                            <>
                              <Button size="sm" variant="ghost" className="h-10 rounded-xl sm:hidden" onClick={() => openEditDialog(svc)}>
                                <Pencil className="mr-1 h-3 w-3" /> Editar
                              </Button>
                              <Button size="sm" variant="ghost" className="h-10 rounded-xl text-destructive sm:hidden" onClick={() => setDeleteId(svc.id)}>
                                <Trash2 className="mr-1 h-3 w-3" /> Eliminar
                              </Button>
                            </>
                          )}
                        </div>
                      </div>
                      {itemsLoading[svc.id] ? (
                        <div className="flex items-center justify-center py-4">
                          <div className="animate-spin w-4 h-4 border-2 border-primary border-t-transparent rounded-full" />
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {(serviceItems[svc.id] || []).map((item, idx) => {
                            const isSong = isSongItemType(item.type) && item.song;
                            const vocalNote = isSong ? getVocalNote(item) : "";
                            const youtubeUrl = isSong ? getSongYoutubeUrl(item.song) : null;
                            const displayKey = isSong ? getItemDisplayKey(item) : null;
                            return (
                              <div
                                key={item.id}
                                className={`service-item-surface overflow-hidden rounded-2xl border border-zinc-100 bg-zinc-50/80 ${
                                  draggingItemId === item.id ? "opacity-50" : ""
                                } ${dragOverItemId === item.id && draggingItemId !== item.id ? "ring-2 ring-primary ring-offset-2" : ""}`}
                              >
                                <div
                                  data-service-item-id={item.id}
                                  data-service-id={svc.id}
                                  className="p-2.5 sm:p-3"
                                  onClick={() => {
                                    if (suppressNextCardClickRef.current) return;
                                    if (isSong) toggleSongItem(item.id);
                                  }}
                                >
                                  <div className="flex items-start gap-2 sm:gap-3">
                                    <GripVertical
                                      className="mt-2 h-4 w-4 shrink-0 cursor-grab touch-none text-muted-foreground/60 active:cursor-grabbing"
                                      onClick={stopInteractiveTap}
                                      onPointerDown={(event) => {
                                        event.preventDefault();
                                        event.stopPropagation();
                                        event.currentTarget.setPointerCapture(event.pointerId);
                                        suppressNextCardClickRef.current = true;
                                        setDraggingItemId(item.id);
                                        setDragOverItemId(item.id);
                                        setDragServiceId(svc.id);
                                      }}
                                      onPointerMove={handlePointerMove}
                                      onPointerUp={handlePointerUp}
                                      onPointerCancel={handlePointerUp}
                                      aria-label="Arrastrar para reordenar"
                                    />
                                    <span className="mt-2 w-4 shrink-0 text-xs text-muted-foreground">{idx + 1}</span>
                                    <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-2xl bg-primary/10 sm:h-9 sm:w-9">{getItemIcon(item.type)}</div>
                                    <div className="min-w-0 flex-1">
                                      <div className="flex items-start gap-2">
                                        <div className="min-w-0 flex-1">
                                          <p className="line-clamp-2 break-words text-[15px] font-bold leading-tight text-zinc-950 sm:text-base">
                                            {item.song?.title || item.title}
                                          </p>
                                          {isSong ? (
                                            (item.song?.author || displayKey) && (
                                              <p className="mt-0.5 line-clamp-2 text-xs leading-4 text-muted-foreground sm:leading-5">
                                                {[item.song?.author, displayKey ? `Tono ${displayKey}` : null].filter(Boolean).join(" · ")}
                                              </p>
                                            )
                                          ) : (
                                            <p className="mt-0.5 line-clamp-2 text-xs leading-4 text-muted-foreground sm:leading-5">
                                              {item.type}{item.duration ? ` · ${item.duration}m` : ""}
                                            </p>
                                          )}
                                        </div>
                                        <div className="flex shrink-0 items-center justify-end gap-1">
                                          {isSong && (
                                            <Button
                                              variant="ghost"
                                              size="icon"
                                              className="h-9 w-9 shrink-0 rounded-xl bg-primary/5 text-primary"
                                              aria-expanded={Boolean(expandedSongItems[item.id])}
                                              aria-label={expandedSongItems[item.id] ? "Contraer detalles de la canción" : "Expandir detalles de la canción"}
                                              onClick={(event) => {
                                                event.stopPropagation();
                                                toggleSongItem(item.id);
                                              }}
                                            >
                                              {expandedSongItems[item.id] ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                                            </Button>
                                          )}
                                        </div>
                                      </div>

                                      {!isSong && (
                                        <div className="mt-2 flex flex-wrap items-center gap-1.5 sm:gap-2">
                                          {item.duration && (
                                            <span className="inline-flex items-center rounded-full bg-white px-2 py-0.5 text-[11px] text-muted-foreground ring-1 ring-zinc-200 sm:px-2.5 sm:py-1 sm:text-xs">
                                              <Clock className="mr-1 h-3 w-3" />
                                              {item.duration}m
                                            </span>
                                          )}
                                          {isPlanner && (
                                            <Button
                                              variant="ghost"
                                              size="icon"
                                              className="ml-auto h-8 w-8 rounded-xl text-zinc-400 hover:text-red-500 sm:h-9 sm:w-9"
                                              onClick={(event) => {
                                                event.stopPropagation();
                                                handleDeleteItem(svc.id, item.id);
                                              }}
                                              aria-label="Eliminar elemento"
                                            >
                                              <X className="w-3 h-3" />
                                            </Button>
                                          )}
                                        </div>
                                      )}
                                      {isSong && vocalNote && (
                                        <p className="mt-2 line-clamp-2 text-xs font-semibold leading-5 text-primary sm:text-sm">
                                          Canta: {vocalNote}
                                        </p>
                                      )}
                                      {!isSong && hasPlanningNotes(item) && (
                                        <div className="mt-2 grid gap-1.5">
                                          {getPlanningNoteEntries(item).slice(0, 2).map((entry) => (
                                            <p key={entry.key} className="line-clamp-2 rounded-xl bg-white px-3 py-2 text-xs leading-5 text-zinc-600 ring-1 ring-zinc-200">
                                              <span className="font-bold text-primary">{entry.label}: </span>
                                              {entry.note}
                                            </p>
                                          ))}
                                          {getPlanningNoteEntries(item).length > 2 && (
                                            <p className="text-[11px] font-semibold text-muted-foreground">
                                              +{getPlanningNoteEntries(item).length - 2} detalle(s) más
                                            </p>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                </div>

                                {isSong && (
                                  <div
                                    className="service-disclosure"
                                    data-open={Boolean(expandedSongItems[item.id])}
                                    aria-hidden={!expandedSongItems[item.id]}
                                  >
                                    <div>
                                  <div className="space-y-3 border-t border-zinc-100 bg-white p-3" onClick={stopInteractiveTap} onPointerDown={stopInteractiveTap} onTouchStart={stopInteractiveTap}>
                                    <div className="flex flex-wrap items-center gap-2">
                                      {youtubeUrl && (
                                        <Button
                                          type="button"
                                          variant="outline"
                                          size="sm"
                                          className="rounded-xl"
                                          onClick={(event) => {
                                            event.stopPropagation();
                                            window.open(youtubeUrl, "_blank", "noopener,noreferrer");
                                          }}
                                        >
                                          <PlayCircle className="w-3 h-3" />
                                          YouTube
                                        </Button>
                                      )}
                                      {isPlanner && (
                                        <Button
                                          type="button"
                                          variant="outline"
                                          size="sm"
                                          className="rounded-xl"
                                          onClick={(event) => {
                                            event.stopPropagation();
                                            openYoutubeEditor(svc.id, item);
                                          }}
                                        >
                                          <Link2 className="w-3 h-3" />
                                          {youtubeUrl ? "Editar YouTube" : "Agregar YouTube"}
                                        </Button>
                                      )}
                                      <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        className="rounded-xl"
                                        onClick={(event) => {
                                          event.stopPropagation();
                                          setChartSelection({ serviceId: svc.id, itemId: item.id });
                                        }}
                                      >
                                        <Maximize2 className="w-3 h-3" />
                                        Ver acordes
                                      </Button>
                                      {isPlanner && (
                                        <Button
                                          type="button"
                                          variant={isEditingItemDetails(svc.id, item.id) ? "default" : "outline"}
                                          size="sm"
                                          className="rounded-xl"
                                          onClick={(event) => {
                                            event.stopPropagation();
                                            startItemDetails(svc.id, item);
                                          }}
                                        >
                                          <Pencil className="w-3 h-3" />
                                          Detalles
                                        </Button>
                                      )}
                                      {isPlanner && (
                                        <Button
                                          type="button"
                                          variant="ghost"
                                          size="icon"
                                          className="ml-auto h-9 w-9 rounded-xl text-red-700/80 hover:bg-red-50 hover:text-red-800"
                                          aria-label="Eliminar canción del servicio"
                                          onClick={(event) => {
                                            event.stopPropagation();
                                            handleDeleteItem(svc.id, item.id);
                                          }}
                                        >
                                          <X className="h-4 w-4" />
                                        </Button>
                                      )}
                                    </div>

                                    {isEditingItemDetails(svc.id, item.id) && (
                                      <div className="space-y-3 rounded-2xl border border-zinc-100 bg-zinc-50 p-3">
                                        <div className="grid gap-3 sm:grid-cols-2">
                                          <div className="space-y-1.5">
                                            <Label className="text-xs font-bold uppercase tracking-[0.14em] text-zinc-500">Duración</Label>
                                            <Input
                                              type="number"
                                              min="0"
                                              placeholder="5"
                                              value={detailDuration}
                                              onChange={(event) => setDetailDuration(event.target.value)}
                                              className="h-11 rounded-2xl bg-white"
                                            />
                                          </div>
                                          <div className="space-y-1.5">
                                            <Label className="text-xs font-bold uppercase tracking-[0.14em] text-zinc-500">Momento</Label>
                                            <Select value={detailTiming} onValueChange={setDetailTiming}>
                                              <SelectTrigger className="h-11 rounded-2xl bg-white">
                                                <SelectValue />
                                              </SelectTrigger>
                                              <SelectContent>
                                                <SelectItem value="pre_service">Antes del servicio</SelectItem>
                                                <SelectItem value="during">Durante el servicio</SelectItem>
                                                <SelectItem value="post_service">Después del servicio</SelectItem>
                                              </SelectContent>
                                            </Select>
                                          </div>
                                        </div>

                                        <div className="grid gap-3">
                                          {(Object.keys(NOTE_LABELS) as PlanningNoteKey[]).map((key) => (
                                            <div key={key} className="space-y-1.5">
                                              <Label className="text-xs font-bold uppercase tracking-[0.14em] text-zinc-500">{NOTE_LABELS[key]}</Label>
                                              <Textarea
                                                value={detailNotes[key]}
                                                onChange={(event) => setDetailNotes((current) => ({ ...current, [key]: event.target.value }))}
                                                placeholder={key === "vocals" ? "Ej. Lucy" : `Notas para ${NOTE_LABELS[key].toLowerCase()}...`}
                                                rows={2}
                                                className="rounded-2xl bg-white"
                                              />
                                            </div>
                                          ))}
                                        </div>

                                        <div className="grid gap-3 rounded-2xl border border-zinc-100 bg-white p-3">
                                          <div>
                                            <p className="text-xs font-bold uppercase tracking-[0.14em] text-zinc-500">Media</p>
                                            <p className="mt-1 text-xs leading-5 text-zinc-500">Campos para transmisiones y servicios anteriores.</p>
                                          </div>
                                          {liveDestinations.length > 0 && (
                                            <div className="space-y-1.5">
                                              <Label className="text-xs font-bold uppercase tracking-[0.14em] text-zinc-500">Destino guardado</Label>
                                              <Select
                                                value={detailMedia.destinationId || "none"}
                                                onValueChange={(value) => {
                                                  const selectedDestination = selectableLiveDestinations.find((destination) => destination.id === value);
                                                  setDetailMedia((current) => ({
                                                    ...current,
                                                    destinationId: value === "none" ? "" : value,
                                                    mediaProvider: selectedDestination?.provider || current.mediaProvider,
                                                  }));
                                                }}
                                              >
                                                <SelectTrigger className="h-11 rounded-2xl bg-white">
                                                  <SelectValue />
                                                </SelectTrigger>
                                                <SelectContent>
                                                  <SelectItem value="none">Sin destino guardado</SelectItem>
                                                  {detailMedia.destinationId && !selectableLiveDestinations.some((destination) => destination.id === detailMedia.destinationId) && (
                                                    <SelectItem value={detailMedia.destinationId}>Destino guardado no disponible</SelectItem>
                                                  )}
                                                  {selectableLiveDestinations.map((destination) => (
                                                    <SelectItem key={destination.id} value={destination.id}>
                                                      {liveDestinationLabel(destination)}
                                                    </SelectItem>
                                                  ))}
                                                </SelectContent>
                                              </Select>
                                              <p className="text-xs leading-5 text-zinc-500">
                                                {selectableLiveDestinations.length > 0
                                                  ? "Usa un destino de Transmisión guardado para Facebook, Resi, HLS u OBS."
                                                  : "No hay destinos listos. Termina la configuración en Transmisión antes de adjuntarlo."}
                                              </p>
                                            </div>
                                          )}
                                          <div className="grid gap-3 sm:grid-cols-2">
                                            <div className="space-y-1.5">
                                              <Label className="text-xs font-bold uppercase tracking-[0.14em] text-zinc-500">Proveedor</Label>
                                              <Select
                                                value={detailMedia.mediaProvider}
                                                onValueChange={(value) => setDetailMedia((current) => ({ ...current, mediaProvider: value }))}
                                              >
                                                <SelectTrigger className="h-11 rounded-2xl bg-white">
                                                  <SelectValue />
                                                </SelectTrigger>
                                                <SelectContent>
                                                  {MEDIA_PROVIDERS.map((provider) => (
                                                    <SelectItem key={provider.value} value={provider.value}>{provider.label}</SelectItem>
                                                  ))}
                                                </SelectContent>
                                              </Select>
                                            </div>
                                            <div className="space-y-1.5">
                                              <Label className="text-xs font-bold uppercase tracking-[0.14em] text-zinc-500">Predicador</Label>
                                              <Input value={detailMedia.speaker} onChange={(event) => setDetailMedia((current) => ({ ...current, speaker: event.target.value }))} className="h-11 rounded-2xl bg-white" />
                                            </div>
                                          </div>
                                          <div className="grid gap-3 sm:grid-cols-2">
                                            <Input value={detailMedia.livestreamUrl} onChange={(event) => setDetailMedia((current) => ({ ...current, livestreamUrl: event.target.value }))} className="h-11 rounded-2xl bg-white" inputMode="url" placeholder="URL en vivo" />
                                            <Input value={detailMedia.videoUrl} onChange={(event) => setDetailMedia((current) => ({ ...current, videoUrl: event.target.value }))} className="h-11 rounded-2xl bg-white" inputMode="url" placeholder="Video grabado" />
                                            <Input value={detailMedia.audioUrl} onChange={(event) => setDetailMedia((current) => ({ ...current, audioUrl: event.target.value }))} className="h-11 rounded-2xl bg-white" inputMode="url" placeholder="Audio" />
                                            <Input value={detailMedia.thumbnailUrl} onChange={(event) => setDetailMedia((current) => ({ ...current, thumbnailUrl: event.target.value }))} className="h-11 rounded-2xl bg-white" inputMode="url" placeholder="Imagen" />
                                            <Input value={detailMedia.scripture} onChange={(event) => setDetailMedia((current) => ({ ...current, scripture: event.target.value }))} className="h-11 rounded-2xl bg-white" placeholder="Escritura" />
                                            <Input value={detailMedia.series} onChange={(event) => setDetailMedia((current) => ({ ...current, series: event.target.value }))} className="h-11 rounded-2xl bg-white" placeholder="Serie" />
                                          </div>
                                          <Textarea value={detailMedia.description} onChange={(event) => setDetailMedia((current) => ({ ...current, description: event.target.value }))} rows={2} className="rounded-2xl bg-white" placeholder="Descripción" />
                                        </div>

                                        <div className="flex justify-end gap-2">
                                          <Button type="button" variant="outline" size="sm" className="rounded-xl" onClick={() => setDetailsEditing(null)}>
                                            Cancelar
                                          </Button>
                                          <Button type="button" size="sm" className="rounded-xl" onClick={() => saveItemDetails(svc.id, item)} disabled={savingDetails}>
                                            {savingDetails ? <Loader2 className="h-4 w-4 animate-spin" /> : "Guardar detalles"}
                                          </Button>
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                  </div>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                          {(serviceItems[svc.id] || []).length === 0 && (
                            <p className="text-sm text-muted-foreground text-center py-2">Todavía no hay elementos</p>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 lg:rounded-2xl lg:border lg:border-zinc-100 lg:bg-zinc-50/70 lg:p-3">
                      <div className="mb-3 flex items-center justify-between">
                        <h4 className="text-sm font-bold text-zinc-950">Equipo</h4>
                        {isPlanner && <Button size="sm" variant="outline" className="h-10 rounded-xl" onClick={() => openAssignDialog(svc.id)}>
                          <Plus className="w-3 h-3 mr-1" /> Asignar
                        </Button>}
                      </div>
                      <div className="space-y-2">
                        {(serviceAssignments[svc.id] || []).map((assignment) => (
                          <div key={assignment.id} className="flex items-center gap-2 rounded-2xl border border-zinc-100 bg-zinc-50/80 p-3">
                            <button
                              onClick={() => handleToggleAssignment(svc.id, assignment)}
                              className={`w-5 h-5 rounded border flex items-center justify-center ${
                                assignment.confirmed ? "bg-green-500 border-green-500 text-white" : "border-muted-foreground"
                              }`}
                            >
                              {assignment.confirmed && <Check className="w-3 h-3" />}
                            </button>
                            <span className="flex-1 text-sm">
                              {assignment.user?.firstName} {assignment.user?.lastName}
                            </span>
                            <span className="text-xs text-muted-foreground">{assignment.position}</span>
                            {isPlanner && (
                              <Button
                                variant="ghost"
                                size="icon"
                                className="w-6 h-6"
                                onClick={() => handleRemoveAssignment(svc.id, assignment.id)}
                              >
                                <X className="w-3 h-3" />
                              </Button>
                            )}
                          </div>
                        ))}
                        {(serviceAssignments[svc.id] || []).length === 0 && (
                          <p className="text-sm text-muted-foreground text-center py-2">No hay miembros asignados</p>
                        )}
                      </div>
                    </div>
                  </div>
                  </div>
                </div>
              </CardContent>
              </Card>
            );
          })}
      </div>
    </div>
  );
}
