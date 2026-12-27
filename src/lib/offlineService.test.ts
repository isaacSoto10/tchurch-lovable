import { beforeEach, describe, expect, it } from "vitest";
import {
  offlineServiceList, planningKey, purgePlanningStorage, readOfflineService, reconcilePlanningStorage,
  removeOfflineService, saveOfflineService,
} from "./offlineService";

const scope = { accountId: "actor", churchId: "one", role: "MEMBER" };
const packet = {
  churchId: "one", userId: "db-actor", serviceId: "s", title: "Domingo", date: "2030-03-24T14:00:00Z",
  savedAt: new Date().toISOString(),
  items: [{ title: "Alabanza", type: "song", duration: 3, key: "C", lyrics: "[C]Texto", details: "private" }],
  missingMaterials: ["Anuncio"], notes: "private", assignments: [{ name: "private" }], videoUrl: "private",
};

describe("offline program", () => {
  beforeEach(() => localStorage.clear());
  it("persists only the permitted program and material and isolates accounts, churches and roles", () => {
    saveOfflineService(scope, "s", packet);
    expect(localStorage.getItem(planningKey(scope, "s"))).not.toContain("private");
    expect(readOfflineService(scope, "s")?.items[0].lyrics).toBe("[C]Texto");
    expect(readOfflineService({ ...scope, accountId: "other" }, "s")).toBeNull();
    expect(readOfflineService({ ...scope, role: "ADMIN" }, "s")).toBeNull();
    expect(offlineServiceList(scope.accountId, "other", scope.role)).toEqual([]);
    expect(offlineServiceList(scope.accountId, scope.churchId, null)).toHaveLength(1);
  });
  it("does not overwrite a saved program with malformed, wrong or expired data", () => {
    saveOfflineService(scope, "s", packet);
    for (const bad of [{ items: null }, { serviceId: "other" }, { churchId: "other" }, { savedAt: "1999-01-01" }]) {
      expect(() => saveOfflineService(scope, "s", { ...packet, ...bad })).toThrow();
    }
    expect(readOfflineService(scope, "s")?.title).toBe("Domingo");
    localStorage.setItem(planningKey(scope, "s"), JSON.stringify({ ...packet, savedAt: "1999-01-01" }));
    expect(readOfflineService(scope, "s")).toBeNull();
    expect(localStorage.getItem(planningKey(scope, "s"))).toBeNull();
  });
  it("purges saved materials and calendar metadata on role change, revocation and sign-out", () => {
    const other = { ...scope, accountId: "other" };
    saveOfflineService(scope, "s", packet);
    saveOfflineService(other, "s", packet);
    localStorage.setItem(planningKey(scope, null), "{}");
    reconcilePlanningStorage(scope.accountId, [{ id: scope.churchId, role: "ADMIN" }]);
    expect(localStorage.getItem(planningKey(scope, null))).toBeNull();
    expect(readOfflineService(scope, "s")).toBeNull();
    expect(readOfflineService(other, "s")).not.toBeNull();
    saveOfflineService(scope, "s", packet);
    reconcilePlanningStorage(scope.accountId, []);
    expect(readOfflineService(scope, "s")).toBeNull();
    purgePlanningStorage(scope.accountId);
    expect(readOfflineService(other, "s")).not.toBeNull();
    purgePlanningStorage();
    expect(readOfflineService(other, "s")).toBeNull();
    saveOfflineService(scope, "s", packet);
    removeOfflineService(scope, "s");
    expect(readOfflineService(scope, "s")).toBeNull();
  });
});
