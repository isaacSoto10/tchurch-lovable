import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Capacitor } from "@capacitor/core";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Search, Pencil, Trash2, Loader2, FileClock } from "lucide-react";
import { useChurch } from "@/providers/ChurchProvider";
import { useAppAuth } from "@/hooks/useAppAuth";
import { useSongCatalogFilters, type SongSort } from "@/hooks/useSongCatalogFilters";
import { useApi } from "@/hooks/useApi";
import { useToast } from "@/components/ui/use-toast";
import { getSongDisplayKey, type SongArrangement } from "@/lib/songDisplay";
import { compareSongsByDateAddedDesc, compareSongsByLastUsedDesc, formatSongLastUsedLabel } from "@/lib/songUsage";
import { listSongLyricsProposals } from "@/lib/songLyricsProposals";

interface Song {
  id: string;
  title: string;
  name?: string;
  author?: string;
  key?: string;
  bpm?: number;
  notes?: string;
  tags?: string | null;
  createdAt?: string | null;
  lastUsedAt?: string | null;
  arrangements?: SongArrangement[] | null;
}

const MUSICAL_KEYS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B", "Cm", "C#m", "Dm", "D#m", "Em", "Fm", "F#m", "Gm", "G#m", "Am", "A#m", "Bm"];
const SONG_SEARCH_DEBOUNCE_MS = Capacitor.isNativePlatform() ? 350 : 900;
const SONG_SEARCH_MIN_LENGTH = 2;

export default function Songs() {
  const { userId } = useAppAuth();
  const { selectedChurch } = useChurch();
  const scope = userId && selectedChurch?.id ? JSON.stringify([userId, selectedChurch.id]) : null;
  return <SongCatalog key={scope} scope={scope} />;
}

