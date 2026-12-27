"use client";
import { createContext, useContext, useSyncExternalStore } from "react";
import type { Transport } from "./transport";

type PlayerContext = { transport: Transport; active: boolean };
export const Playback = createContext<PlayerContext | null>(null);
export const usePlayer = () => useContext(Playback);
export function useClock(t: Transport) {
  return useSyncExternalStore(t.listen, t.snapshot, t.snapshot);
}
