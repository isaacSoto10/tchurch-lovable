import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PreparationPanel, TodayActions, VolunteerWorkload } from "./ServiceOperations";
import type { Preparation, ServiceOperations, Shift } from "@/lib/service-operations-contract";
import { todayActions, volunteerLoad } from "@/lib/serviceOperations";

const mocks = vi.hoisted(() => ({
  role: "ADMIN", refresh: vi.fn(), fetchApi: vi.fn(),
  data: undefined as ServiceOperations | undefined, failed: false,
}));
vi.mock("@/providers/ChurchProvider", () => ({
  useChurch: () => ({ selectedChurch: { id: "church", role: mocks.role } }),
}));
vi.mock("@/hooks/useAppAuth", () => ({ useAppAuth: () => ({ userId: "session" }) }));
vi.mock("@/hooks/useApi", () => ({ useApi: () => ({ fetchApi: mocks.fetchApi }) }));
vi.mock("@/hooks/useServiceOperations", () => ({
  useServiceOperations: () => ({ data: mocks.data, loading: false, failed: mocks.failed, refresh: mocks.refresh }),
}));

const prep: Preparation = {
  title: "Reunión", serviceId: "service", date: "2030-01-06T10:00:00Z", version: "v2",
  missingPositions: ["Bajo"], pendingPositions: ["Cámara"], missingMaterials: ["Acordes"],
  itemCount: 5, songCount: 2, reviewedAt: "2029-12-30T12:00:00Z", changes: ["program"],
  affected: [{ name: "Ana Prueba", userId: "ana" }],
};
const shift: Shift = { serviceId: "service", title: "Domingo", date: "2030-01-06", updatedAt: "2030-01-05", duration: 75, cancelled: false, positions: ["Voz", "Piano"] };
function operations(): ServiceOperations {
  return {
    churchId: "church", userId: "member", role: mocks.role, canPlan: true, generatedAt: "2029-12-30",
    pending: [], accepted: [], readiness: prep, workloads: [{ userId: "ana", acceptedServices: 5, consecutiveSundays: 4 }],
  };
}

const review = (onTab = vi.fn()) => <PreparationPanel expanded serviceId="service" onTab={onTab} />;
beforeEach(() => {
  mocks.role = "ADMIN";
  mocks.refresh.mockReset();
  mocks.fetchApi.mockReset().mockResolvedValue({ notified: 1, reviewedAt: "2030-01-01" });
  mocks.data = operations();
  mocks.failed = false;
});
afterEach(cleanup);

describe("Hoy", () => {
  it("lleva al responsable al equipo y al cierre de preparación del servicio correcto", () => {
    render(<MemoryRouter><TodayActions /></MemoryRouter>);
    expect(screen.getByRole("link", { name: /puesto sin cubrir/ })).toHaveAttribute("href", "/app/services/service?tab=team");
    expect(screen.getByRole("link", { name: /Revisar preparación/ })).toHaveAttribute("href", "/app/services/service?tab=review");
    expect(screen.getByText("Seguimiento de visitas")).toHaveAttribute("href", "/app/visitors");
    expect(screen.getByText("Resumen semanal")).toHaveAttribute("href", "/app/weekly");
  });

  it("enlaza las solicitudes pendientes solo para administración", () => {
    const data = { ...operations(), pendingApprovals: 2 };
    const path = "/app/users?filter=pending";
    expect(todayActions(data).some(action => action.to === path)).toBe(true);
    expect(todayActions({ ...data, role: "PLANNER" }).some(action => action.to === path)).toBe(false);
    expect(todayActions({ ...data, pendingApprovals: 0 }).some(action => action.to === path)).toBe(false);
  });

  it("conserva ambos roles y omite tareas de coordinación, vencidas o canceladas", () => {
    mocks.role = "MEMBER";
    const data = { ...operations(), canPlan: false, pending: [shift], accepted: [
      { ...shift, date: "2029-01-01", title: "Anterior" }, { ...shift, cancelled: true, title: "Cancelado" }, shift,
    ] };
    const actions = todayActions(data, new Date(2030, 0, 6, 12));
    expect(actions.map(item => item.to)).toEqual(["/app/my-assignments", "/app/services/service?tab=flow"]);
    expect(actions[1].detail).toMatch(/Voz, Piano/);
    mocks.data = data;
    render(<MemoryRouter><TodayActions />{review()}</MemoryRouter>);
    expect(screen.queryByText("Resumen semanal")).toBeNull();
    expect(screen.queryByText("Revisión del servicio")).toBeNull();
    expect(screen.getByText("Estudios en grupo")).toHaveAttribute("href", "/app/training?tab=studies");
  });

  it("no presenta una caída del servidor como si no hubiera pendientes", () => {
    mocks.data = undefined;
    mocks.failed = true;
    render(<MemoryRouter><TodayActions /></MemoryRouter>);
    fireEvent.click(screen.getByText("Reintentar"));
    expect(mocks.refresh).toHaveBeenCalledOnce();
    expect(screen.queryByText("No tienes turnos próximos.")).toBeNull();
  });
});

