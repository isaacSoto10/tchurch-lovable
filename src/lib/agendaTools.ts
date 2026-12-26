function normalizeSearch(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

export function matchesAgendaSearch(query: string, ...fields: (string | null | undefined)[]) {
  const search = normalizeSearch(query);
  if (!search) return true;
  const text = normalizeSearch(fields.filter(Boolean).join(" "));
  return search.split(/\s+/).every((part) => text.includes(part));
}

export function eventDirectionsUrl(location?: string | null, apple = false): string | null {
  const place = location?.trim().replace(/\s+/g, " ");
  if (!place || !/\p{L}/u.test(place) || /(?:\b[a-z][a-z0-9+.-]*:|\/\/|www\.)/i.test(place)) return null;
  const normalized = normalizeSearch(place);
  if (/^(?:n\/?a|tbd|pendiente|por (?:confirmar|definir|anunciar)|sin (?:ubicacion|direccion)|en linea|virtual|zoom|online|via zoom|google meet|teams|youtube|facebook live)$/.test(normalized)) return null;
  const destination = encodeURIComponent(place);
  return apple
    ? "https://maps.apple.com/?daddr=" + destination
    : "https://www.google.com/maps/dir/?api=1&destination=" + destination;
}

type AvailabilityInput = {
  date: string | Date;
  endDate?: string | Date | null;
  registrationEnabled?: boolean | null;
  capacity?: number | null;
  registrationSummary?: { totalPeople?: number | null } | null;
};

export function eventAvailability(event: AvailabilityInput, nowMs = Date.now()) {
  const start = new Date(event.date).getTime();
  const end = new Date(event.endDate || event.date).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start)
    return { open: false, remaining: null, label: "Fecha por confirmar" };
  if (end < nowMs) return { open: false, remaining: null, label: "Finalizado" };
  if (event.registrationEnabled === false) return { open: false, remaining: null, label: "Registro cerrado" };
  const capacity = event.capacity;
  if (capacity == null) return { open: true, remaining: null, label: "Registro abierto" };
  const count = event.registrationSummary?.totalPeople;
  if (!Number.isSafeInteger(capacity) || capacity <= 0 || count == null || !Number.isSafeInteger(count) || count < 0)
    return { open: false, remaining: null, label: "Cupo por confirmar" };
  const remaining = Math.max(0, capacity - count);
  const label = remaining === 0 ? "Cupo completo" : remaining === 1 ? "Queda 1 lugar" : "Quedan " + remaining + " lugares";
  return { open: remaining > 0, remaining, label };
}
