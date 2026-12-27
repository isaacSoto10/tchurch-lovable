import type { Shift } from "./service-operations-contract";
import { escapeText, foldLine, utcStamp } from "./eventCalendar";

export function uniqueShifts(shifts: readonly Shift[]) {
  const byService = new Map<string, Shift>();
  for (const row of shifts) {
    if (!row.serviceId?.trim() || !row.title?.trim() || !utcStamp(row.date) || !utcStamp(row.updatedAt)) continue;
    const previous = byService.get(row.serviceId);
    const elapsed = previous ? Date.parse(row.updatedAt) - Date.parse(previous.updatedAt) : 1;
    if (elapsed < 0) continue;
    const positions = elapsed === 0 ? [...previous!.positions, ...row.positions] : row.positions;
    byService.set(row.serviceId, {
      ...row, positions: [...new Set(positions.filter(Boolean))],
      cancelled: row.cancelled || (elapsed === 0 && !!previous?.cancelled),
    });
  }
  return [...byService.values()].sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
}

function allDayKey(value: string) {
  return /^\d{4}-\d{2}-\d{2}(?:T00:00(?::00(?:\.0+)?)?(?:Z|\+00:00))?$/.test(value)
    ? value.slice(0, 10).replace(/-/g, "") : null;
}

export function endOfShiftDay(value: string) {
  return allDayKey(value) ? new Date(value.slice(0, 10) + "T23:59:59.999").getTime() : Date.parse(value);
}

export function buildAssignmentCalendar(shifts: readonly Shift[], now = new Date()): string | null {
  const stamp = utcStamp(now);
  if (!stamp) return null;
  const rows = uniqueShifts(shifts);
  if (!rows.length) return null;
  const events = rows.flatMap(row => {
    const dateOnly = allDayKey(row.date);
    const end = !dateOnly && row.duration > 0 ? utcStamp(new Date(Date.parse(row.date) + row.duration * 60_000)) : null;
    // RFC 5545 uses signed 32-bit integers. Anchor version seconds at 2000.
    const sequence = Math.min(2147483647, Math.max(0, Math.floor((Date.parse(row.updatedAt) - Date.UTC(2000, 0, 1)) / 1000)));
    return [
      "BEGIN:VEVENT", "UID:service-" + escapeText(row.serviceId) + "@tchurchapp.com",
      "DTSTAMP:" + stamp, "LAST-MODIFIED:" + utcStamp(row.updatedAt), "SEQUENCE:" + sequence,
      dateOnly ? "DTSTART;VALUE=DATE:" + dateOnly : "DTSTART:" + utcStamp(row.date),
      ...(end ? ["DTEND:" + end] : []),
      "SUMMARY:" + escapeText(row.title),
      ...(row.positions.length ? ["DESCRIPTION:" + escapeText(row.positions.join(" · "))] : []),
      "STATUS:" + (row.cancelled ? "CANCELLED" : "CONFIRMED"), "END:VEVENT",
    ];
  });
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Tchurch//Asignaciones//ES",
    ...events, "END:VCALENDAR", "",
  ].map(foldLine).join("\r\n");
}

export type ShiftHistory = Record<string, { date: string; cancelled: boolean }>;

export function assignmentExportState(shifts: readonly Shift[], before: ShiftHistory, now = Date.now()) {
  const changes: Shift[] = [];
  const exportable: Shift[] = [];
  const history: ShiftHistory = Object.create(null);
  for (const row of uniqueShifts(shifts)) {
    const previous = Object.prototype.hasOwnProperty.call(before, row.serviceId) ? before[row.serviceId] : undefined;
    // Never infer cancellation from a missing, paginated or out-of-window row.
    const changed = previous && (Date.parse(previous.date) !== Date.parse(row.date) || previous.cancelled !== row.cancelled);
    const ahead = Math.max(endOfShiftDay(row.date), previous ? endOfShiftDay(previous.date) : 0) >= now;
    if (changed && ahead) changes.push(row);
    if (!ahead || (row.cancelled && !previous)) continue;
    exportable.push(row);
    history[row.serviceId] = { date: row.date, cancelled: row.cancelled };
  }
  return { changes, exportable, history };
}
