// All routes use the existing session / bearer token and x-church-id.
// Errors: 400 invalid, 401/403 denied, 404 missing, 409 stale/duplicate, 429 busy.
export type Shift = {
  serviceId: string; title: string; date: string; updatedAt: string;
  positions: string[]; duration: number; cancelled: boolean;
};
export type ServiceWorkload = { userId: string; acceptedServices: number; consecutiveSundays: number };
export type Preparation = {
  serviceId: string; title: string; date: string; version: string;
  missingPositions: string[]; pendingPositions: string[]; missingMaterials: string[];
  itemCount: number; songCount: number; reviewedAt: string | null;
  changes: ("time" | "program" | "team" | "materials")[];
  affected: { userId: string; name: string }[];
};
// GET /api/services/operations[?serviceId=...]. serviceId selects detail and loads
// the full workload array for the picker (one row per member with accepted shifts).
// Otherwise readiness = next upcoming Sunday or nearest upcoming service.
// Non-planners receive neither readiness nor other people's workloads.
// accepted: a unique row per service, including archived cancellations; pending: unanswered roles only.
export type ServiceOperations = {
  churchId: string; userId: string; role: string; canPlan: boolean; generatedAt: string;
  pendingApprovals?: number;
  pending: Shift[]; accepted: Shift[]; readiness: Preparation | null; workloads: ServiceWorkload[];
};
// POST /api/services/{id}/changes; notify means notify affected members and advance the reviewed baseline.
// First use review, then only after changes and explicit confirmation use notify.
export type ReviewRequest = { action: "review" | "notify"; version: string; locale?: "es" | "en" };
export type ReviewResult = { notified: number; reviewedAt: string };
export type FlowSource = "previous" | "worship" | "prayer" | "youth" | `template:${string}`;
export type FlowItem = { title: string; type: string; duration: number | null; songId: string | null };
// GET /api/services/{id}/flow?source=previous&locale=es
export type FlowPreview = {
  source: FlowSource; sourceTitle: string; version: string; items: FlowItem[];
  currentCount: number; alreadyIncluded: boolean;
};
// POST /api/services/{id}/flow; services:write required for both preview and apply.
export type FlowRequest = { source: FlowSource; locale: "es" | "en"; version: string; mode: "append" | "replace" };
export type FlowResult = { applied: number };
// GET /api/services/{id}/offline. Planners or personally assigned members only.
// Cache only this payload scoped to church + user. No roster, notes, media URLs or tokens.
export type ServiceOffline = {
  churchId: string; userId: string; serviceId: string; title: string; date: string;
  savedAt: string; items: (FlowItem & { key: string | null; lyrics: string | null })[];
  missingMaterials: string[];
};
