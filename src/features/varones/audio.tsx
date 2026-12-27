"use client";
import { memo, useCallback, useEffect, useState } from "react";
import type { LibraryRuntime } from "./runtime";
import type { LibraryEntry, LibraryTrack } from "./contract";
import { Icon } from "./icons";
import { useClock } from "./player";
import { Transport, rates, resumePoint } from "./transport";
import { Cover, Save, Share, Study } from "./tools";
import { audioPath, bookPath, duration, normalized, number, sourceUrl, studyPath } from "./routes";

export function AudioPanel({
  entry: e,
  rt,
  t,
  canPrepare,
}: {
  entry: LibraryEntry;
  rt: LibraryRuntime;
  t: Transport;
  canPrepare: boolean;
}) {
  const es = rt.lang === "es",
    tracks = e.tracks!;
  const state = useClock(t);
  const query = new URLSearchParams(rt.query);
  const trackParam = number(query.get("pista"), 0, tracks.length);
  const timeParam = number(query.get("segundo"), 0);
  const requested = trackParam > 0 && timeParam < tracks[trackParam - 1].time;
  const current = state.entry?.id === e.id;
  const initial = current ? { n: state.n, second: state.time, speed: state.speed } : resumePoint(rt.scope, e);
  const [choice, setChoice] = useState<{ n: number; second: number; speed: number } | null>(() => {
    if (
      requested &&
      (!current || state.n !== trackParam || (query.has("segundo") && Math.abs(state.time - timeParam) > 2))
    )
      return { n: trackParam, second: timeParam, speed: initial.speed };
    return null;
  });
  const selected = choice || (!current ? initial : null);

  const [prefs, setPrefs] = useState(false);
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => {
    if (typeof state.stopAt !== "number") return;
    const tick = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [state.stopAt]);
  const n = selected?.n ?? state.n,
    track = tracks[n - 1] || tracks[0];
  const length = selected ? track.time : state.length || track.time;
  const time = selected?.second ?? state.time;
  const speed = selected?.speed ?? state.speed;
  const playing = !selected && !state.paused;
  const waiting = !selected && state.waiting;
  const error = selected ? null : state.error;
  const timer = state.stopAt;
  const take = (value: number, second = 0, play = true) => {
    if (!tracks[value - 1]) return;
    setChoice(null);
    t.start(e, value, second, play);
    if (selected && speed !== t.snapshot().speed) t.rate(speed);
  };
  function play() {
    if (selected) take(n, time);
    else t.toggle();
  }
  function seek(value: number) {
    const sec = Math.max(0, Math.min(value, length));
    if (selected) setChoice({ n, second: sec, speed });
    else t.seek(sec);
  }
  const skip = (by: number) => {
    const next = n + by;
    if (!tracks[next - 1]) return;
    if (selected && !current) setChoice({ n: next, second: 0, speed });
    else take(next, 0, playing);
  };
  const presetSpeed = selected?.speed;
  const presetTime = selected?.second;
  const selectTrack = useCallback(
    (value: number) => {
      if (value === n && presetTime == null) {
        t.toggle();
        return;
      }
      setChoice(null);
      t.start(e, value, value === n ? presetTime || 0 : 0);
      if (presetSpeed !== undefined && presetSpeed !== t.snapshot().speed) t.rate(presetSpeed);
    },
    [t, e, n, presetSpeed, presetTime],
  );
  const label = error
    ? es
      ? "Reintentar audio"
      : "Retry audio"
    : waiting
      ? es
        ? "Cancelar carga"
        : "Cancel loading"
      : playing
        ? es
          ? "Pausar"
          : "Pause"
        : es
          ? "Reproducir"
          : "Play";
  const timerLabel =
    timer === "end"
      ? es
        ? "Al terminar la pista"
        : "End of track"
      : typeof timer === "number"
        ? duration(Math.ceil((timer - clock) / 1000))
        : es
          ? "Temporizador"
          : "Sleep timer";
  return (
    <section className="vp-audio vp-stack" aria-label={es ? "Audiolibro" : "Audiobook"}>
      <div className="vp-console">
        <Cover priority entry={e} />
        <div className="vp-stack">
          <div>
            <p className="vp-eyebrow">
              {e.author} · {es ? "Pista" : "Track"} {n} / {tracks.length}
            </p>
            <h1>{e.title}</h1>
            <h2 aria-live="polite">{track.name}</h2>
          </div>
          <div className="vp-time">
            <input
              type="range"
              data-vp="seek"
              aria-label={es ? "Posición del audio" : "Audio position"}
              min="0"
              step="1"
              max={length}
              value={Math.floor(Math.min(length, time))}
              aria-valuetext={duration(time) + " / " + duration(length)}
              style={{ backgroundSize: Math.min(100, (time / length) * 100) + "% 5px" }}
              onChange={(ev) => seek(Number(ev.target.value))}
            />
            <div className="vp-line">
              <span>{duration(time)}</span>
              <span>{duration(length)}</span>
            </div>
          </div>
          <div className="vp-transport">
            <button
              type="button"
              className="vp-icon"
              data-vp="previous"
              aria-label={es ? "Pista anterior" : "Previous track"}
              onClick={() => skip(-1)}
              disabled={n === 1}
            >
              <Icon name="prev" />
            </button>
            <button
              type="button"
              className="vp-icon vp-skip"
              aria-label={es ? "Retroceder 15 segundos" : "Back 15 seconds"}
              onClick={() => seek(time - 15)}
            >
              <Icon name="reverse" size={30} />
              <small>15</small>
            </button>
            <button
              type="button"
              className="vp-icon vp-play"
              data-vp="play"
              title={label}
              aria-label={label}
              onClick={play}
            >
              <Icon size={26} name={error ? "forward" : waiting ? "close" : playing ? "pause" : "play"} />
            </button>
            <button
              type="button"
              className="vp-icon vp-skip"
              aria-label={es ? "Avanzar 15 segundos" : "Forward 15 seconds"}
              onClick={() => seek(time + 15)}
            >
              <Icon name="forward" size={30} />
              <small>15</small>
            </button>
            <button
              type="button"
              className="vp-icon"
              data-vp="next"
              aria-label={es ? "Pista siguiente" : "Next track"}
              disabled={n === tracks.length}
              onClick={() => skip(1)}
            >
              <Icon name="next" />
            </button>
          </div>
          <div className="vp-status" role="status">
            {error
              ? error === "offline"
                ? es
                  ? "Sin conexión. El audio requiere internet."
                  : "Offline. Audio needs internet."
                : es
                  ? "No se pudo iniciar el audio. Toca para reintentar."
                  : "Audio unavailable. Tap to retry."
              : waiting
                ? es
                  ? "Cargando pista…"
                  : "Loading track…"
                : selected && time > 0
                  ? (es ? "Continuar desde " : "Resume at ") + duration(time)
                  : !selected && state.ended
                    ? es
                      ? "Pista finalizada"
                      : "Track finished"
                    : ""}
          </div>
          <div className="vp-settings">
            <label>
              <span className="vp-sr">{es ? "Velocidad" : "Speed"}</span>
              <select
                aria-label={es ? "Velocidad" : "Speed"}
                data-vp="rate"
                value={speed}
                onChange={(ev) => {
                  const speed = Number(ev.target.value);
                  if (selected) setChoice({ n, second: time, speed });
                  else t.rate(speed);
                }}
              >
                {rates.map((r) => (
                  <option key={r} value={r}>
                    {r}×
                  </option>
                ))}
              </select>
            </label>
            <button type="button" data-vp="continuous" aria-pressed={state.continuous} onClick={t.continuous}>
              {state.continuous && <Icon name="check" size={14} />}
              {es ? "Continuo" : "Continuous"}
            </button>
            <button
              type="button"
              data-vp="timer"
              aria-pressed={!!timer}
              aria-expanded={prefs}
              onClick={() => setPrefs(!prefs)}
            >
              <Icon name="clock" size={17} />
              {timerLabel}
            </button>
          </div>
          {prefs && (
            <div
              className="vp-settings"
              role="group"
              aria-label={es ? "Detener reproducción" : "Stop playback"}
            >
              {([5, 10, 15, 30, 45, 60, "end", null] as const).map((item) => (
                <button
                  type="button"
                  key={item ?? "off"}
                  onClick={() => {
                    t.timer(item);
                    setClock(Date.now());
                    setPrefs(false);
                  }}
                >
                  {item === "end"
                    ? es
                      ? "Final de pista"
                      : "End of track"
                    : item
                      ? item + " min"
                      : es
                        ? "Desactivar"
                        : "Turn off"}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="vp-line">
        <div className="vp-actions">
          {track.unit && (
            <button
              type="button"
              className="vp-btn vp-dark"
              data-vp="reader"
              onClick={() => rt.go(bookPath(e.id, track.unit))}
            >
              <Icon name="book" />
              {es ? "Leer esta sección" : "Read section"}
            </button>
          )}
          <Save
            rt={rt}
            place={{ id: e.id, title: e.title, label: e.author, kind: "audio", path: audioPath(e.id) }}
          />
          <Share
            rt={rt}
            title={track.name + " · " + duration(time)}
            url={sourceUrl(e, null, n, time)}
            caption={es ? "Compartir minuto" : "Share timestamp"}
          />
        </div>
        {canPrepare && e.study && <Study rt={rt} href={studyPath(e.id, { pista: n })} />}
      </div>
      <TrackList tracks={tracks} es={es} n={n} playing={playing} onSelect={selectTrack} />
    </section>
  );
}

// Isolate the searchable track index from playback ticks, including 200+ track books.
const TrackList = memo(function TrackList({
  tracks,
  es,
  n,
  playing,
  onSelect,
}: {
  tracks: LibraryTrack[];
  es: boolean;
  n: number;
  playing: boolean;
  onSelect: (v: number) => void;
}) {
  const [search, filter] = useState("");
  const terms = normalized(search).split(/\s+/).filter(Boolean);
  const matched = terms.length
    ? tracks.filter((tr) => terms.every((word) => normalized(tr.n + " " + tr.name).includes(word)))
    : tracks;
  return (
    <>
      <div className="vp-line">
        <h2>
          {es ? "Pistas" : "Tracks"} <small>{tracks.length}</small>
        </h2>
        <label className="vp-search">
          <Icon name="search" />
          <input
            type="search"
            data-vp="track-query"
            value={search}
            onChange={(ev) => filter(ev.target.value)}
            placeholder={es ? "Buscar pista" : "Find a track"}
            aria-label={es ? "Buscar pista" : "Find a track"}
          />
        </label>
      </div>
      {!matched.length && (
        <p role="status">{es ? "No encontramos pistas con esa búsqueda." : "No matching tracks."}</p>
      )}
      <ol className="vp-tracks">
        {matched.map((tr) => (
          <li key={tr.n}>
            <button
              type="button"
              aria-current={n === tr.n ? "true" : undefined}
              data-track={tr.n}
              onClick={() => onSelect(tr.n)}
            >
              <span>
                {tr.n === n ? (
                  <Icon name={playing ? "pause" : "play"} size={16} />
                ) : (
                  String(tr.n).padStart(2, "0")
                )}
              </span>
              <strong>{tr.name}</strong>
              <time>{duration(tr.time)}</time>
            </button>
          </li>
        ))}
      </ol>
    </>
  );
});
