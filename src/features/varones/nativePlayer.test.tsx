import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Link, MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LibraryEntry } from "./contract";
import { LibraryShell } from "./native";
import { usePlayer } from "./player";
import { clearVaronesAccount, places, writeValue, readValue } from "./shelf";

const scope = vi.hoisted(() => ({ accountId: "one", churchId: "first" }));
vi.mock("@/hooks/useAppAuth", () => ({ useAppAuth: () => ({ userId: scope.accountId }) }));
vi.mock("@/hooks/useApi", () => ({ useApi: () => ({ fetchApi: vi.fn() }) }));
vi.mock("@/providers/ChurchProvider", () => ({ useChurch: () => ({ selectedChurch: { id: scope.churchId } }) }));

const entry: LibraryEntry = {
  id: "sample", title: "Libro", author: "Ejemplo", type: "Audiolibro", language: "Español",
  topic: "", description: "", source: "", href: "", study: false, external: false, modes: ["audio"],
  tracks: [1, 2].map(n => ({ n, name: "Capítulo " + n, time: 100, unit: null, src: "/audio/sample-0" + n + ".mp3" })),
};

function Controls() {
  const player = usePlayer()!;
  const location = useLocation();
  return <>
    <button onClick={() => player.transport.start(entry)}>Escuchar</button>
    <Link to="/app/calendar">Agenda</Link>
    <output>{location.pathname}{location.search}</output>
  </>;
}
function tree() {
  return <MemoryRouter initialEntries={["/app/biblioteca"]}>
    <LibraryShell><Controls /></LibraryShell>
  </MemoryRouter>;
}

describe("native persistent audio", () => {
  beforeEach(() => {
    scope.accountId = "one";
    scope.churchId = "first";
    vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => undefined);
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it("retains the same element through another tab and returns to the selected chapter", () => {
    render(tree());
    fireEvent.click(screen.getByText("Escuchar"));
    const dock = screen.getByRole("complementary");
    fireEvent.click(screen.getByText("Agenda"));
    expect(screen.getByRole("complementary")).toBe(dock);
    expect(screen.getByText("/app/calendar")).toBeVisible();
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Pista siguiente" }));
    fireEvent.click(screen.getByRole("button", { name: /Abrir reproductor · Capítulo 2/ }));
    expect(screen.getByText("/app/biblioteca?id=sample&mode=audio&pista=2")).toBeVisible();
    expect(HTMLMediaElement.prototype.load).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Cerrar reproductor" }));
    expect(HTMLMediaElement.prototype.load).toHaveBeenCalledOnce();
    expect(screen.queryByRole("complementary")).toBeNull();
  });

  it.each(["churchId", "accountId"] as const)("stops audio and isolates history on %s change", key => {
    const view = render(tree());
    const old = { ...scope };
    fireEvent.click(screen.getByText("Escuchar"));
    scope[key] = "other";
    view.rerender(tree());
    expect(HTMLMediaElement.prototype.load).toHaveBeenCalledOnce();
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(places(old)).toHaveLength(1);
    expect(places(scope)).toHaveLength(0);
  });

  it("immediately stops and clears all churches on sign-out without reviving history on unmount", () => {
    const view = render(tree());
    const second = { ...scope, churchId: "second" };
    const another = { ...scope, accountId: "one-other" };
    writeValue(second, "prefs", { size: 20 });
    writeValue(another, "prefs", { size: 22 });
    fireEvent.click(screen.getByText("Escuchar"));
    act(() => clearVaronesAccount(scope.accountId));
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(HTMLMediaElement.prototype.load).toHaveBeenCalledOnce();
    view.unmount();
    expect(places(scope)).toHaveLength(0);
    expect(readValue(second, "prefs", {})).toEqual({});
    expect(readValue(another, "prefs", {})).toEqual({ size: 22 });
  });
});
