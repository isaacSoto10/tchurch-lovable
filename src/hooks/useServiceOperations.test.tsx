import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { useServiceOperations } from "./useServiceOperations";

const scope = vi.hoisted(() => ({ id: "a", account: "auth-account", role: "PLANNER", request: vi.fn() }));
vi.mock("@/hooks/useApi", () => ({ useApi: () => ({ fetchApi: scope.request }) }));
vi.mock("@/hooks/useAppAuth", () => ({ useAppAuth: () => ({ userId: scope.account }) }));
vi.mock("@/providers/ChurchProvider", () => ({
  useChurch: () => ({ selectedChurch: { id: scope.id, role: scope.role } }),
}));

function renderOperations(id?: string) {
  const client = new QueryClient();
  return renderHook(() => useServiceOperations(id), {
    wrapper: ({ children }: { children: ReactNode }) =>
      <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  });
}

function reply(churchId: string, target = "plan") {
  return {
    churchId, userId: "db-person", canPlan: true, role: "PLANNER", accepted: [], pending: [], workloads: [],
    readiness: { serviceId: target },
  };
}

describe("aislamiento del resumen de servicios", () => {
  afterEach(cleanup);
  beforeEach(() => {
    scope.id = "a";
    scope.account = "auth-account";
    scope.request.mockReset();
  });

  it("descarta datos de otra iglesia o de otro servicio y permite reintentar", async () => {
    scope.request.mockResolvedValueOnce(reply("b")).mockResolvedValueOnce(reply("a", "other")).mockResolvedValueOnce(reply("a"));
    const view = renderOperations("plan");
    await waitFor(() => expect(view.result.current.failed).toBe(true));
    expect(view.result.current.data).toBeUndefined();
    expect(scope.request).toHaveBeenCalledWith("/services/operations?serviceId=plan",
      expect.objectContaining({ churchId: "a", cache: "no-store", signal: expect.any(AbortSignal) }));
    act(() => view.result.current.refresh());
    await waitFor(() => expect(scope.request).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(view.result.current.failed).toBe(true));
    expect(view.result.current.data).toBeUndefined();
    act(() => view.result.current.refresh());
    await waitFor(() => expect(view.result.current.data?.userId).toBe("db-person"));
  });

  it("no reutiliza datos de la cuenta anterior al volver a la iglesia inicial", async () => {
    scope.request.mockImplementation(async () => reply(scope.id));
    const view = renderOperations();
    await waitFor(() => expect(view.result.current.data?.churchId).toBe("a"));
    scope.id = "b";
    view.rerender();
    expect(view.result.current.data).toBeUndefined();
    await waitFor(() => expect(view.result.current.data?.churchId).toBe("b"));
    scope.account = "other-account";
    scope.id = "a";
    view.rerender();
    expect(view.result.current.data).toBeUndefined();
    await waitFor(() => expect(view.result.current.data?.churchId).toBe("a"));
    expect(scope.request).toHaveBeenCalledTimes(3);
  });
});
