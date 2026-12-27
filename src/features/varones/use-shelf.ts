import { useState, useEffect } from "react";
import { shelfEvent } from "./shelf";
export function useShelfEvents() {
  const [revision, update] = useState(0);
  useEffect(() => {
    const refresh = () => update((n) => n + 1);
    window.addEventListener(shelfEvent, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(shelfEvent, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);
  return revision;
}
