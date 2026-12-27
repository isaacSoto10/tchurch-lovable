import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Runtime } from "./common";
import { Studies } from "./studies";
import { Visitors, Weekly } from "./care";
import { blankWeek } from "./templates";
import { choose, destinations, fromSource, stepDays, validMaterial, type Catalog, type Shelf } from "./model";

const material = {
  id: "libro",
  title: "Prueba",
  author: "Autor",
  type: "Libro",
  topic: "Gracia",
  href: "/biblioteca/libro/",
  units: [
    { id: "seccion-1", name: "Inicio" },
    { id: "seccion-2", name: "Lectura" },
  ],
  tracks: [{ n: 1, name: "Audio", time: 77, unit: "seccion-2" }],
};
const catalog: Catalog = {
  version: 1,
  entries: [material],
  books: Array.from({ length: 66 }, (_, j) => ({
    name: j === 42 ? "Juan" : "Libro " + j,
    chapters: [20],
    lbla: [21],
  })),
};

function view(request: Runtime["request"], query = "tab=studies"): Runtime {
  return { request, query, lang: "es", native: false, go: vi.fn(), save: vi.fn(), Code: () => null };
}
function shelf(): Shelf {
  return {
    churchId: "church",
    churchName: "Iglesia",
    admin: true,
    groups: [{ id: "group", name: "Música" }],
    catalog,
    backup: false,
    source: null,
    plans: [],
    varones: true,
  };
}
beforeEach(() => {
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
    configurable: true,
    value: function () {
      this.open = true;
    },
  });
  Object.defineProperty(HTMLDialogElement.prototype, "close", {
    configurable: true,
    value: function () {
      this.open = false;
    },
  });
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
    configurable: true,
    value: () => undefined,
  });
});
afterEach(() => cleanup());

describe("formation and care", () => {
  it("keeps the selected section and the correct track across date changes", () => {
    const w = fromSource(blankWeek("es"), catalog, new URLSearchParams("vp=libro&pista=1"))!;
    expect(w.unit).toBe("seccion-2");
    expect(validMaterial(w, catalog)).toBe(true);
    expect(destinations(w, catalog, "es").map((d) => d.url)).toEqual([
      "https://varonespodcast.com/biblia/?version=ambas&libro=43&capitulo=1&versiculo=14",
      "https://varonespodcast.com/biblioteca/libro/#seccion-2",
      "https://varonespodcast.com/biblioteca/libro/?pista=1&segundo=0#audiolibro",
    ]);
    expect(stepDays("2027-03-08", 7)).toBe("2027-03-15");
    expect(choose(w, material, "seccion-1").audio).toBe(false);
    expect(fromSource(w, catalog, new URLSearchParams("vp=https://example.invalid/"))).toBeNull();
  });
  it("keeps private progress selected, then resumes at the next unread week after re-entry", async () => {
    const data = shelf();
    const week = choose(blankWeek("es"), material);
    data.admin = false;
    data.groups = [];
    data.plans = [
      {
        id: "plan",
        ministryId: "group",
        groupName: "Música",
        title: "Serie",
        firstDay: "2026-12-27",
        canEdit: false,
        completed: [],
        met: [],
        published: true,
        revision: 1,
        weeks: [week, { ...week, name: "Otra semana" }],
        sermonId: null,
        sermon: null,
      },
    ];
    const request = vi.fn(async (_path: string, body?: unknown) => {
      if (body) data.plans[0].completed = [0];
      return { ...data };
    });
    const rt = view(request as Runtime["request"], "tab=studies&plan=plan");
    const app = render(<Studies rt={rt} />);
    fireEvent.click(await screen.findByText("Marcar como leída"));
    expect(await screen.findByText("Marcar sin leer")).toBeVisible();
    expect(screen.queryByText("Confirmar reunión realizada")).toBeNull();
    expect(request).toHaveBeenCalledWith("/formation", {
      action: "reading",
      id: "plan",
      week: 0,
      checked: true,
    });
    app.unmount();
    render(<Studies rt={rt} />);
    await screen.findByText("Marcar como leída");
    expect(document.querySelector('[data-week="2"]')).toHaveAttribute("aria-pressed", "true");
  });
  it("previews a sermon privately and never notifies on cancel", async () => {
    const data = shelf();
    data.source = { id: "msg", title: "Sermón de la iglesia", scripture: "Juan 1:14" };
    const request = vi.fn(async () => data);
    render(<Studies rt={view(request as Runtime["request"], "tab=studies&sermon=msg")} />);
    fireEvent.click(await screen.findByText("Revisar y publicar"));
    const modal = await screen.findByRole("dialog");
    expect(modal.querySelector("input")).not.toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    expect(request.mock.calls).toHaveLength(1);
  });
  it("shows a contact queue only after an authorized response and requires consent for manual entry", async () => {
    const request = vi.fn(async () => ({
      churchId: "a",
      churchName: "A",
      slug: "a",
      userId: "admin",
      enabled: true,
      owners: [],
      visits: [],
    }));
    render(<Visitors rt={view(request as Runtime["request"])} />);
    fireEvent.click(await screen.findByText("Registrar visita"));
    const box = await screen.findByRole("checkbox");
    expect(box).toBeRequired();
    expect(box).not.toBeChecked();
    fireEvent.click(screen.getByText("Guardar visita"));
    expect(request).toHaveBeenCalledTimes(1);
  });
  it("retries the weekly report without displaying another week's data", async () => {
    const request = vi.fn().mockRejectedValueOnce(new Error("network")).mockResolvedValue({
      churchId: "a",
      churchName: "Iglesia",
      services: 4,
      accepted: 12,
      pending: 3,
      declined: 1,
      requests: 2,
      onTime: 2,
      unanswered: 0,
      overdue: 0,
      planned: 3,
      meetings: 2,
      groups: 2,
    });
    render(<Weekly rt={view(request as Runtime["request"])} />);
    fireEvent.click(await screen.findByText("Reintentar"));
    await screen.findByText("Turnos aceptados");
    fireEvent.click(screen.getByText("Anterior"));
    await waitFor(() => expect(request).toHaveBeenCalledTimes(3));
    expect(request.mock.calls[0][0]).not.toEqual(request.mock.calls[2][0]);
  });
});
