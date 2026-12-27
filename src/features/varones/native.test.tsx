import { Suspense, type ReactNode } from "react";
import { act, cleanup, render, renderHook, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import LibraryPage, { LibraryShell } from "./native";
import { openSource, saveLibraryFile, useLibraryDockOffset } from "./nativeSupport";
import type { LibraryRuntime, Scope } from "./runtime";

const state = vi.hoisted(() => ({
  user: "one", church: "qa", admin: true, request: vi.fn(), open: vi.fn(), share: vi.fn(), write: vi.fn(), remove: vi.fn(),
  runtime: null as LibraryRuntime | null, scope: null as Scope | null,
}));
vi.mock("@capacitor/core", () => ({ Capacitor: { isNativePlatform: () => true } }));
vi.mock("@capacitor/browser", () => ({ Browser: { open: state.open } }));
vi.mock("@capacitor/share", () => ({ Share: { share: state.share } }));
vi.mock("@capacitor/filesystem", () => ({ Directory: { Cache: "cache" }, Filesystem: { writeFile: state.write, deleteFile: state.remove } }));
vi.mock("@/hooks/useApi", () => ({ useApi: () => ({ fetchApi: state.request }) }));
vi.mock("@/hooks/useAppAuth", () => ({ useAppAuth: () => ({ userId: state.user }) }));
vi.mock("@/providers/ChurchProvider", () => ({ useChurch: () => ({ selectedChurch: state.church ? { id: state.church, role: state.admin ? "ADMIN" : "MEMBER" } : null }) }));
vi.mock("./library", () => ({ Library: ({ rt }: { rt: LibraryRuntime }) => {
  state.runtime = rt;
  return <div>Libro de prueba</div>;
} }));
vi.mock("./player", () => ({ PlayerProvider: ({ scope, children }: { scope: Scope; children: ReactNode }) => {
  state.scope = scope;
  return <><div data-testid="audio-host" />{children}</>;
} }));

function tree() {
  return <MemoryRouter initialEntries={["/app/biblioteca?view=audio"]}>
    <LibraryShell>
      <Suspense fallback={null}>
        <Routes>
          <Route path="/app/biblioteca" element={<LibraryPage />} />
          <Route path="/app/training" element={<div>Capacitación</div>} />
        </Routes>
      </Suspense>
    </LibraryShell>
  </MemoryRouter>;
}

describe("native library integration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.user = "one";
    state.church = "qa";
    state.admin = true;
    state.runtime = null;
    state.request.mockResolvedValue({ churchId: "qa" });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("uses empty scope until both account and church are available, without remounting the shell", async () => {
    state.user = "";
    const view = render(tree());
    const host = screen.getByTestId("audio-host");
    expect(state.scope).toEqual({ accountId: "", churchId: "" });
    expect(state.request).not.toHaveBeenCalled();
    state.user = "two";
    view.rerender(tree());
    await screen.findByText("Libro de prueba");
    expect(screen.getByTestId("audio-host")).toBe(host);
    expect(state.scope).toEqual({ accountId: "two", churchId: "qa" });
    expect(state.runtime?.query).toBe("?view=audio");
    act(() => state.runtime!.go("/training?tab=studies"));
    await screen.findByText("Capacitación");
    expect(screen.getByTestId("audio-host")).toBe(host);
    expect(state.open).not.toHaveBeenCalled();
  });

  it("restricts native library requests to the selected church and rejects a mismatched response", async () => {
    render(tree());
    await screen.findByText("Libro de prueba");
    const { request, go } = state.runtime!;
    await request("/formation/library");
    await request("/formation/library?access=1");
    expect(state.request).toHaveBeenCalledWith("/formation/library?access=1", {
      churchId: "qa", sensitiveBody: true, cache: "no-store",
    });
    await request("/formation", { action: "varones", enabled: true, ignored: "ignored" });
    expect(state.request.mock.calls[2][1].body).toBe(JSON.stringify({ action: "varones", enabled: true }));
    await expect(request("/formation", { action: "other" })).rejects.toThrow();
    await expect(request("/formation/library?next=private")).rejects.toThrow();
    await expect(request("https://example.invalid/")).rejects.toThrow();
    expect(state.request).toHaveBeenCalledTimes(3);
    state.request.mockResolvedValueOnce({ churchId: "other" });
    await expect(request("/formation/library")).rejects.toThrow();
    act(() => go("//example.invalid/"));
    expect(screen.getByText("Libro de prueba")).toBeInTheDocument();
  });

  it("never allows an ordinary member to turn on the church library", async () => {
    state.admin = false;
    render(tree());
    await screen.findByText("Libro de prueba");
    await expect(state.runtime!.request("/formation", { action: "varones", enabled: true })).rejects.toThrow();
    expect(state.request).not.toHaveBeenCalled();
  });

  it("opens only an authorized HTTPS source in the native browser", async () => {
    for (const value of ["http://ccel.org/", "https://ccel.org.example.invalid/", "https://ccel.org:8443/", "javascript:alert(1)"]) {
      await expect(openSource(value)).rejects.toThrow();
    }
    expect(state.open).not.toHaveBeenCalled();
    await openSource("https://ccel.org/");
    expect(state.open).toHaveBeenCalledExactlyOnceWith({ url: "https://ccel.org/" });
  });

  it("never starts a checkout without an open confirmation and an active gesture", async () => {
    const destination = "https://www.paypal.com/checkoutnow?token=EXAMPLE";
    const gesture = { isActive: true };
    vi.stubGlobal("navigator", { userActivation: gesture });
    await expect(openSource(destination)).rejects.toThrow("Checkout requires confirmation");
    render(<div className="vp-lib"><dialog className="vp-dialog" open /></div>);
    gesture.isActive = false;
    await expect(openSource(destination)).rejects.toThrow("Checkout requires confirmation");
    expect(state.open).not.toHaveBeenCalled();
    gesture.isActive = true;
    await openSource(destination);
    expect(state.open).toHaveBeenCalledExactlyOnceWith({ url: destination });
  });

  it("stages an export under a single safe file name and treats share cancellation as a dismissal", async () => {
    state.write.mockResolvedValueOnce({ uri: "file:///qa/example.pdf" });
    state.share.mockRejectedValueOnce(new Error("Share canceled"));
    await saveLibraryFile(new Blob(["qa"]), "../example.pdf");
    expect(state.write.mock.calls[0][0]).toMatchObject({
      path: expect.stringMatching(/^exports\/[^/]+\/[^/]+\.pdf$/), directory: "cache", recursive: true,
    });
    expect(state.share.mock.calls[0][0].files).toEqual(["file:///qa/example.pdf"]);
  });

  it("tracks the actual tab bar height across resize and clears its CSS on route exit", () => {
    const bar = document.createElement("nav");
    const ref = { current: bar };
    const read = () => document.documentElement.style.getPropertyValue("--vp-dock-bottom");
    let height = 96.25;
    let update: () => void = () => undefined;
    const disconnect = vi.fn();
    vi.stubGlobal("ResizeObserver", class {
      constructor(cb: () => void) { update = cb; }
      observe() {}
      disconnect = disconnect;
    });
    vi.spyOn(bar, "getBoundingClientRect").mockImplementation(() => ({ height } as DOMRect));
    const view = renderHook(({ visible }) => useLibraryDockOffset(ref, visible), { initialProps: { visible: true } });
    expect(read()).toBe("97px");
    height = 93;
    act(update);
    expect(read()).toBe("93px");
    view.rerender({ visible: false });
    expect(read()).toBe("0px");
    view.unmount();
    expect(read()).toBe("");
    expect(disconnect).toHaveBeenCalledOnce();
  });
});