function SongCatalog({ scope }: { scope: string | null }) {
  const navigate = useNavigate();
  const { fetchApi } = useApi();
  const { toast } = useToast();
  const [canManageLyrics, setCanManageLyrics] = useState<boolean | null>(null);
  const [hasPendingProposals, setHasPendingProposals] = useState(false);
  const [songs, setSongs] = useState<Song[]>([]);
  const { search, setSearch, artistFilter, setArtistFilter, keyFilter, setKeyFilter, sortBy, setSortBy, clearFilters, hasFilters } = useSongCatalogFilters(scope);
  const [debouncedSearch, setDebouncedSearch] = useState(() => search.trim());
  const appliedSearch = search.trim().length < SONG_SEARCH_MIN_LENGTH ? "" : debouncedSearch;
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const songRequestIdRef = useRef(0);
  const hasLoadedSongsRef = useRef(false);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingSong, setEditingSong] = useState<Song | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    title: "",
    author: "",
    key: "",
    bpm: "",
    notes: "",
  });

  const loadSongs = useCallback((nextSearch: string) => {
    setFailed(false);
    const requestId = songRequestIdRef.current + 1;
    songRequestIdRef.current = requestId;
    const params = new URLSearchParams();
    const trimmedSearch = nextSearch.trim();
    params.set("limit", trimmedSearch ? "150" : "400");
    params.set("sort", sortBy);
    if (trimmedSearch) params.set("q", trimmedSearch);

    const shouldShowBlockingLoader = !hasLoadedSongsRef.current;
    setLoading(shouldShowBlockingLoader);
    setRefreshing(!shouldShowBlockingLoader);
    fetchApi(`/songs?${params.toString()}`, { cache: "no-store" })
      .then((data) => {
        if (songRequestIdRef.current !== requestId) return;
        if (!Array.isArray(data)) throw new Error("Catálogo no disponible");
        setSongs(data);
        hasLoadedSongsRef.current = true;
      })
      .catch(() => {
        if (songRequestIdRef.current !== requestId) return;
        setSongs([]);
        setFailed(true);
      })
      .finally(() => {
        if (songRequestIdRef.current === requestId) {
          setLoading(false);
          setRefreshing(false);
        }
      });
  }, [fetchApi, sortBy]);

  useEffect(() => {
    const trimmedSearch = search.trim();
    if (trimmedSearch.length < SONG_SEARCH_MIN_LENGTH) {
      setDebouncedSearch("");
      return;
    }

    const timer = window.setTimeout(() => setDebouncedSearch(trimmedSearch), SONG_SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    loadSongs(appliedSearch);
    return () => { songRequestIdRef.current += 1; };
  }, [appliedSearch, loadSongs]);

  useEffect(() => {
    let cancelled = false;
    void listSongLyricsProposals({ status: "PENDING", limit: 1 })
      .then((response) => {
        if (cancelled) return;
        setCanManageLyrics(response.permissions.canManageLyrics);
        setHasPendingProposals(response.proposals.length > 0);
      })
      .catch(() => {
        if (!cancelled) setCanManageLyrics(null);
      });
    return () => { cancelled = true; };
  }, []);

  const openNewDialog = () => {
    setEditingSong(null);
    setFormData({ title: "", author: "", key: "", bpm: "", notes: "" });
    setDialogOpen(true);
  };

  const openEditDialog = (song: Song) => {
    setEditingSong(song);
    setFormData({
      title: song.title || "",
      author: song.author || "",
      key: song.key || "",
      bpm: song.bpm?.toString() || "",
      notes: song.notes || "",
    });
    setDialogOpen(true);
  };

  const handleSubmit = async () => {
    if (!formData.title.trim()) {
      toast({ title: "El título es obligatorio", variant: "destructive" });
      return;
    }

    const payload = {
      title: formData.title.trim(),
      author: formData.author.trim() || undefined,
      key: formData.key || undefined,
      bpm: formData.bpm ? parseInt(formData.bpm) : undefined,
      notes: formData.notes.trim() || undefined,
    };

    try {
      if (editingSong) {
        await fetchApi(`/songs/${editingSong.id}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
        toast({ title: "Canción actualizada" });
      } else {
        await fetchApi("/songs", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        toast({ title: "Canción creada" });
      }
      setDialogOpen(false);
      loadSongs(appliedSearch);
    } catch (e) {
      toast({ title: editingSong ? "No se pudo actualizar la canción" : "No se pudo crear la canción", variant: "destructive" });
    }
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    try {
      await fetchApi(`/songs/${deleteId}`, { method: "DELETE" });
      toast({ title: "Canción eliminada" });
      setDeleteId(null);
      loadSongs(appliedSearch);
    } catch (e) {
      toast({ title: "No se pudo eliminar la canción", variant: "destructive" });
    }
  };

  const getTitle = (song: Song) => song.title || song.name || "";
  const getEffectiveKey = (song: Song) => getSongDisplayKey(song) || "";

  const artists = useMemo(
    () => Array.from(new Set(songs.map((song) => song.author).filter(Boolean) as string[])).sort(),
    [songs]
  );

  const keys = useMemo(
    () => Array.from(new Set(songs.map(getEffectiveKey).filter(Boolean))).sort(),
    [songs]
  );

  const filtered = useMemo(() => {
    const normalizedSearch = appliedSearch.trim().toLowerCase();

    return [...songs]
      .filter((song) => {
        const title = getTitle(song);
        const effectiveKey = getEffectiveKey(song);
        const searchable = [title, song.author, effectiveKey, song.tags, song.notes]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();

        return (
          (!normalizedSearch || searchable.includes(normalizedSearch)) &&
          (artistFilter === "all" || song.author === artistFilter) &&
          (keyFilter === "all" || effectiveKey === keyFilter)
        );
      })
      .sort((a, b) => {
        if (sortBy === "lastUsed") return compareSongsByLastUsedDesc(a, b);
        if (sortBy === "createdAt") return compareSongsByDateAddedDesc(a, b);
        if (sortBy === "artist") return (a.author || "").localeCompare(b.author || "") || getTitle(a).localeCompare(getTitle(b));
        if (sortBy === "key") return getEffectiveKey(a).localeCompare(getEffectiveKey(b)) || getTitle(a).localeCompare(getTitle(b));
        return getTitle(a).localeCompare(getTitle(b));
      });
  }, [appliedSearch, artistFilter, keyFilter, songs, sortBy]);

  if (loading) {
    return <div role="status" aria-label="Cargando canciones" className="flex items-center justify-center py-20"><div className="animate-spin w-8 h-8 border-4 border-primary border-t-transparent rounded-full" /></div>;
  }

  return (
    <div className="mobile-page space-y-5">
      <div className="app-card-soft p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="mobile-section-title">Biblioteca</p>
            <h1 className="mt-1 text-3xl font-black tracking-tight text-zinc-950">Canciones</h1>
            <p className="mt-1 text-sm text-muted-foreground">Encuentra acordes, letras, tonalidades y videos para el equipo.</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button variant="outline" size="sm" aria-label="Propuestas" onClick={() => navigate("/app/songs/proposals")} className="relative h-[44px] rounded-2xl px-3">
              <FileClock className="h-4 w-4 sm:mr-2" /><span className="hidden sm:inline">Propuestas</span>
              {hasPendingProposals && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-primary ring-2 ring-white" aria-label="Hay propuestas pendientes" />}
            </Button>
            {canManageLyrics === true && <Button size="sm" onClick={openNewDialog} className="h-[44px] rounded-2xl px-4"><Plus className="w-4 h-4 mr-1" /> Nueva</Button>}
          </div>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-[minmax(0,1fr)_180px_160px_180px]">
        <div className="relative col-span-full lg:col-span-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          {refreshing && (
            <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" />
          )}
          <Input
            aria-label="Buscar canciones"
            placeholder="Buscar por título, artista o tonalidad..."
            className="h-[48px] rounded-2xl border-zinc-200 bg-white pl-9 pr-9 shadow-sm"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Select value={artistFilter} onValueChange={setArtistFilter}>
          <SelectTrigger aria-label="Filtrar por artista" className="h-[48px] min-w-0 rounded-2xl border-zinc-200 bg-white shadow-sm">
            <SelectValue placeholder="Artista" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos los artistas</SelectItem>
            {artistFilter !== "all" && !artists.includes(artistFilter) && <SelectItem value={artistFilter}>{artistFilter}</SelectItem>}
            {artists.map((artist) => (
              <SelectItem key={artist} value={artist}>{artist}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={keyFilter} onValueChange={setKeyFilter}>
          <SelectTrigger aria-label="Filtrar por tonalidad" className="h-[48px] min-w-0 rounded-2xl border-zinc-200 bg-white shadow-sm">
            <SelectValue placeholder="Tonalidad" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas las tonalidades</SelectItem>
            {keyFilter !== "all" && !keys.includes(keyFilter) && <SelectItem value={keyFilter}>{keyFilter}</SelectItem>}
            {keys.map((key) => (
              <SelectItem key={key} value={key}>{key}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={sortBy} onValueChange={(value) => setSortBy(value as SongSort)}>
          <SelectTrigger aria-label="Ordenar canciones" className="col-span-full h-[48px] min-w-0 sm:col-span-1 rounded-2xl border-zinc-200 bg-white shadow-sm">
            <SelectValue placeholder="Ordenar" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="lastUsed">Últimas usadas</SelectItem>
            <SelectItem value="createdAt">Fecha agregada</SelectItem>
            <SelectItem value="title">Título</SelectItem>
            <SelectItem value="artist">Artista</SelectItem>
            <SelectItem value="key">Tonalidad</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {hasFilters && <div className="flex items-center justify-between gap-2">
        <span role="status" className="text-sm text-muted-foreground">
          {search.trim().length === 1 ? "Escribe al menos dos caracteres para buscar." :
            refreshing ? "Actualizando…" : !failed ? filtered.length + (filtered.length === 1 ? " canción" : " canciones") : ""}
        </span>
        <Button className="h-[44px] text-primary" variant="ghost" onClick={clearFilters}>Limpiar filtros</Button>
      </div>}
      {failed && <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800" role="alert">
        <p>No pudimos cargar las canciones.</p>
        <Button variant="outline" className="mt-2 h-[44px]" onClick={() => loadSongs(appliedSearch)}>Reintentar</Button>
      </div>}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingSong ? "Editar canción" : "Nueva canción"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <label className="text-sm font-medium">Título *</label>
              <Input
                placeholder="Título de la canción"
                value={formData.title}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Autor</label>
              <Input
                placeholder="Nombre del autor"
                value={formData.author}
                onChange={(e) => setFormData({ ...formData, author: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">Tonalidad</label>
                <Select value={formData.key} onValueChange={(v) => setFormData({ ...formData, key: v })}>
                  <SelectTrigger>
                    <SelectValue placeholder="Seleccionar tonalidad" />
                  </SelectTrigger>
                  <SelectContent>
                    {MUSICAL_KEYS.map((k) => (
                      <SelectItem key={k} value={k}>{k}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Tempo (BPM)</label>
                <Input
                  type="number"
                  placeholder="ej. 120"
                  value={formData.bpm}
                  onChange={(e) => setFormData({ ...formData, bpm: e.target.value })}
                />
              </div>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Notas</label>
              <Textarea
                placeholder="Agrega notas o letras..."
                value={formData.notes}
                onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancelar</Button>
              <Button onClick={handleSubmit}>{editingSong ? "Actualizar" : "Crear"}</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteId} onOpenChange={(open) => !open && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Eliminar canción</AlertDialogTitle>
            <AlertDialogDescription>¿Seguro que quieres eliminar esta canción? Esta acción no se puede deshacer.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">Eliminar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <div className="grid gap-3">
        {!refreshing && filtered.map((s) => (
          <Card key={s.id} className="app-card transition-all hover:-translate-y-0.5 hover:shadow-md">
            <CardContent className="flex items-center justify-between gap-3 p-4">
              <button type="button" onClick={() => navigate(`/app/songs/${s.id}`)} className="flex min-w-0 flex-1 items-center gap-3 rounded-xl text-left focus-visible:ring-2 focus-visible:ring-ring">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-sm font-bold text-primary">
                  {getEffectiveKey(s) || "—"}
                </div>
                <div className="min-w-0">
                  <div className="truncate font-bold text-zinc-950">{getTitle(s)}</div>
                  {s.author && <div className="text-sm text-muted-foreground">{s.author}</div>}
                  <div className="text-xs text-muted-foreground">{formatSongLastUsedLabel(s.lastUsedAt)}</div>
                </div>
              </button>
              <div className="flex shrink-0 items-center gap-1">
                {s.bpm && <span className="mr-1 rounded-full bg-zinc-100 px-2 py-1 text-xs font-semibold text-muted-foreground">{s.bpm} BPM</span>}
                {canManageLyrics === true && (
                  <>
                    <Button variant="ghost" size="icon" aria-label={`Editar ${getTitle(s)}`} className="h-[44px] w-[44px] rounded-xl" onClick={() => openEditDialog(s)}>
                      <Pencil className="w-4 h-4" />
                    </Button>
                    <Button variant="ghost" size="icon" aria-label={`Eliminar ${getTitle(s)}`} className="h-[44px] w-[44px] rounded-xl" onClick={() => setDeleteId(s.id)}>
                      <Trash2 className="w-4 h-4 text-destructive" />
                    </Button>
                  </>
                )}
              </div>
            </CardContent>
          </Card>
        ))}
        {!refreshing && !failed && filtered.length === 0 && (
          <div className="app-card p-8 text-center text-sm text-muted-foreground">No se encontraron canciones.</div>
        )}
      </div>
    </div>
  );
}
