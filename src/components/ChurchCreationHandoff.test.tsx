import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { churchCreationUrl, isValidAccessEmail } from "@/lib/churchAccess";
import { ChurchProvider, useChurch } from "@/providers/ChurchProvider";
import { ChurchCreationHandoff } from "./ChurchCreationHandoff";

const mocks = vi.hoisted(() => ({
  signedIn: false, actor: "first", getToken: vi.fn(), open: vi.fn(), remove: vi.fn(),
  selection: vi.fn(), authorize: vi.fn(), save: vi.fn(), reload: vi.fn(), finished: () => {},
}));
vi.mock("@capacitor/browser", () => ({ Browser: {
  open: mocks.open,
  addListener: async (_name: string, finished: () => void) => { mocks.finished = finished; return { remove: mocks.remove }; },
} }));
vi.mock("@/hooks/useAppAuth", () => ({ useAppAuth: () => ({ isLoaded: true, isSignedIn: mocks.signedIn, userId: mocks.signedIn ? mocks.actor : null, getToken: mocks.getToken }) }));
vi.mock("@/lib/api", () => ({ fetchUserChurchSelection: mocks.selection, getChurchId: () => "A", setChurchId: mocks.save }));
vi.mock("@/lib/userActionLogger", () => ({ logUserAction: vi.fn() }));
vi.mock("@/lib/studioLANPrivacyCoordinator", () => ({ studioLANPrivacyCoordinator: {
  authorize: mocks.authorize, principal: vi.fn(async () => {}), signedOut: vi.fn(async () => {}),
  authorizationUnknown: vi.fn(async () => {}), accessRevoked: vi.fn(async () => {}),
} }));

function Probe() {
  const { selectedChurch, churches } = useChurch();
  return <output data-testid="membership">{selectedChurch?.id || "none"} / {churches.map(c => c.id).join(",")}</output>;
}

const mine = (...ids: string[]) => ({ churches: ids.map(id => ({ id, role: "ADMIN", name: "Iglesia " + id })), selectedChurchId: "A" });

const locationDescriptor = Object.getOwnPropertyDescriptor(window, "location")!;
const tree = () => <MemoryRouter initialEntries={["/create-church"]}>
  <ChurchProvider><Probe /><Routes>
    <Route path="/create-church" element={<ChurchCreationHandoff />} />
    <Route path="/" element={<p>Inicio</p>} />
    <Route path="/app" element={<p>Panel</p>} />
    <Route path="/login" element={<p>Correo electrónico</p>} />
  </Routes></ChurchProvider>
</MemoryRouter>;

beforeEach(() => {
  mocks.actor = "first";
  mocks.signedIn = false;
  mocks.open.mockReset().mockResolvedValue(undefined);
  mocks.getToken.mockReset().mockResolvedValue("fixture");
  mocks.selection.mockReset().mockResolvedValue(mine("A"));
  mocks.authorize.mockReset().mockResolvedValue(undefined);
  mocks.save.mockReset();
  mocks.reload.mockReset();
  Object.defineProperty(window, "location", { configurable: true, value: { ...window.location, reload: mocks.reload } });
});
afterEach(() => {
  cleanup();
  Object.defineProperty(window, "location", locationDescriptor);
});

