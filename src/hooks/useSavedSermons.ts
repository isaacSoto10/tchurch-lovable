import { useMemo, useState, useSyncExternalStore } from "react";
import { parseSavedIds, validSermonId } from "@/lib/saved-sermons";

type Locale = "es" | "en";
const changed = "tchurch:saved-sermons-changed";

function subscribe(update: () => void) {
  window.addEventListener("storage", update);
  window.addEventListener(changed, update);
  return () => {
    window.removeEventListener("storage", update);
    window.removeEventListener(changed, update);
  };
}

// Store references only. Titles, player URLs and notes must come from the current church's library.
export function useSavedSermons(key: string | null, locale: Locale = "es") {
  const [error, setError] = useState(false);
  const raw = useSyncExternalStore(subscribe, () => {
    try {
      return key ? window.localStorage.getItem(key) : null;
    } catch {
      return null;
    }
  }, () => null);
  const ids = useMemo(() => parseSavedIds(raw), [raw]);

  function setSaved(id: string, saved: boolean) {
    if (!key || !validSermonId(id)) return;
    try {
      // Re-read the current value so a change in another tab is not silently discarded.
      const next = parseSavedIds(window.localStorage.getItem(key)).filter(value => value !== id);
      if (saved) next.unshift(id);
      if (next.length) window.localStorage.setItem(key, JSON.stringify(next));
      else window.localStorage.removeItem(key);
      setError(false);
      window.dispatchEvent(new Event(changed));
    } catch {
      setError(true);
    }
  }

  return { ids, setSaved, locale, available: Boolean(key), error };
}

export type Bookmarks = ReturnType<typeof useSavedSermons>;
