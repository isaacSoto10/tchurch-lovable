export function toCalendarQueryDate(value: Date) {
  if (Number.isNaN(value.getTime())) throw new Error("Invalid calendar date");

  return [
    value.getFullYear(),
    String(value.getMonth() + 1).padStart(2, "0"),
    String(value.getDate()).padStart(2, "0"),
  ].join("-");
}

export function agendaDay(value: string) {
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  return toCalendarQueryDate(date) === value ? date : null;
}

export function shiftAgendaMonth(value: Date, offset: number) {
  const last = new Date(value.getFullYear(), value.getMonth() + offset + 1, 0);
  last.setDate(Math.min(value.getDate(), last.getDate()));
  return last;
}
