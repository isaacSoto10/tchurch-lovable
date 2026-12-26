import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toCalendarQueryDate } from "@/lib/calendar";
import Calendar from "./Calendar";

const fixture = vi.hoisted(() => ({ fetchApi: vi.fn(), church: "qa", actor: "member" }));
vi.mock("@/hooks/useApi", () => ({ useApi: () => ({ fetchApi: fixture.fetchApi }) }));
vi.mock("@/providers/ChurchProvider", () => ({ useChurch: () => ({ selectedChurch: { id: fixture.church } }) }));
vi.mock("@/hooks/useAppAuth", () => ({ useAppAuth: () => ({ userId: fixture.actor }) }));
vi.mock("@/lib/appRoutePreloaders", () => ({ preloadAppRoute: vi.fn() }));

function Detail() {
  const navigate = useNavigate();
  return <button onClick={() => navigate(-1)}>Volver</button>;
}

function catalog() {
  return <MemoryRouter initialEntries={["/app/calendar"]}><Routes>
    <Route path="/app/calendar" element={<Calendar />} />
    <Route path="/app/events/:id" element={<Detail />} />
  </Routes></MemoryRouter>;
}

const date = toCalendarQueryDate(new Date()) + "T11:00:00";
const agenda = {
  services: [{ id: "s", title: "Servicio familiar", date }],
  events: Array.from({ length: 5 }, (_, i) => ({ id: String(i), title: "Reunión " + i, date, location: "Auditorio José" })),
};

describe("agenda interactiva", () => {
  beforeEach(() => {
    sessionStorage.clear();
    fixture.church = "qa";
    fixture.actor = "member";
    fixture.fetchApi.mockReset().mockResolvedValue(agenda);
  });

  it("shows every activity for the selected day and restores filters for this church and user only", async () => {
    const view = render(catalog());
    await screen.findByText("Reunión 4");
    const selectedDay = screen.getByRole("button", { name: /6 actividades/ });
    expect(selectedDay).toHaveAttribute("aria-pressed", "true");
    expect(selectedDay).toHaveAttribute("aria-current", "date");
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "reunion jose" } });
    fireEvent.click(screen.getByRole("button", { name: "Eventos" }));
    fireEvent.click(screen.getByText("Reunión 4"));
    fireEvent.click(screen.getByRole("button", { name: "Volver" }));
    await screen.findByText("Reunión 4");
    expect(screen.getByRole("searchbox")).toHaveValue("reunion jose");
    for (const name of ["Lista", "Eventos"]) expect(screen.getByRole("button", { name })).toHaveAttribute("aria-pressed", "true");
    fixture.church = "other";
    view.rerender(catalog());
    expect(screen.getByRole("searchbox")).toHaveValue("");
    fixture.actor = "other";
    fixture.church = "qa";
    view.rerender(catalog());
    expect(screen.getByRole("searchbox")).toHaveValue("");
    await screen.findByText("Reunión 4");
  });

  it("ignores an outdated response, hides stale activities on error and allows a fresh retry", async () => {
    let finish!: (data: unknown) => void;
    fixture.fetchApi.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
      .mockRejectedValueOnce(new Error("Offline"));
    render(catalog());
    expect(screen.getByRole("status", { name: /Cargando/ })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Ir a fecha"), { target: { value: "2028-01-31" } });
    await screen.findByRole("alert");
    expect(fixture.fetchApi.mock.calls[0][1].signal.aborted).toBe(true);
    await act(async () => finish(agenda));
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.queryByText(/No hay actividades/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Reintentar/ }));
    await screen.findByText(/No hay actividades/);
    fireEvent.click(screen.getByRole("button", { name: "Mes siguiente" }));
    fireEvent.click(screen.getByRole("button", { name: "Mes siguiente" }));
    await waitFor(() => expect(screen.getByLabelText("Ir a fecha")).toHaveValue("2028-03-29"));
    expect(fixture.fetchApi).toHaveBeenLastCalledWith(expect.stringMatching(/^\/calendar\?start=2028-02-\d\d&end=2028-04-\d\d$/),
      expect.objectContaining({ cache: "no-store", churchId: "qa" }));
  });
});
