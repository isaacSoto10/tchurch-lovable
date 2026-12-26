import { describe, expect, it } from "vitest";
import { formatServiceProgram, matchesPreparation, matchesServiceSearch } from "./servicePlanning";

const service = {
  title: "Reunión del domingo",
  type: "Familiar",
  notes: "Privado",
  items: [
    { title: "Cierre", type: "item", duration: 5, position: 2 },
    { title: "", type: "SONG", song: { title: "Cuán grande" }, position: 1, duration: 4, notes: "Privado" },
    { title: "Avisos\nfinales", type: "item", duration: -1, position: 3 },
  ],
  assignments: [
    { position: "Batería", user: { firstName: "Tomás", lastName: "Díaz" }, confirmed: true },
    { position: "Voz", user: { firstName: "Tomás", lastName: "Díaz" }, responseStatus: "pending", confirmed: true },
    { position: "Audio", memberName: "Germán", responseStatus: "declined", confirmed: false },
  ],
};

describe("planificación del servicio", () => {
  it("busca por título, tipo, canción, asignación y nombre, sin notas", () => {
    for (const q of ["FAMILIAR reunion", "cuan  grande", "TOMAS diaz bateria", "Voz", "german"]) {
      expect(matchesServiceSearch(service, q)).toBe(true);
    }
    expect(matchesServiceSearch(service, "Privado")).toBe(false);
  });
  it("no interpreta un resumen incompleto como una lista vacía", () => {
    for (const filter of ["no-team", "no-songs"] as const) {
      expect(matchesPreparation({ title: "A" }, filter)).toBe(false);
      expect(matchesPreparation({ title: "A", items: [], assignments: [] }, filter)).toBe(true);
      expect(matchesPreparation(service, filter)).toBe(false);
    }
  });
  it("mantiene cada rol y prioriza la respuesta declarada sobre confirmed", () => {
    expect(matchesPreparation(service, "pending")).toBe(true);
    expect(matchesPreparation(service, "declined")).toBe(true);
    expect(matchesPreparation({ ...service, assignments: [service.assignments[2]] }, "pending")).toBe(false);
    expect(matchesPreparation({ ...service, assignments: [{ confirmed: false }] }, "pending")).toBe(true);
  });
  it("copia en orden sin modificar el original ni incluir notas o nombres", () => {
    expect(formatServiceProgram(service, "25 dic")).toBe(
      "Reunión del domingo · 25 dic\n1. Cuán grande · 4 min\n2. Cierre · 5 min\n3. Avisos finales\nTiempo programado: 9 min"
    );
    expect(service.items[0].title).toBe("Cierre");
    expect(formatServiceProgram({ title: "A" })).toBe("");
  });
});

it("only marks plans ready when songs and a fully accepted team are present", () => {
  expect(matchesPreparation({ title: "Nuevo" }, "ready")).toBe(false);
  expect(matchesPreparation({ ...service, assignments: [] }, "ready")).toBe(false);
  expect(matchesPreparation({ ...service, items: [], assignments: [{ confirmed: true }] }, "ready")).toBe(false);
  expect(matchesPreparation({ ...service, assignments: [{ confirmed: true, responseStatus: "pending" }] }, "ready")).toBe(false);
  expect(matchesPreparation({ ...service, assignments: [{ confirmed: true }, { responseStatus: "accepted" }] }, "ready")).toBe(true);
});
