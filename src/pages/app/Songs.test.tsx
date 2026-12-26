import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Songs from "./Songs";

const { fetchApiMock, toastMock } = vi.hoisted(() => ({
  fetchApiMock: vi.fn(),
  toastMock: vi.fn(),
}));

vi.mock("react-router-dom", () => ({
  useNavigate: () => vi.fn(),
}));

vi.mock("@/hooks/useAppAuth", () => ({ useAppAuth: () => ({ userId: "actor" }) }));
vi.mock("@/lib/songLyricsProposals", () => ({ listSongLyricsProposals: async () => ({ permissions: {}, proposals: [] }) }));

vi.mock("@/hooks/useApi", () => ({
  useApi: () => ({ fetchApi: fetchApiMock }),
}));

vi.mock("@/components/ui/use-toast", () => ({
  useToast: () => ({ toast: toastMock }),
}));

vi.mock("@/providers/ChurchProvider", () => ({
  useChurch: () => ({ selectedChurch: { id: "church", role: "ADMIN" } }),
}));

const songs = [
  { id: "song-1", title: "Al Rey", author: "Tchurch", key: "A" },
  { id: "song-2", title: "Santo", author: "Equipo", key: "G" },
];

async function flushTimers(ms = 0) {
  await act(async () => {
    vi.advanceTimersByTime(ms);
    await Promise.resolve();
    await Promise.resolve();
  });
}

function lastSongRequest() {
  return String(fetchApiMock.mock.calls.at(-1)?.[0] || "");
}

describe("Songs", () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.useFakeTimers();
    fetchApiMock.mockResolvedValue(songs);
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("waits for a meaningful debounced search before filtering or reloading songs", async () => {
    render(<Songs />);

    await flushTimers();
    expect(fetchApiMock).toHaveBeenCalledTimes(1);
    expect(lastSongRequest()).toContain("limit=400");
    expect(lastSongRequest()).not.toContain("q=");

    const input = screen.getByPlaceholderText("Buscar por título, artista o tonalidad...");
    fireEvent.change(input, { target: { value: "R" } });

    await flushTimers(950);
    expect(fetchApiMock).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Al Rey")).toBeInTheDocument();
    expect(screen.getByText("Santo")).toBeInTheDocument();

    fireEvent.change(input, { target: { value: "Re" } });
    await flushTimers(899);
    expect(fetchApiMock).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Santo")).toBeInTheDocument();

    await flushTimers(1);
    expect(fetchApiMock).toHaveBeenCalledTimes(2);
    expect(lastSongRequest()).toContain("limit=150");
    expect(lastSongRequest()).toContain("q=Re");

    fireEvent.change(screen.getByPlaceholderText("Buscar por título, artista o tonalidad..."), { target: { value: "R" } });
    await flushTimers(950);
    expect(fetchApiMock).toHaveBeenCalledTimes(3);
    expect(lastSongRequest()).not.toContain("q=");
    expect(screen.getByText("Al Rey")).toBeInTheDocument();
    expect(screen.getByText("Santo")).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText("Buscar por título, artista o tonalidad..."), { target: { value: "" } });
    await flushTimers();
    await flushTimers();
    expect(fetchApiMock).toHaveBeenCalledTimes(3);
    expect(lastSongRequest()).toContain("limit=400");
    expect(lastSongRequest()).not.toContain("q=");
  });

  it("restores the query on return and recovers from a failed refresh", async () => {
    const catalog = render(<Songs />);
    await flushTimers();
    fireEvent.change(screen.getByLabelText("Buscar canciones"), { target: { value: "Rey" } });
    await flushTimers(900);
    catalog.unmount();
    fetchApiMock.mockRejectedValueOnce(new Error("Offline"));
    render(<Songs />);
    await flushTimers();
    expect(lastSongRequest()).toContain("q=Rey");
    expect(screen.getByRole("alert")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await flushTimers();
    expect(screen.getByText("Al Rey")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Limpiar filtros" }));
    await flushTimers();
    expect(screen.getByLabelText("Buscar canciones")).toHaveValue("");
    expect(screen.getByText("Santo")).toBeInTheDocument();
  });
});
