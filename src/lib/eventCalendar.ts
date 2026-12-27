export interface CalendarEventInput {
  id: string;
  title: string;
  date: string | Date;
  endDate?: string | Date | null;
  location?: string | null;
}

export function utcStamp(value: string | Date) {
  if (typeof value === "string") {
    const date = /^(\d{4}-\d{2}-\d{2})(?:T|$)/.exec(value);
    if (!date) return null;
    const day = new Date(date[1]);
    if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== date[1]) return null;
  }
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime()) || parsed.getUTCFullYear() > 9999 || parsed.getUTCFullYear() < 1) return null;
  return parsed.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
}

export function escapeText(value: string) {
  return value.trim().replace(/\\/g, "\\\\").replace(/\r\n?|\n/g, "\\n")
    .replace(/\p{Cc}/gu, " ").replace(/[,;]/g, "\\$&");
}

// RFC 5545 limits each physical line to 75 octets, including the continuation space.
export function foldLine(line: string) {
  const encoder = new TextEncoder();
  let width = 0;
  let text = "";
  for (const character of line) {
    const size = encoder.encode(character).length;
    if (width + size > 75) {
      text += "\r\n ";
      width = 1;
    }
    text += character;
    width += size;
  }
  return text;
}

export function buildEventCalendar(event: CalendarEventInput, now = new Date()): string | null {
  const start = utcStamp(event.date);
  const end = event.endDate == null ? null : utcStamp(event.endDate);
  const stamp = utcStamp(now);
  if (!event.id.trim() || !event.title.trim() || !start || !stamp ||
    (event.endDate != null && (!end || end <= start))) return null;

  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Tchurch//Agenda//ES", "BEGIN:VEVENT",
    "UID:" + escapeText(event.id) + "@tchurchapp.com",
    "DTSTAMP:" + stamp, "DTSTART:" + start,
    ...(end ? ["DTEND:" + end] : []),
    "SUMMARY:" + escapeText(event.title),
    ...(event.location?.trim() ? ["LOCATION:" + escapeText(event.location)] : []),
    "END:VEVENT", "END:VCALENDAR", "",
  ].map(foldLine).join("\r\n");
}
