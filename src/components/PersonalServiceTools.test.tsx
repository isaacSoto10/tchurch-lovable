import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AssignmentCalendar } from "./AssignmentCalendar";
import { OfflineService, OfflineServiceLibrary } from "./OfflineService";

const mocks = vi.hoisted(() => ({
  fetch: vi.fn(), share: vi.fn(), refresh: vi.fn(), actor: "one", role: "MEMBER",
  date: "2040-03-04T15:00:00Z", cancelled: false,
}));
vi.mock("@/hooks/useAppAuth", () => ({ useAppAuth: () => ({ userId: mocks.actor }) }));
vi.mock("@/providers/ChurchProvider", () => ({ useChurch: () => ({ selectedChurch: { id: "church", role: mocks.role } }) }));
vi.mock("@/hooks/useApi", () => ({ useApi: () => ({ fetchApi: mocks.fetch }) }));
vi.mock("@/lib/exportEventCalendar", () => ({ shareCalendarFile: mocks.share }));
vi.mock("@/hooks/useServiceOperations", () => ({
  useServiceOperations: () => ({
    refresh: mocks.refresh,
    data: { accepted: [{ serviceId: "svc", title: "Reunión", positions: ["Voz"], date: mocks.date,
      updatedAt: "2039-12-01T09:00:00Z", duration: 45, cancelled: mocks.cancelled }] },
  }),
}));
const packet = {
  id: "tmp", serviceId: "svc", churchId: "church", title: "Reunión", date: "2040-03-04T15:00:00Z",
  savedAt: new Date().toISOString(), missingMaterials: ["Anuncio"], items: [
    { type: "song", title: "Entrada", duration: 5, lyrics: "Texto de prueba", key: "G" },
  ],
};

describe("service material and personal calendar", () => {
  beforeEach(() => {
    localStorage.clear();
    mocks.actor = "one";
    mocks.date = "2040-03-04T15:00:00Z";
    mocks.cancelled = false;
    mocks.share.mockReset().mockResolvedValue(true);
    mocks.fetch.mockReset().mockResolvedValue(packet);
  });
  afterEach(cleanup);
  it("exports only after tapping, keeps cancellations and reports time changes since the last completed share", async () => {
    const view = render(<AssignmentCalendar />);
    expect(mocks.share).not.toHaveBeenCalled();
    const exportButton = screen.getByText(/Exportar turnos/);
    mocks.share.mockResolvedValueOnce(false);
    await act(async () => { fireEvent.click(exportButton); });
    expect(localStorage.length).toBe(0);
    await act(async () => { fireEvent.click(exportButton); });
    expect(localStorage.length).toBe(1);
    mocks.date = "2040-03-04T18:00:00Z";
    view.rerender(<AssignmentCalendar revision={1} />);
    expect(screen.getByText(/Cambios desde/)).toBeInTheDocument();
    mocks.cancelled = true;
    view.rerender(<AssignmentCalendar revision={2} />);
    expect(screen.getByText(/Cancelado/)).toBeInTheDocument();
    await act(async () => { fireEvent.click(exportButton); });
    expect(mocks.share.mock.calls.at(-1)?.[0]).toContain("STATUS:CANCELLED");
  });
  it("shows missing materials and lets the owner read a copy on another screen without making requests", async () => {
    const view = render(<OfflineService serviceId="svc" />);
    fireEvent.click(screen.getByText("Guardar programa"));
    await screen.findByText(/Materiales pendientes/);
    view.unmount();
    const library = render(<OfflineServiceLibrary />);
    fireEvent.click(screen.getByText(/Programas guardados/));
    fireEvent.click(screen.getByText("Ver copia guardada"));
    fireEvent.click(screen.getByText("Letra y acordes"));
    expect(screen.getByText("Texto de prueba")).toBeInTheDocument();
    expect(mocks.fetch).toHaveBeenCalledOnce();
    mocks.actor = "other";
    library.rerender(<OfflineServiceLibrary />);
    expect(screen.queryByText("Texto de prueba")).toBeNull();
  });
  it("discards a response received after the principal changed and removes a copy if access was revoked", async () => {
    let finish!: (value: unknown) => void;
    mocks.fetch.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const view = render(<OfflineService serviceId="svc" />);
    fireEvent.click(screen.getByText("Guardar programa"));
    mocks.actor = "other";
    view.rerender(<OfflineService serviceId="svc" />);
    await act(async () => finish(packet));
    expect(localStorage.length).toBe(0);
    fireEvent.click(screen.getByText("Guardar programa"));
    const update = await screen.findByText("Actualizar copia");
    mocks.fetch.mockRejectedValueOnce({ status: 403 });
    fireEvent.click(update);
    await waitFor(() => expect(localStorage.length).toBe(0));
    expect(screen.getByRole("alert")).toHaveTextContent(/No hay acceso/);
  });
});
