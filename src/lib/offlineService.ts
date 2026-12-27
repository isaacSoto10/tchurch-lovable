import { z } from "zod";

const storagePrefix = "tchurch.personal-planning.v1:";
const offlineLifetime = 7 * 24 * 60 * 60 * 1000;
const validDate = z.string().refine(value => Number.isFinite(Date.parse(value)));

// Do not persist raw service responses. Only this read-only, server-filtered projection is allowed.
const packetSchema = z.object({
  serviceId: z.string().min(1), churchId: z.string().min(1), date: validDate, savedAt: validDate,
  title: z.string().min(1).max(512),
  items: z.array(z.object({
    title: z.string().max(1024), type: z.string().max(80),
    duration: z.number().nonnegative().nullable(), key: z.string().max(64).nullable(),
    lyrics: z.string().max(200_000).nullable(),
  })).max(500),
  missingMaterials: z.array(z.string().max(1024)).max(500),
});

export type OfflinePacket = z.infer<typeof packetSchema>;
export type PlanningScope = { accountId: string; churchId: string; role: string };

export function planningKey(scope: PlanningScope, serviceId: string | null) {
  return storagePrefix + JSON.stringify([scope.accountId, scope.churchId, scope.role, serviceId]);
}

function getPlanningKeys() {
  const entries: { key: string; scope: PlanningScope; serviceId: string | null }[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key?.startsWith(storagePrefix)) continue;
    try {
      const [accountId, churchId, role, serviceId] = JSON.parse(key.slice(storagePrefix.length));
      if (typeof accountId !== "string" || typeof churchId !== "string" || typeof role !== "string") continue;
      if (serviceId !== null && typeof serviceId !== "string") continue;
      entries.push({ key, scope: { accountId, churchId, role }, serviceId });
    } catch { /* Ignore malformed keys without trusting them. */ }
  }
  return entries;
}

export function purgePlanningStorage(accountId?: string) {
  for (const entry of getPlanningKeys()) {
    if (!accountId || entry.scope.accountId === accountId) localStorage.removeItem(entry.key);
  }
}

export function reconcilePlanningStorage(accountId: string, churches: readonly { id: string; role: string }[]) {
  try {
    const roles = new Map(churches.map(church => [church.id, church.role]));
    for (const entry of getPlanningKeys()) {
      if (entry.scope.accountId === accountId && roles.get(entry.scope.churchId) !== entry.scope.role) {
        localStorage.removeItem(entry.key);
      }
    }
  } catch { /* Storage availability does not determine membership. */ }
}

function scopedPacket(scope: PlanningScope, serviceId: string, data: unknown) {
  const parsed = packetSchema.safeParse(data);
  if (!parsed.success || !scope.accountId || !scope.role || parsed.data.serviceId !== serviceId || parsed.data.churchId !== scope.churchId) return null;
  const age = Date.now() - Date.parse(parsed.data.savedAt);
  return age < -300_000 || age > offlineLifetime ? null : parsed.data;
}

export function saveOfflineService(scope: PlanningScope, serviceId: string, data: unknown) {
  const packet = scopedPacket(scope, serviceId, data);
  if (!packet) throw new Error("No pudimos verificar el programa.");
  localStorage.setItem(planningKey(scope, serviceId), JSON.stringify(packet));
  return packet;
}

export function removeOfflineService(scope: PlanningScope, serviceId: string) {
  localStorage.removeItem(planningKey(scope, serviceId));
}

export function readOfflineService(scope: PlanningScope, serviceId: string) {
  try {
    const key = planningKey(scope, serviceId);
    const text = localStorage.getItem(key);
    if (!text) return null;
    const packet = scopedPacket(scope, serviceId, JSON.parse(text));
    if (!packet) localStorage.removeItem(key);
    return packet;
  } catch { return null; }
}

export function offlineServiceList(accountId: string, churchId: string, role: string | null, serviceId?: string) {
  try {
    return getPlanningKeys().flatMap(entry => {
      if (!entry.serviceId || entry.scope.accountId !== accountId || entry.scope.churchId !== churchId ||
        (role && entry.scope.role !== role) || (serviceId && entry.serviceId !== serviceId)) return [];
      const packet = readOfflineService(entry.scope, entry.serviceId);
      return packet ? [{ scope: entry.scope, packet }] : [];
    }).sort((a, b) => Date.parse(b.packet.savedAt) - Date.parse(a.packet.savedAt));
  } catch { return []; }
}
