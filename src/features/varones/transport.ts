import type { LibraryEntry } from "./contract";
import { site, type Scope } from "./runtime";
import { audioPath, duration, safeKey } from "./routes";
import { readValue, remember, writeValue, type Spot } from "./shelf";

export const rates = [0.75, 1, 1.25, 1.5, 1.75, 2];
export type MediaState = {
  entry: LibraryEntry | null;
  n: number;
  time: number;
  length: number;
  paused: boolean;
  waiting: boolean;
  speed: number;
  continuous: boolean;
  stopAt: number | "end" | null;
  error: "offline" | "load" | "blocked" | null;
  ended: boolean;
};
const blank: MediaState = {
  entry: null,
  n: 1,
  time: 0,
  length: 0,
  paused: true,
  waiting: false,
  speed: 1,
  continuous: true,
  stopAt: null,
  error: null,
  ended: false,
};
export function trackURL(e: LibraryEntry, n: number) {
  const track = e.tracks?.[n - 1];
  const expected = "/audio/" + e.id + "-" + String(n).padStart(2, "0") + ".mp3";
  if (
    !safeKey(e.id) ||
    e.external ||
    !track ||
    track.n !== n ||
    track.src !== expected ||
    !Number.isSafeInteger(n)
  )
    return null;
  return site + expected;
}
export function resumePoint(s: Scope, item: LibraryEntry): Spot {
  const spot = readValue<Spot>(s, "audio:" + item.id, { n: 1, second: 0, speed: 1, ended: false });
  const track = item.tracks?.[spot.n - 1];
  const n = track?.n === spot.n && Number.isSafeInteger(spot.n) ? spot.n : 1;
  return {
    n: spot.ended && item.tracks?.[n] ? n + 1 : n,
    second: !spot.ended && track && spot.second > 0 && spot.second < track.time ? spot.second : 0,
    speed: rates.includes(spot.speed) ? spot.speed : 1,
    ended: !!spot.ended,
  };
}

