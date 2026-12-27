import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Training from "./Training";

const api = vi.hoisted(() => vi.fn());
const church = vi.hoisted(() => ({ id: "local-a" }));
vi.mock("@/hooks/useApi", () => ({ useApi: () => ({ fetchApi: api }) }));
vi.mock("@/hooks/useAppAuth", () => ({ useAppAuth: () => ({ userId: "person" }) }));
vi.mock("@/providers/ChurchProvider", () => ({ useChurch: () => ({ selectedChurch: church }) }));
vi.mock("@/features/formation/native", () => ({ default: () => null, TrainingTabs: () => null }));

beforeEach(() => {
  api.mockReset();
  church.id = "local-a";
  sessionStorage.clear();
  localStorage.removeItem("tchurch_language");
});
afterEach(() => {
  cleanup();
  sessionStorage.clear();
  localStorage.removeItem("tchurch_language");
});
const page = () => (
  <MemoryRouter initialEntries={["/app/training"]}>
    <Training />
  </MemoryRouter>
);
const empty = "Todavía no hay materiales en esta sección.";
const entry = { title: "Clase de servicio", id: "item-1", category: "worship", completed: false };

describe("training materials", () => {
  it("keeps a load failure distinct from no results and retries", async () => {
    let failure = true;
    api.mockImplementation(async (path) => {
      if (path === "/training/materials" && failure) throw new Error("network");
      return [];
    });
    render(page());
    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudieron actualizar");
    expect(screen.queryByText(empty)).toBeNull();
    failure = false;
    fireEvent.click(screen.getByText("Reintentar"));
    expect(await screen.findByText(empty)).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows success only after the church-scoped save and allows a failed save to be retried", async () => {
    let writes = 0;
    api.mockImplementation(async (path, options) => {
      expect(options.churchId).toBe("local-a");
      if (path === "/training/materials/item-1/complete") {
        if (++writes === 1) throw new Error("offline");
        return { completed: true };
      }
      return path === "/training/materials" ? [entry] : [];
    });
    render(page());
    fireEvent.click(await screen.findByText("Marcar como completado"));
    expect(await screen.findByRole("alert")).toHaveTextContent("No se guardó");
    expect(screen.queryByText("Progreso guardado.")).toBeNull();
    fireEvent.click(screen.getByText("Reintentar"));
    expect(await screen.findByText("Progreso guardado.")).toBeVisible();
    expect(screen.getByText("1 / 1")).toBeVisible();
    expect(writes).toBe(2);
  });
  it("drops the previous church on a switch and honors the app language", async () => {
    localStorage.setItem("tchurch_language", "en");
    api.mockImplementation(async (path, options) =>
      options.churchId === "local-a" && path === "/training/materials" ? [entry] : [],
    );
    const ui = render(page());
    await screen.findByText(entry.title);
    church.id = "local-b";
    ui.rerender(page());
    expect(await screen.findByText("There are no materials in this section yet.")).toBeVisible();
    expect(screen.queryByText(entry.title)).toBeNull();
  });
});
