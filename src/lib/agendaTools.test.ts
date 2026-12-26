import { describe, expect, it } from "vitest";
import { matchesAgendaSearch, eventAvailability, eventDirectionsUrl } from "./agendaTools";
import { buildEventCalendar } from "./eventCalendar";

const now = new Date("2030-03-01T00:00:00Z");
const event = {
  id: "fixture", date: "2030-03-01T18:15:00-06:00", endDate: "2030-03-01T20:15:00-06:00",
  title: "Oración", location: "Auditorio A & B", registrationEnabled: true,
};

describe("agenda", () => {
  it("matches words across fields without case, spacing or accent sensitivity", () => {
    expect(matchesAgendaSearch("  ORACION  jose ", event.title, null, "José")).toBe(true);
    expect(matchesAgendaSearch("jose maria", "José")).toBe(false);
  });
  it("only creates directions for physical destinations on a fixed host", () => {
    for (const place of ["", "   ", "https://test.invalid", "javascript:alert(1)", "Zoom", "En línea", "Por confirmar", "N/A"]) {
      expect(eventDirectionsUrl(place)).toBeNull();
    }
    const apple = new URL(eventDirectionsUrl(event.location, true)!);
    expect(apple.origin).toBe("https://maps.apple.com");
    expect(apple.searchParams.get("daddr")).toBe(event.location);
    expect(new URL(eventDirectionsUrl(event.location)!).searchParams.get("destination")).toBe(event.location);
  });
  it("uses people, including guests, and does not assume missing counts are zero", () => {
    const available = (data: Partial<Parameters<typeof eventAvailability>[0]>) => eventAvailability({ ...event, ...data }, now.getTime());
    expect(available({}).open).toBe(true);
    expect(available({ registrationEnabled: false }).open).toBe(false);
    expect(available({ capacity: 20 }).open).toBe(false);
    expect(available({ capacity: 20, registrationSummary: { totalPeople: 19 } })).toMatchObject({ open: true, remaining: 1 });
    expect(available({ capacity: 20, registrationSummary: { totalPeople: 21 } })).toMatchObject({ open: false, remaining: 0 });
    expect(eventAvailability(event, Date.parse("2030-03-02T01:00:00Z")).open).toBe(true);
    expect(eventAvailability(event, Date.parse("2030-03-02T03:00:00Z")).open).toBe(false);
  });
  it("writes only public schedule fields, in UTC, without injectable lines or broken characters", () => {
    const input = { ...event, title: "Oración; A,B\\C\r\nBEGIN:VALARM " + "Á🕊".repeat(50), notes: "private", description: "private" };
    const text = buildEventCalendar(input, now)!;
    expect(text).toContain("DTSTART:20300302T001500Z\r\nDTEND:20300302T021500Z");
    expect(text).toContain("SUMMARY:Oración\\; A\\,B\\\\C\\nBEGIN:VALARM");
    expect(text).not.toContain("\r\nBEGIN:VALARM");
    expect(text).not.toContain("private");
    expect(text.replace(/\r\n /g, "")).toContain("Á🕊".repeat(50));
    expect(text.split("\r\n").every(line => new TextEncoder().encode(line).length <= 75)).toBe(true);
    expect(text.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(buildEventCalendar({ ...event, endDate: undefined }, now)).not.toContain("DTEND");
    expect(buildEventCalendar({ ...event, endDate: "2030-02-30" }, now)).toBeNull();
    expect(buildEventCalendar({ ...event, endDate: event.date }, now)).toBeNull();
  });
});
