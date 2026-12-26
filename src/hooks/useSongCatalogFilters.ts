import { useEffect, useState } from "react";

const sorts = ["lastUsed", "createdAt", "title", "artist", "key"] as const;
export type SongSort = typeof sorts[number];
const defaults = { search: "", artistFilter: "all", keyFilter: "all", sortBy: "lastUsed" as SongSort };

function readFilters(key: string | null) {
  if (!key) return defaults;
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) || "null");
    if (saved && typeof saved.search === "string" && typeof saved.artistFilter === "string" &&
        typeof saved.keyFilter === "string" && sorts.includes(saved.sortBy)) {
      return saved as typeof defaults;
    }
  } catch {
    // Private browsing may disable storage. Keep filters in memory in that case.
  }
  return defaults;
}

// The owning catalog is keyed by account and church, so a scope change also
// resets results, in-flight requests and edit dialogs.
export function useSongCatalogFilters(scope: string | null) {
  const key = scope && `tchurch:song-filters:v1:${scope}`;
  const [filters, setFilters] = useState(() => readFilters(key));
  const hasFilters = (Object.keys(defaults) as (keyof typeof defaults)[]).some((name) => filters[name] !== defaults[name]);
  useEffect(() => {
    if (!key) return;
    try {
      if (hasFilters) sessionStorage.setItem(key, JSON.stringify(filters));
      else sessionStorage.removeItem(key);
    } catch {
      // Filtering still works when storage is unavailable.
    }
  }, [filters, hasFilters, key]);

  return {
    ...filters,
    setSearch: (search: string) => setFilters((current) => ({ ...current, search })),
    setArtistFilter: (artistFilter: string) => setFilters((current) => ({ ...current, artistFilter })),
    setKeyFilter: (keyFilter: string) => setFilters((current) => ({ ...current, keyFilter })),
    setSortBy: (sortBy: SongSort) => setFilters((current) => ({ ...current, sortBy })),
    clearFilters: () => setFilters(defaults),
    hasFilters,
  };
}