describe("Revisión del servicio", () => {
  it("permite guardar la primera revisión sin notificar", async () => {
    mocks.data = { ...operations(), readiness: { ...prep, reviewedAt: null, changes: [], affected: [] } };
    render(review());
    fireEvent.click(screen.getByText("Guardar revisión"));
    await screen.findByText("Revisión guardada sin enviar avisos.");
    expect(JSON.parse(mocks.fetchApi.mock.calls[0][1].body)).toEqual({ action: "review", version: "v2", locale: "es" });
  });

  it("presenta la lista, permite cancelar y envía solo la versión que se confirmó", async () => {
    render(review());
    fireEvent.click(screen.getByText("Revisar aviso (1)"));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText("Ana Prueba")).toBeInTheDocument();
    fireEvent.click(dialog.getByText("Cancelar"));
    expect(mocks.fetchApi).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Revisar aviso (1)"));
    fireEvent.click(screen.getByText("Enviar aviso"));
    await screen.findByText("Aviso enviado a una persona.");
    expect(mocks.fetchApi).toHaveBeenCalledOnce();
    const [path, options] = mocks.fetchApi.mock.calls[0];
    expect(path).toBe("/services/service/changes");
    expect(options).toMatchObject({ method: "POST", churchId: "church" });
    expect(JSON.parse(options.body)).toEqual({ action: "notify", version: "v2", locale: "es" });
  });

  it("obliga a revisar de nuevo si el programa cambió durante la confirmación", () => {
    const view = render(review());
    fireEvent.click(screen.getByText("Revisar aviso (1)"));
    mocks.data = { ...operations(), readiness: { ...prep, version: "v3" } };
    view.rerender(review());
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent("El servicio cambió");
    expect(mocks.fetchApi).not.toHaveBeenCalled();
  });

  it("actualiza un conflicto sin volver a enviar por su cuenta", async () => {
    mocks.fetchApi.mockRejectedValueOnce({ status: 409 });
    render(review());
    fireEvent.click(screen.getByText("Revisar aviso (1)"));
    fireEvent.click(screen.getByText("Enviar aviso"));
    expect(await screen.findByRole("alert")).toHaveTextContent("ya no está vigente");
    expect(mocks.fetchApi).toHaveBeenCalledOnce();
    expect(mocks.refresh).toHaveBeenCalledOnce();
  });
});

it("muestra servicios, sin duplicar por función, y advierte al cuarto domingo", () => {
  const { rerender } = render(<VolunteerWorkload serviceId="service" userId="ana" />);
  expect(screen.getByText(/5 servicios aceptados · 4 domingos consecutivos/)).toBeInTheDocument();
  expect(screen.getByText(/ofrecerle descanso/)).toBeInTheDocument();
  rerender(<VolunteerWorkload serviceId="service" userId="otro" />);
  expect(screen.getByText(/0 servicios aceptados/)).toBeInTheDocument();
  expect(screen.queryByText(/ofrecerle descanso/)).toBeNull();
  expect(volunteerLoad([{ userId: "otro", acceptedServices: 4, consecutiveSundays: 3 }], "otro").warning).toBe(false);
});