// A single lazy audio element owns the playback clock. The app shell observes only presence, never time ticks.
export class Transport {
  private state: MediaState = blank;
  private audio?: HTMLAudioElement;
  private subs = new Set<() => void>();
  private presence = new Set<() => void>();
  private interval?: ReturnType<typeof setInterval>;
  private requested = 0;
  private lastSaved = 0;
  private pending: number | null = null;
  private release?: () => void;
  private lastSecond = 0;
  constructor(private scope: Scope) {}
  snapshot = () => this.state;
  isActive = () => !!this.state.entry;
  listen = (fn: () => void) => {
    this.subs.add(fn);
    return () => {
      this.subs.delete(fn);
    };
  };
  observe = (fn: () => void) => {
    this.presence.add(fn);
    return () => {
      this.presence.delete(fn);
    };
  };
  private set(next: Partial<MediaState>) {
    const current = this.isActive();
    this.state = { ...this.state, ...next };
    this.subs.forEach((fn) => fn());
    if (current !== this.isActive()) this.presence.forEach((fn) => fn());
  }
  private capture = () => {
    const s = this.state;
    if (!s.entry) return;
    this.lastSaved = Date.now();
    const second = Math.floor(this.pending ?? s.time);
    writeValue(this.scope, "audio:" + s.entry.id, { n: s.n, second, speed: s.speed, ended: s.ended }, false);
    const follow = s.ended && s.entry.tracks?.[s.n];
    const next = follow ? s.n + 1 : s.n;
    remember(this.scope, {
      id: s.entry.id,
      kind: "audio",
      title: s.entry.title,
      path: audioPath(s.entry.id, next, s.ended ? 0 : second),
      label: follow
        ? "Siguiente · " + follow.name
        : s.ended
          ? "Terminada"
          : "Pista " + s.n + " · " + duration(second),
    });
  };
  private syncPosition = () => {
    const a = this.audio;
    if (!a || !this.state.entry || !Number.isFinite(a.duration) || a.duration <= 0) return;
    if (this.pending != null) {
      const second = this.pending < a.duration ? this.pending : 0;
      try {
        a.currentTime = second;
        this.pending = null;
      } catch {
        return;
      }
    }
    this.set({ length: a.duration, time: a.currentTime });
  };
  private expire = () => {
    const until = this.state.stopAt;
    if (typeof until === "number" && until <= Date.now()) {
      this.timer(null);
      this.pause();
      return true;
    }
    return false;
  };
  private makeAudio() {
    if (this.audio) return this.audio;
    const a = new Audio();
    this.audio = a;
    a.preload = "none";
    a.setAttribute("data-varones-audio", "");
    const valid = () => this.audio === a && !!this.state.entry && (!a.currentSrc || a.currentSrc === a.src);
    const events: Record<string, () => void> = {
      loadedmetadata: () => {
        if (valid()) {
          this.syncPosition();
          a.playbackRate = this.state.speed;
        }
      },
      durationchange: () => {
        if (valid() && a.readyState > 0) this.syncPosition();
      },
      playing: () => {
        if (valid() && !a.paused) {
          this.set({ paused: false, waiting: false, ended: false, error: null });
          this.claimMedia();
        }
      },
      waiting: () => {
        if (valid() && !a.paused) this.set({ waiting: true });
      },
      canplay: () => {
        if (valid()) this.set({ waiting: false });
      },
      pause: () => {
        if (valid() && a.paused && !a.ended && !this.state.ended) {
          this.set({ paused: true, waiting: false });
          this.capture();
        }
      },
      error: () => {
        if (valid() && a.error) {
          this.set({ paused: true, waiting: false, error: navigator.onLine === false ? "offline" : "load" });
          this.capture();
        }
      },
      timeupdate: () => {
        if (!valid() || this.pending !== null || this.expire()) return;
        if (Math.abs(a.currentTime - this.lastSecond) < 0.2 && !a.ended) return;
        this.lastSecond = a.currentTime;
        this.set({ time: a.currentTime });
        if (Date.now() - this.lastSaved >= 5000) this.capture();
      },
      ended: () => {
        if (!valid() || !a.ended) return;
        const s = this.state;
        this.set({ paused: true, waiting: false, ended: true, time: s.length });
        this.capture();
        if (s.stopAt === "end") {
          this.timer(null);
          return;
        }
        if (!this.expire() && s.continuous && s.entry?.tracks?.[s.n]) this.start(s.entry, s.n + 1, 0);
      },
    };
    for (const [event, fn] of Object.entries(events)) a.addEventListener(event, fn);
    const other = (e: Event) => {
      if (e.target !== a && e.target instanceof HTMLMediaElement) this.pause();
    };
    const visibility = () => {
      this.expire();
      if (document.hidden) this.capture();
    };
    window.addEventListener("pagehide", this.capture);
    document.addEventListener("visibilitychange", visibility);
    document.addEventListener("play", other, true);
    this.release = () => {
      window.removeEventListener("pagehide", this.capture);
      document.removeEventListener("visibilitychange", visibility);
      document.removeEventListener("play", other, true);
      for (const [event, fn] of Object.entries(events)) a.removeEventListener(event, fn);
    };
    return a;
  }
  private claimMedia() {
    if (!this.state.entry || !("mediaSession" in navigator)) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: this.state.entry.tracks?.[this.state.n - 1]?.name || this.state.entry.title,
        album: this.state.entry.title,
        artist: this.state.entry.author,
      });
      navigator.mediaSession.setActionHandler("play", () => this.resume());
      navigator.mediaSession.setActionHandler("pause", () => this.pause());
      navigator.mediaSession.setActionHandler("previoustrack", () => this.step(-1));
      navigator.mediaSession.setActionHandler("nexttrack", () => this.step(1));
      navigator.mediaSession.setActionHandler("seekbackward", () => this.jump(-15));
      navigator.mediaSession.setActionHandler("seekforward", () => this.jump(15));
    } catch {
      /* Some embedded engines only support play/pause. */
    }
  }
  private play() {
    const a = this.audio;
    if (!a) return;
    const ticket = ++this.requested;
    window.dispatchEvent(new Event("tc:vp-play"));
    for (const el of Array.from(document.querySelectorAll<HTMLMediaElement>("audio,video")))
      if (el !== a && !el.paused) el.pause();
    this.set({ waiting: true, error: null, ended: false });
    a.playbackRate = this.state.speed;
    void a.play().catch((e) => {
      if (ticket !== this.requested || a !== this.audio) return;
      this.set({
        waiting: false,
        paused: true,
        error: navigator.onLine === false ? "offline" : e?.name === "NotAllowedError" ? "blocked" : "load",
      });
    });
  }
  start = (entry: LibraryEntry, n = 1, second = 0, autoplay = true) => {
    const url = trackURL(entry, n);
    if (!url || !this.scope.accountId || !this.scope.churchId) return;
    const a = this.makeAudio();
    const prev = this.state;
    this.capture();
    this.requested++;
    a.pause();
    const length = entry.tracks![n - 1].time;
    const time = second >= 0 && second < length ? second : 0;
    this.pending = time || null;
    this.lastSecond = 0;
    const speed = prev.entry?.id === entry.id ? prev.speed : resumePoint(this.scope, entry).speed;
    this.set({
      ...blank,
      entry,
      n,
      length,
      time,
      speed,
      continuous: readValue(this.scope, "continuous", true),
      stopAt: prev.stopAt,
    });
    a.src = url;
    a.playbackRate = speed;
    this.capture();
    if (autoplay) this.play();
  };
  resume = () => {
    const s = this.state;
    if (!s.entry) return;
    if (s.error === "load" || s.error === "offline") {
      this.start(s.entry, s.n, s.time);
      return;
    }
    if (s.ended) this.seek(0);
    this.play();
  };
  pause = () => {
    if (!this.audio) return;
    this.requested++;
    this.audio.pause();
    if (this.state.entry) {
      this.set({ paused: true, waiting: false, time: this.pending ?? this.audio.currentTime });
      this.capture();
    }
  };
  toggle = () => {
    if (!this.state.entry) return;
    if (this.state.paused && !this.state.waiting) this.resume();
    else this.pause();
  };
  seek = (n: number) => {
    const a = this.audio;
    if (!a || !Number.isFinite(n)) return;
    const time = Math.max(0, Math.min(this.state.length, n));
    this.pending = time;
    this.set({ time, ended: false });
    this.syncPosition();
    this.capture();
  };
  jump = (by: number) => this.seek(this.state.time + by);
  step = (by: number) => {
    const { entry, n, paused } = this.state;
    if (entry?.tracks?.[n + by - 1]) this.start(entry, n + by, 0, !paused);
  };
  rate = (speed: number) => {
    if (!rates.includes(speed)) return;
    if (this.audio) this.audio.playbackRate = speed;
    this.set({ speed });
    this.capture();
  };
  continuous = () => {
    this.set({ continuous: !this.state.continuous });
    writeValue(this.scope, "continuous", this.state.continuous, false);
  };
  timer = (minutes: number | "end" | null) => {
    if (this.interval) clearInterval(this.interval);
    this.interval = undefined;
    this.set({ stopAt: typeof minutes === "number" ? Date.now() + minutes * 60000 : minutes });
    if (typeof minutes === "number") this.interval = setInterval(this.expire, 1000);
  };
  close = (discard = false) => {
    if (!discard) this.capture();
    ++this.requested;
    this.release?.();
    this.release = undefined;
    const a = this.audio;
    this.audio = undefined;
    if (a) {
      a.pause();
      a.removeAttribute("src");
      a.load();
    }
    if (this.interval) clearInterval(this.interval);
    this.interval = undefined;
    this.pending = null;
    if (this.state.entry && typeof navigator !== "undefined" && "mediaSession" in navigator) {
      for (const action of [
        "play",
        "pause",
        "previoustrack",
        "nexttrack",
        "seekforward",
        "seekbackward",
      ] as const) {
        try {
          navigator.mediaSession.setActionHandler(action, null);
        } catch {
          /* Unsupported action */
        }
      }
      try {
        navigator.mediaSession.metadata = null;
      } catch {
        /* Unsupported */
      }
    }
    this.set(blank);
  };
}
