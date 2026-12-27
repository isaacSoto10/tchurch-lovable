import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearDeletedAccountData } from "./accountDeletion";

const mocks = vi.hoisted(() => ({ clearLibrary: vi.fn(), changeChurch: vi.fn() }));
vi.mock("@/features/varones/shelf", () => ({ clearVaronesAccount: mocks.clearLibrary }));
vi.mock("@/lib/api", () => ({ setChurchId: mocks.changeChurch }));
vi.mock("@/lib/eventCheckInQueue", () => ({ purgeAccountEventCheckIns: vi.fn() }));
vi.mock("@/lib/media", () => ({ clearMediaSnapshots: vi.fn() }));
vi.mock("@/lib/nativeApiCache", () => ({ clearNativeApiCache: vi.fn() }));
vi.mock("@/lib/presentationLive", () => ({ purgeAccountPresentationCache: vi.fn() }));
vi.mock("@/lib/presentationRemoteIntentReceiver", () => ({ purgeAccountRemoteIntentReceipts: vi.fn() }));
vi.mock("@/lib/songLyricsProposalOutbox", () => ({ purgeAccountSongLyricsProposals: vi.fn() }));
vi.mock("@/lib/studioLANPrivacyCoordinator", () => ({ studioLANPrivacyCoordinator: { signedOut: vi.fn() } }));

describe("library account cleanup", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
    sessionStorage.clear();
  });

  it("clears the account being deleted without clearing the new account's selected church", async () => {
    expect(await clearDeletedAccountData("old-account", false)).toBe(true);
    expect(mocks.clearLibrary).toHaveBeenCalledExactlyOnceWith("old-account");
    expect(mocks.changeChurch).not.toHaveBeenCalled();
  });

  it("still completes other cleanup and reports when the library could not be cleared", async () => {
    mocks.clearLibrary.mockImplementationOnce(() => { throw new Error("Storage unavailable"); });
    expect(await clearDeletedAccountData("current", true)).toBe(false);
    expect(mocks.changeChurch).toHaveBeenCalledExactlyOnceWith(null);
  });
});
