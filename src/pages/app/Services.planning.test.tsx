import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import Services from "./Services";

const fetchApi = vi.hoisted(() => vi.fn());
vi.mock("@/components/OfflineService", () => ({ OfflineServiceLibrary: () => null }));
vi.mock("@/hooks/useApi", () => ({ useApi: () => ({ fetchApi }) }));
vi.mock("@/providers/ChurchProvider", () => ({ useChurch: () => ({ selectedChurch: { id: "church", role: "MEMBER" } }) }));

const makeService = (id: string, date: string) => ({
  id, title: "Servicio " + id, type: "Sunday Service", status: "confirmed", date,
  items: [{ id: "item-" + id, title: "Ánimo", type: "song", duration: 5, position: 1 }],
  assignments: [{ id: "assignment-" + id, position: "Batería", user: { firstName: "José" } }],
});

describe("lista de planificación", () => {
  it("keeps planning order and separate roles, without exposing unassigned or declined-only services", async () => {
    const services = [
      makeService("próximo", "2031-01-01"),
      makeService("siguiente", "2031-02-01"),
      makeService("sin asignación", "2031-03-01"),
      makeService("rechazado", "2031-04-01"),
      makeService("anterior", "2020-12-15"),
    ];
    const mine = [
      { id: "a", serviceId: "próximo", position: "Batería", responseStatus: "pending" },
      { id: "b", serviceId: "próximo", position: "Voz", responseStatus: "accepted" },
      { id: "c", serviceId: "próximo", position: "Piano", responseStatus: "declined" },
      { id: "d", serviceId: "rechazado", position: "Voz", responseStatus: "declined" },
      { id: "e", serviceId: "siguiente", position: "Voz", responseStatus: "pending" },
      { id: "f", serviceId: "anterior", position: "Voz", responseStatus: "accepted" },
    ];
    fetchApi.mockImplementation(async path => path === "/services?order=planning" ? services :
      path === "/service-assignments/mine" ? mine : []);
    render(<MemoryRouter><Services /></MemoryRouter>);
    await screen.findByText("Servicio próximo");
    expect(fetchApi).toHaveBeenCalledWith("/services?order=planning", expect.objectContaining({ cache: "no-store" }));
    expect(screen.getAllByRole("button", { name: /^Servicio / }).map(item => item.textContent))
      .toEqual(["Servicio próximo", "Servicio siguiente", "Servicio anterior"]);
    expect(screen.getByText("Batería · Pendiente")).toBeInTheDocument();
    expect(screen.getByText("Piano · Rechazada")).toBeInTheDocument();
    const search = screen.getByLabelText("Buscar servicios");
    fireEvent.change(search, { target: { value: "jose bateria animo proximo" } });
    expect(screen.getByText("Servicio próximo")).toBeInTheDocument();
    expect(screen.queryByText("Servicio siguiente")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Limpiar filtros" }));
    expect(screen.getByText("Servicio siguiente")).toBeInTheDocument();
    expect(screen.queryByText("Servicio rechazado")).not.toBeInTheDocument();
  });
});
