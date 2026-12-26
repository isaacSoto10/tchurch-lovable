import { useSavedSermons } from "@/hooks/useSavedSermons";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isSavedSermonKeyFor, parseSavedIds, savedSermonsKey } from "@/lib/saved-sermons";
import { clearMediaSnapshots, mediaSnapshotKey } from "@/lib/media";
import { SaveSermon, SavedSermons } from "./SavedSermons";

const load = vi.fn(async (id: string) => ({ id, title: "Del archivo" }));
function Library({ account = "a", church = "first", detailOnly = false }) {
  const saved = useSavedSermons(savedSermonsKey(account, church));
  return <>
    <SaveSermon bookmarks={saved} id="one" />
    {!detailOnly && <SavedSermons bookmarks={saved} entries={[{ id: "one", title: "En portada" }]} load={load}
      renderCard={entry => <h3>{entry.title}</h3>} />}
  </>;
}

describe("saved sermons", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    load.mockClear();
    localStorage.clear();
    sessionStorage.clear();
  });

  it("stores only IDs, restores them on return and separates accounts and churches", () => {
    const { rerender } = render(<Library />);
    const key = savedSermonsKey("a", "first")!;
    fireEvent.click(screen.getByRole("button", { name: /Guardar sermón/ }));
    expect(localStorage.getItem(key)).toEqual('["one"]');
    expect(screen.getByText("En portada")).toBeVisible();
    rerender(<Library account="b" />);
    expect(screen.queryByText("En portada")).toBeNull();
    rerender(<Library church="second" />);
    expect(screen.queryByText("En portada")).toBeNull();
    rerender(<Library />);
    expect(screen.getByText("En portada")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Quitar de guardados · En portada" }));
    expect(localStorage.getItem(key)).toBeNull();
    expect(load).not.toHaveBeenCalled();
  });

  it("resolves older IDs on demand, allows retry and never discards unavailable bookmarks", async () => {
    const key = savedSermonsKey("a", "first")!;
    localStorage.setItem(key, '["older","older","../bad",null]');
    load.mockRejectedValueOnce(new Error("offline"));
    render(<Library />);
    fireEvent.click(await screen.findByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Del archivo")).toBeVisible();
    expect(load).toHaveBeenCalledTimes(2);
    expect(load).toHaveBeenLastCalledWith("older", expect.any(AbortSignal));
    expect(parseSavedIds(localStorage.getItem(key))).toEqual(["older"]);
  });

  it("does not report success after a storage failure and handles updates in another tab", async () => {
    const { unmount } = render(<Library detailOnly />);
    const key = savedSermonsKey("a", "first")!;
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => { throw new Error("quota"); });
    const button = screen.getByRole("button", { name: /Guardar sermón/ });
    fireEvent.click(button);
    expect(screen.getByRole("alert")).toBeVisible();
    expect(button).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(button);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(button).toHaveAttribute("aria-pressed", "true");
    spy.mockRestore();
    localStorage.removeItem(key);
    fireEvent(window, new StorageEvent("storage", { key }));
    await waitFor(() => expect(button).toHaveAttribute("aria-pressed", "false"));
    unmount();
  });

  it("prevents cross-account cleanup and discards invalid storage keys and values", () => {
    expect(savedSermonsKey(null, "church")).toBeNull();
    expect(savedSermonsKey("user", null)).toBeNull();
    expect(isSavedSermonKeyFor(savedSermonsKey("abc", "x"), "abc")).toBe(true);
    expect(isSavedSermonKeyFor(savedSermonsKey("abc", "y"), "ab")).toBe(false);
    expect(isSavedSermonKeyFor('["tchurch","abc","church","other"]', "abc")).toBe(false);
    expect(parseSavedIds("{")).toEqual([]);
    expect(parseSavedIds('["destination:abc", "a_b-1", "/", "..", true, 5]')).toEqual(["destination:abc", "a_b-1"]);
  });

  it("clears media cache variants for the mutated church only", () => {
    const keys = [mediaSnapshotKey("church"), mediaSnapshotKey("church", "a"), mediaSnapshotKey("church", "b")];
    const other = mediaSnapshotKey("church-b", "a");
    expect(new Set(keys).size).toBe(3);
    for (const key of [...keys, other]) sessionStorage.setItem(key, "{}");
    clearMediaSnapshots("church");
    for (const key of keys) expect(sessionStorage.getItem(key)).toBeNull();
    expect(sessionStorage.getItem(other)).toBe("{}");
  });
});
