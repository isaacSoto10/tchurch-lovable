import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ServiceFlowTransfer } from "./ServiceFlowTransfer";

const mocks = vi.hoisted(() => ({ fetch: vi.fn(), update: vi.fn(), role: "PLANNER" }));
vi.mock("@/hooks/useApi", () => ({ useApi: () => ({ fetchApi: mocks.fetch }) }));
vi.mock("@/hooks/useAppAuth", () => ({ useAppAuth: () => ({ userId: "me" }) }));
vi.mock("@/providers/ChurchProvider", () => ({ useChurch: () => ({ selectedChurch: { id: "one", role: mocks.role } }) }));

const previous = {
  source: "previous", sourceTitle: "Domingo anterior", version: "v1", currentCount: 3, alreadyIncluded: false,
  items: [{ title: "Entrada", type: "item", duration: 4, songId: null }], assignments: ["private"],
};
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const writes = () => mocks.fetch.mock.calls.filter(([, options]) => options.method === "POST");
function show() { return render(<ServiceFlowTransfer serviceId="svc" onApplied={mocks.update} />); }

describe("preview and apply a service program", () => {
  beforeEach(() => {
    mocks.role = "PLANNER";
    mocks.update.mockReset();
    mocks.fetch.mockReset().mockImplementation(async (path: string, options) => {
      if (path === "/service-templates") return [{ id: "local", name: "Especial" }];
      if (options.method === "POST") return { applied: 1 };
      return previous;
    });
  });
  afterEach(cleanup);
  it("requires explicit confirmation and sends only the immutable source, mode, language and version", async () => {
    show();
    click("Reutilizar programa");
    await screen.findByText("Domingo anterior");
    expect(writes()).toHaveLength(0);
    fireEvent.click(screen.getByLabelText("Reemplazar el programa actual"));
    click("Revisar cambio");
    expect(screen.getByText(/Se eliminarán los 3/)).toBeInTheDocument();
    expect(writes()).toHaveLength(0);
    click("Volver");
    click("Revisar cambio");
    click("Confirmar reemplazo");
    await waitFor(() => expect(mocks.update).toHaveBeenCalledOnce());
    expect(writes()).toHaveLength(1);
    expect(writes()[0][0]).toBe("/services/svc/flow");
    expect(JSON.parse(writes()[0][1].body)).toEqual({ source: "previous", mode: "replace", locale: "es", version: "v1" });
  });
  it("ignores an earlier preview and prevents duplicate insertions", async () => {
    let resolve!: (value: unknown) => void;
    mocks.fetch.mockImplementation((path: string) => {
      if (path === "/service-templates") return Promise.resolve([]);
      if (path.includes("previous")) return new Promise(done => { resolve = done; });
      return Promise.resolve({ ...previous, source: "prayer", sourceTitle: "Ensayo", alreadyIncluded: true });
    });
    show();
    click("Reutilizar programa");
    click("Reunión de oración");
    await screen.findByText("Ensayo");
    await act(async () => resolve(previous));
    expect(screen.queryByText("Domingo anterior")).not.toBeInTheDocument();
    expect(screen.getByText(/ya está incluido/)).toBeInTheDocument();
    expect(screen.queryByText("Revisar cambio")).not.toBeInTheDocument();
    expect(writes()).toHaveLength(0);
  });
  it("handles a stale church template by requiring another preview", async () => {
    mocks.fetch.mockImplementation(async (path: string, options) => {
      if (path === "/service-templates") return [{ id: "local", name: "Especial" }];
      if (options.method === "POST") throw { status: 409 };
      return path.includes("template%3Alocal") ? { ...previous, source: "template:local", sourceTitle: "Mi plantilla" } : previous;
    });
    show();
    click("Reutilizar programa");
    fireEvent.change(await screen.findByLabelText("Plantillas de mi iglesia"), { target: { value: "template:local" } });
    await screen.findByText("Mi plantilla");
    click("Revisar cambio");
    click("Confirmar y añadir");
    expect(await screen.findByRole("alert")).toHaveTextContent("El programa cambió");
    expect(screen.queryByText("Confirmar y añadir")).not.toBeInTheDocument();
    expect(writes()).toHaveLength(1);
  });
  it("saves only the current service and a clean name after confirmation and shows the new option", async () => {
    let finish!: (value: unknown) => void;
    mocks.fetch.mockImplementation(async (path: string, options) => {
      if (options.method === "POST") return new Promise(resolve => { finish = resolve; });
      if (path === "/service-templates") return [{ id: "local", name: "Especial" }];
      if (path.includes("template%3Aflow_new")) return { ...previous, source: "template:flow_new", sourceTitle: "Copia guardada", alreadyIncluded: true };
      return previous;
    });
    show();
    click("Reutilizar programa");
    await screen.findByText("Domingo anterior");
    click("Guardar este programa como plantilla");
    expect(screen.getByText(/las asignaciones, las respuestas ni las notas privadas/)).toBeInTheDocument();
    const input = screen.getByLabelText("Nombre de la plantilla");
    expect(screen.getByRole("button", { name: "Revisar plantilla" })).toBeDisabled();
    fireEvent.change(input, { target: { value: "  ESPECIAL  " } });
    expect(screen.getByRole("alert")).toHaveTextContent("Ya existe");
    fireEvent.change(input, { target: { value: "  Día   especial " } });
    click("Revisar plantilla");
    expect(writes()).toHaveLength(0);
    click("Confirmar y guardar");
    const pending = screen.getByRole("button", { name: "Guardando…" });
    expect(pending).toBeDisabled();
    fireEvent.click(pending);
    expect(writes()).toHaveLength(1);
    expect(writes()[0][0]).toBe("/service-templates");
    expect(writes()[0][1].churchId).toBe("one");
    expect(JSON.parse(writes()[0][1].body)).toEqual({ serviceId: "svc", name: "Día especial" });
    await act(async () => finish({ id: "flow_new", name: "Día especial", elements: previous.items }));
    expect(await screen.findByText(/Plantilla guardada/)).toBeInTheDocument();
    expect(screen.getByLabelText("Plantillas de mi iglesia")).toHaveValue("template:flow_new");
    expect(screen.getByText("Copia guardada")).toBeInTheDocument();
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it("cancels saving a template without applying the preview or sending a write", async () => {
    show();
    click("Reutilizar programa");
    await screen.findByText("Domingo anterior");
    click("Guardar este programa como plantilla");
    fireEvent.change(screen.getByLabelText("Nombre de la plantilla"), { target: { value: "Prueba" } });
    click("Revisar plantilla");
    click("Cancelar");
    expect(screen.getByText("Domingo anterior")).toBeInTheDocument();
    expect(writes()).toHaveLength(0);
    click("Guardar este programa como plantilla");
    expect(screen.getByLabelText("Nombre de la plantilla")).toHaveValue("");
  });
  it.each([[400, "vacío"], [403, "permiso"], [409, "Ya existe"], [503, "no están disponibles"], [500, "volver a intentarlo"]] as const)(
    "handles %s while retaining the draft name and requiring explicit reconfirmation", async (status, message) => {
      show();
      click("Reutilizar programa");
      await screen.findByText("Domingo anterior");
      click("Guardar este programa como plantilla");
      fireEvent.change(screen.getByLabelText("Nombre de la plantilla"), { target: { value: "Mi plantilla" } });
      click("Revisar plantilla");
      mocks.fetch.mockRejectedValueOnce({ status });
      click("Confirmar y guardar");
      expect(await screen.findByRole("alert")).toHaveTextContent(message);
      expect(screen.getByLabelText("Nombre de la plantilla")).toHaveValue("Mi plantilla");
      expect(writes()).toHaveLength(1);
      if (status === 500) {
        click("Revisar plantilla");
        mocks.fetch.mockResolvedValueOnce({ id: "flow_new", name: "Mi plantilla", elements: previous.items })
          .mockResolvedValueOnce({ ...previous, source: "template:flow_new", alreadyIncluded: true });
        click("Confirmar y guardar");
        expect(await screen.findByText(/Plantilla guardada/)).toBeInTheDocument();
        expect(writes()).toHaveLength(2);
      }
    },
  );
  it("does not claim success when the server omits the template contents", async () => {
    show();
    click("Reutilizar programa");
    await screen.findByText("Domingo anterior");
    click("Guardar este programa como plantilla");
    fireEvent.change(screen.getByLabelText("Nombre de la plantilla"), { target: { value: "Prueba" } });
    click("Revisar plantilla");
    mocks.fetch.mockResolvedValueOnce({ id: "flow_bad", name: "Prueba" });
    click("Confirmar y guardar");
    expect(await screen.findByRole("alert")).toHaveTextContent("No pudimos confirmar el guardado");
    expect(screen.queryByText(/Plantilla guardada/)).toBeNull();
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it("does not expose planning controls to members", () => {
    mocks.role = "MEMBER";
    show();
    expect(screen.queryByText("Reutilizar programa")).not.toBeInTheDocument();
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
});
