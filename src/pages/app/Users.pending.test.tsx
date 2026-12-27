import { MemoryRouter } from "react-router-dom";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import Users from "./Users";

const fixtures = vi.hoisted(() => ({
  church: { id: "church", role: "ADMIN" }, toast: vi.fn(),
  request: vi.fn(async () => ({ members: [
    { id: "first", firstName: "Jorge", status: "APPROVED" },
    { id: "second", firstName: "Ana", status: "PENDING" },
  ] })),
}));
vi.mock("@/providers/ChurchProvider", () => ({ useChurch: () => ({ selectedChurch: fixtures.church }) }));
vi.mock("@/components/ui/use-toast", () => ({ useToast: () => ({ toast: fixtures.toast }) }));
vi.mock("@/hooks/useApi", () => ({ useApi: () => ({ fetchApi: fixtures.request }) }));
vi.mock("@/lib/appRoutePreloaders", () => ({ preloadAppRoute: vi.fn() }));

it("opens the pending member queue from Today without filtering the complete directory by default", async () => {
  render(<MemoryRouter initialEntries={["/app/users?filter=pending"]}><Users /></MemoryRouter>);
  await screen.findByText("Ana");
  expect(screen.queryByText("Jorge")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Pendientes/ })).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(screen.getByRole("button", { name: /Todos/ }));
  expect(screen.getByText("Jorge")).toBeInTheDocument();
  expect(fixtures.request).toHaveBeenCalledOnce();
});
