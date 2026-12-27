import { describe, expect, it } from "vitest";
import { assignmentExportState, buildAssignmentCalendar } from "./assignmentCalendar";

const now = new Date("2030-09-14T02:00:00Z");
const shift = {
  serviceId: "svc", date: "2030-09-15T10:00:00-05:00", title: "Música, oración\r\nATTENDEE:foo",
  positions: ["Piano"], updatedAt: "2030-09-13T14:26:00Z", duration: 72, cancelled: false,
};

describe("personal calendar", () => {
  it("keeps one appointment per service, local roles and UTC instants without mutating input", () => {
    const text = buildAssignmentCalendar([shift, { ...shift, positions: ["Voz", "Piano"] }], now)!;
    expect(text.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(text).toContain("DTSTART:20300915T150000Z\r\nDTEND:20300915T161200Z");
    expect(text).toContain("DESCRIPTION:Piano · Voz");
    expect(text).not.toContain("\r\nATTENDEE:");
    expect(shift.positions).toEqual(["Piano"]);
    expect(buildAssignmentCalendar([{ ...shift, date: "bad" }])).toBeNull();
  });
  it("preserves a date-only Sunday without shifting it to the previous evening", () => {
    const date = "2030-09-15T00:00:00.000Z";
    const { exportable } = assignmentExportState([{ ...shift, date }], {}, new Date(2030, 8, 15, 12).getTime());
    expect(buildAssignmentCalendar(exportable)).toContain("DTSTART;VALUE=DATE:20300915");
    expect(buildAssignmentCalendar(exportable)).not.toContain("DTEND:");
  });
  it("preserves UID and increments sequence on reschedule/cancellation", () => {
    const changed = { ...shift, updatedAt: "2030-09-14T04:26:00Z", cancelled: true };
    const first = buildAssignmentCalendar([shift], now)!;
    const next = buildAssignmentCalendar([changed], now)!;
    const property = (text: string, key: string) => text.split("\r\n").find(line => line.startsWith(key));
    expect(property(next, "UID")).toEqual(property(first, "UID"));
    expect(Number(property(next, "SEQUENCE")!.split(":")[1])).toBeGreaterThan(Number(property(first, "SEQUENCE")!.split(":")[1]));
    expect(next).toContain("STATUS:CANCELLED");
  });
  it("compares timestamps rather than date strings and ignores unconfirmed cancellations", () => {
    const { history } = assignmentExportState([shift], {}, now.getTime());
    const state = (values: typeof shift[]) => assignmentExportState(values, history, now.getTime());
    expect(state([]).changes).toHaveLength(0);
    expect(state([{ ...shift, date: "2030-09-15T15:00:00Z" }]).changes).toHaveLength(0);
    expect(state([{ ...shift, date: "2030-09-15T16:00:00Z" }]).changes).toHaveLength(1);
    expect(state([{ ...shift, cancelled: true }]).exportable).toHaveLength(1);
    expect(assignmentExportState([{ ...shift, cancelled: true }], {}, now.getTime()).exportable).toHaveLength(0);
  });
});
