export const savedSermonView = "saved-sermons-v1";

export function savedSermonsKey(userId?: string | null, churchId?: string | null) {
  return userId && churchId ? JSON.stringify(["tchurch", userId, churchId, savedSermonView]) : null;
}

export function isSavedSermonKeyFor(key: string | null, accountId: string) {
  if (!accountId || !key?.startsWith('["tchurch",')) return false;
  try {
    const parts: unknown = JSON.parse(key);
    return Array.isArray(parts) && parts.length === 4 && parts[1] === accountId && parts[3] === savedSermonView;
  } catch {
    return false;
  }
}

export function validSermonId(value: unknown): value is string {
  return typeof value === "string" && /^[a-zA-Z0-9:_-]{1,256}$/.test(value);
}

export function parseSavedIds(raw: string | null): string[] {
  try {
    const ids: unknown = JSON.parse(raw || "[]");
    return Array.isArray(ids) ? [...new Set(ids.filter(validSermonId))] : [];
  } catch {
    return [];
  }
}
