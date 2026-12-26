type ProgramItem = {
  title?: string | null;
  type?: string | null;
  position?: number | null;
  duration?: number | null;
  songId?: string | null;
  song?: { title?: string | null } | null;
};

type TeamAssignment = {
  position?: string | null;
  role?: string | null;
  memberName?: string | null;
  user?: { firstName?: string | null; lastName?: string | null } | null;
  responseStatus?: string | null;
  confirmed?: boolean | null;
};

type PlanningService = {
  title: string;
  type?: string | null;
  items?: readonly ProgramItem[] | null;
  assignments?: readonly TeamAssignment[] | null;
};

export type PreparationFilter = "all" | "no-team" | "no-songs" | "pending" | "declined" | "ready";

function normalize(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

export function matchesServiceSearch(service: PlanningService, query: string) {
  const terms = normalize(query).split(" ").filter(Boolean);
  if (!terms.length) return true;
  const values = [
    service.title, service.type,
    ...(service.items ?? []).flatMap((item) => [item.title, item.song?.title]),
    ...(service.assignments ?? []).flatMap((member) => [
      member.position, member.role, member.memberName, member.user?.firstName, member.user?.lastName,
    ]),
  ];
  const text = normalize(values.join(" "));
  return terms.every((term) => text.includes(term));
}

export function isProgramSong(item: ProgramItem) {
  return item.type?.toLowerCase() === "song" || Boolean(item.songId || item.song);
}

function assignmentStatus(assignment: TeamAssignment) {
  return assignment.responseStatus || (assignment.confirmed ? "accepted" : "pending");
}

export function matchesPreparation(service: PlanningService, filter: PreparationFilter) {
  // A summary row may omit one or both collections. Missing data cannot prove absence.
  switch (filter) {
    case "all": return true;
    case "no-team": return service.assignments?.length === 0;
    case "no-songs": return Array.isArray(service.items) && !service.items.some(isProgramSong);
    case "ready": return Boolean(service.items?.some(isProgramSong) && service.assignments?.length &&
      service.assignments.every(member => assignmentStatus(member) === "accepted"));
    case "pending":
    case "declined":
      return service.assignments?.some(assignment => assignmentStatus(assignment) === filter) ?? false;
  }
}

function oneLine(text?: string | null) {
  return text?.replace(/\s+/g, " ").trim() ?? "";
}

export function formatServiceProgram(service: PlanningService, dateLabel = "", language: "es" | "en" = "es") {
  if (!service.items?.length) return "";
  const english = language === "en";
  const rows = service.items.map((item, index) => ({ item, order: item.position ?? index }))
    .sort((a, b) => a.order - b.order);
  let total = 0;
  const lines = rows.map(({ item }, index) => {
    const title = oneLine(item.title) || oneLine(item.song?.title) || (english ? "Untitled" : "Sin título");
    const duration = item.duration;
    const minutes = typeof duration === "number" && Number.isFinite(duration) && duration > 0 ? duration : 0;
    total += minutes;
    return `${index + 1}. ${title}${minutes ? ` · ${minutes} min` : ""}`;
  });
  const heading = [oneLine(service.title), oneLine(dateLabel)].filter(Boolean).join(" · ");
  const label = english ? "Total planned time" : "Tiempo programado";
  return [heading, ...lines, `${label}: ${Number(total.toFixed(2))} min`].join("\n");
}
