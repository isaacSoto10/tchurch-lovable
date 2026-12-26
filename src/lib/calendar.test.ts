import { describe, expect, it } from "vitest";
import { agendaDay, shiftAgendaMonth, toCalendarQueryDate } from "./calendar";

describe("calendar query dates", () => {
  it("uses the backend YYYY-MM-DD contract without a time component", () => {
    expect(toCalendarQueryDate(new Date(2026, 0, 4, 23, 45))).toBe("2026-01-04");
    expect(toCalendarQueryDate(new Date(2026, 10, 9, 0, 15))).toBe("2026-11-09");
  });

  it("rejects invalid dates", () => {
    expect(() => toCalendarQueryDate(new Date(Number.NaN))).toThrow("Invalid calendar date");
  });
});

describe("agenda local", () => {
  it("round-trips local dates and clamps the 31st to the last day of the next month", () => {
    expect(agendaDay("2026-02-29")).toBeNull();
    expect(agendaDay("bad")).toBeNull();
    expect(toCalendarQueryDate(shiftAgendaMonth(agendaDay("2028-01-31")!, 1))).toBe("2028-02-29");
    expect(toCalendarQueryDate(shiftAgendaMonth(agendaDay("2027-03-31")!, -1))).toBe("2027-02-28");
    expect(toCalendarQueryDate(shiftAgendaMonth(agendaDay("2026-12-31")!, 1))).toBe("2027-01-31");
    expect(toCalendarQueryDate(agendaDay("2026-03-08")!)).toBe("2026-03-08");
  });
});