describe("crear una iglesia en la web", () => {
  it("only opens the fixed official destination on demand and offers login afterward", async () => {
    render(tree());
    expect(mocks.open).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Continuar en tchurchapp.com"));
    expect(mocks.open).toHaveBeenCalledWith({ url: churchCreationUrl });
    const url = new URL(churchCreationUrl);
    expect(url.origin + url.pathname).toBe("https://www.tchurchapp.com/sign-up");
    expect(url.searchParams.get("redirect_url")).toBe("/onboarding?intent=create");
    fireEvent.click(await screen.findByText("Iniciar sesión en la app"));
    expect(screen.getByText("Correo electrónico")).toBeInTheDocument();
    expect(mocks.selection).not.toHaveBeenCalled();
  });
  it("has a return path with no history and hides raw browser errors", async () => {
    mocks.open.mockRejectedValueOnce(new Error("private details"));
    render(tree());
    fireEvent.click(screen.getByText("Continuar en tchurchapp.com"));
    expect(await screen.findByRole("alert")).not.toHaveTextContent("private details");
    fireEvent.click(screen.getByText("Volver"));
    expect(screen.getByText("Inicio")).toBeInTheDocument();
  });
  async function openAsAdmin() {
    mocks.signedIn = true;
    const view = render(tree());
    await waitFor(() => expect(screen.getByTestId("membership")).toHaveTextContent("A / A"));
    fireEvent.click(screen.getByText("Continuar en tchurchapp.com"));
    await waitFor(() => expect(screen.getByText("Actualizar mis iglesias")).toBeEnabled());
    return view;
  }
  it("authorizes B after creation, even when the server still selects A", async () => {
    await openAsAdmin();
    mocks.selection.mockResolvedValueOnce(mine("A", "B"));
    await act(async () => mocks.finished());
    await screen.findByText("Panel");
    expect(mocks.authorize).toHaveBeenLastCalledWith("first", "B");
    expect(mocks.save).toHaveBeenLastCalledWith("B");
    expect(screen.getByTestId("membership")).toHaveTextContent("B / A,B");
    expect(mocks.reload).not.toHaveBeenCalled();
  });
  it("does not navigate or change the active church after cancelling the browser", async () => {
    await openAsAdmin();
    await act(async () => mocks.finished());
    expect(mocks.selection).toHaveBeenCalledTimes(2);
    expect(mocks.authorize).toHaveBeenCalledOnce();
    expect(screen.getByTestId("membership")).toHaveTextContent("A / A");
    expect(screen.queryByText("Panel")).not.toBeInTheDocument();
  });
  it("offers manual selection rather than guessing when B and C both appeared", async () => {
    await openAsAdmin();
    mocks.selection.mockResolvedValueOnce(mine("A", "B", "C"));
    await act(async () => mocks.finished());
    expect(screen.getByTestId("membership")).toHaveTextContent("A / A,B,C");
    expect(screen.getByRole("link", { name: /Elegir iglesia/ })).toHaveAttribute("href", "/app/settings");
    expect(mocks.authorize).toHaveBeenCalledOnce();
    expect(mocks.save).toHaveBeenCalledOnce();
  });
  it("does not mistake a new member invitation for an administrator's creation", async () => {
    await openAsAdmin();
    const data = mine("A", "B");
    data.churches[1].role = "MEMBER";
    mocks.selection.mockResolvedValueOnce(data);
    await act(async () => mocks.finished());
    expect(screen.getByTestId("membership")).toHaveTextContent("A / A,B");
    expect(mocks.authorize).toHaveBeenCalledOnce();
  });
  it("does not publish B if private storage authorization fails", async () => {
    await openAsAdmin();
    mocks.selection.mockResolvedValueOnce(mine("A", "B"));
    mocks.authorize.mockRejectedValueOnce(new Error("blocked"));
    await act(async () => mocks.finished());
    expect(screen.getByTestId("membership")).toHaveTextContent("A / A");
    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos actualizar");
    expect(mocks.save).not.toHaveBeenCalledWith("B");
  });
  it("ignores a response delivered to the previous account", async () => {
    const view = await openAsAdmin();
    let finish!: (value: unknown) => void;
    mocks.selection.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    await act(async () => mocks.finished());
    await waitFor(() => expect(mocks.selection).toHaveBeenCalledTimes(2));
    const signal = mocks.selection.mock.calls[1][1].signal;
    mocks.actor = "other";
    mocks.selection.mockResolvedValueOnce(mine("C"));
    view.rerender(tree());
    expect(signal.aborted).toBe(true);
    await act(async () => finish(mine("A", "B")));
    await waitFor(() => expect(screen.getByTestId("membership")).toHaveTextContent("C / C"));
    expect(mocks.authorize).not.toHaveBeenCalledWith("first", "B");
    expect(mocks.save).not.toHaveBeenCalledWith("B");
    expect(screen.queryByText("Panel")).not.toBeInTheDocument();
  });
  it("does not publish a late scope change when the account switched during authorization", async () => {
    const view = await openAsAdmin();
    let finish!: () => void;
    mocks.selection.mockResolvedValueOnce(mine("A", "B"));
    mocks.authorize.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
    await act(async () => mocks.finished());
    await waitFor(() => expect(mocks.authorize).toHaveBeenCalledWith("first", "B"));
    mocks.actor = "other";
    mocks.selection.mockResolvedValueOnce(mine("C"));
    view.rerender(tree());
    await act(async () => finish());
    await waitFor(() => expect(screen.getByTestId("membership")).toHaveTextContent("C / C"));
    expect(mocks.save).not.toHaveBeenCalledWith("B");
    expect(screen.queryByText("Panel")).not.toBeInTheDocument();
  });
  it("allows ordinary addresses, aliases and rejects malformed input", () => {
    expect(isValidAccessEmail(" isa+equipo@example.test ")).toBe(true);
    for (const invalid of ["", "hola", "m@a", "x@e..com", "a..b@example.com", "a@-example.net", "a b@example.org"]) {
      expect(isValidAccessEmail(invalid)).toBe(false);
    }
  });
});
