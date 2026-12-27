import { reconcilePlanningStorage } from "@/lib/offlineService";
import { createContext, useContext, useEffect, useRef, useState, ReactNode } from "react";
import { useAppAuth } from "@/hooks/useAppAuth";
import { fetchUserChurchSelection, getChurchId, setChurchId } from "@/lib/api";
import { logUserAction } from "@/lib/userActionLogger";
import { studioLANPrivacyCoordinator } from "@/lib/studioLANPrivacyCoordinator";

interface Church {
  id: string;
  name: string;
  slug: string;
  role: string;
  brandColor: string | null;
  logoUrl: string | null;
  plan: string;
  memberLimit: number;
  trialEndsAt: string | null;
  subscriptionStatus: string | null;
}

interface ChurchContextType {
  churches: Church[];
  selectedChurch: Church | null;
  selectChurch: (church: Church) => Promise<void>;
  switchChurch: (church: Church) => Promise<void>;
  refreshCreatedChurch: (signal: AbortSignal) => Promise<"selected" | "unchanged" | "ambiguous" | "cancelled">;
  loading: boolean;
  error: string | null;
}

const ChurchContext = createContext<ChurchContextType | null>(null);

function normalizeChurch(church: Church): Church {
  return {
    ...church,
    role: String(church.role || "MEMBER").toUpperCase(),
  };
}

function recordChurchSelection(church: Church, source: string) {
  logUserAction("church.selected", {
    churchId: church.id,
    role: church.role,
    source,
  });
}

export function useChurch() {
  const ctx = useContext(ChurchContext);
  if (!ctx) throw new Error("useChurch must be used within ChurchProvider");
  return ctx;
}

export function ChurchProvider({ children }: { children: ReactNode }) {
  const { getToken, userId, isLoaded, isSignedIn } = useAppAuth();
  const [churches, setChurches] = useState<Church[]>([]);
  const [selectedChurch, setSelectedChurch] = useState<Church | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const activePrincipalRef = useRef(userId);
  const publishedPrincipalRef = useRef<string | null>(null);
  const selectionRevisionRef = useRef(0);

  if (activePrincipalRef.current !== userId) {
    activePrincipalRef.current = userId;
    selectionRevisionRef.current += 1;
  }

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    async function loadChurches() {
      if (!isLoaded) return;
      if (!isSignedIn || !userId) {
        const revision = ++selectionRevisionRef.current;
        await studioLANPrivacyCoordinator.signedOut().catch(() => undefined);
        if (cancelled || selectionRevisionRef.current !== revision) return;
        setChurches([]);
        setSelectedChurch(null);
        setChurchId(null);
        publishedPrincipalRef.current = null;
        setLoading(false);
        return;
      }

      const principalId = userId;
      const revision = ++selectionRevisionRef.current;
      const transitionIsCurrent = () => !cancelled
        && activePrincipalRef.current === principalId
        && selectionRevisionRef.current === revision;

      if (publishedPrincipalRef.current && publishedPrincipalRef.current !== principalId) {
        setChurches([]);
        setSelectedChurch(null);
        setChurchId(null);
        publishedPrincipalRef.current = null;
      }

      try {
        await studioLANPrivacyCoordinator.principal(principalId);
        if (!transitionIsCurrent()) return;
        const token = await getToken();
        if (!transitionIsCurrent()) return;

        if (!token) {
          await studioLANPrivacyCoordinator.authorizationUnknown().catch(() => undefined);
          if (!transitionIsCurrent()) return;
          setError("Not authenticated - no token");
          setLoading(false);
          return;
        }

        const churchSelection = await fetchUserChurchSelection<Church>(token, {
          signal: controller.signal,
        });
        if (!transitionIsCurrent()) return;
        const userChurches = churchSelection.churches.map(normalizeChurch);
        reconcilePlanningStorage(principalId, userChurches);

        if (userChurches.length === 0) {
          await studioLANPrivacyCoordinator.accessRevoked();
          if (!transitionIsCurrent()) return;
          setChurches([]);
          setSelectedChurch(null);
          setChurchId(null);
          publishedPrincipalRef.current = principalId;
          setError(null);
          return;
        }

        const savedChurchId = getChurchId();
        const serverSelectedChurchId = churchSelection.selectedChurchId;
        const preferredChurchId = serverSelectedChurchId || savedChurchId;
        const preferred = preferredChurchId
          ? userChurches.find((church) => church.id === preferredChurchId)
          : null;
        const nextChurch = preferred || userChurches[0];
        const source = preferred
          ? (serverSelectedChurchId ? "server_preference" : "saved_preference")
          : (preferredChurchId ? "fallback_first_available" : "first_available");

        await studioLANPrivacyCoordinator.authorize(principalId, nextChurch.id);
        if (!transitionIsCurrent()) return;
        setChurches(userChurches);
        setSelectedChurch(nextChurch);
        setChurchId(nextChurch.id);
        publishedPrincipalRef.current = principalId;
        setError(null);
        recordChurchSelection(nextChurch, source);
      } catch (e) {
        if (!transitionIsCurrent()) return;
        if (e instanceof Error && /Failed to fetch churches: (401|403)/.test(e.message)) {
          reconcilePlanningStorage(principalId, []);
        }
        await studioLANPrivacyCoordinator.authorizationUnknown().catch(() => undefined);
        if (!transitionIsCurrent()) return;
        console.error("[ChurchProvider] Error loading churches:", e);
        setError(e instanceof Error ? e.message : "Failed to load churches");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadChurches();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [isLoaded, isSignedIn, userId, getToken]);

  async function activateChurch(church: Church, verifiedList?: Church[], signal?: AbortSignal) {
    const normalizedChurch = normalizeChurch(church);
    const principalId = userId;
    const revision = ++selectionRevisionRef.current;
    const current = () => !signal?.aborted && activePrincipalRef.current === principalId && selectionRevisionRef.current === revision;
    if (!principalId) {
      await studioLANPrivacyCoordinator.authorizationUnknown();
      return false;
    }
    try {
      await studioLANPrivacyCoordinator.authorize(principalId, normalizedChurch.id);
    } catch {
      if (current()) setError("No se pudo proteger el estado privado de Studio al cambiar de iglesia.");
      return false;
    }
    if (!current()) return false;
    if (verifiedList) setChurches(verifiedList);
    setSelectedChurch(normalizedChurch);
    setChurchId(normalizedChurch.id);
    publishedPrincipalRef.current = principalId;
    setError(null);
    if (selectedChurch?.id !== normalizedChurch.id) {
      recordChurchSelection(normalizedChurch, verifiedList ? "church_created" : "manual");
    }
    return true;
  }

  async function selectChurch(church: Church) {
    await activateChurch(church);
  }

  const refreshCreatedChurch: ChurchContextType["refreshCreatedChurch"] = async signal => {
    const principalId = userId;
    const revision = selectionRevisionRef.current;
    const current = () => !signal.aborted && activePrincipalRef.current === principalId && selectionRevisionRef.current === revision;
    if (!principalId || !isSignedIn || publishedPrincipalRef.current !== principalId || loading) {
      throw new Error("No se pudo confirmar la lista anterior de iglesias.");
    }
    const token = await getToken();
    if (!current()) return "cancelled";
    if (!token) throw new Error("Sesión no disponible.");
    const { churches: rows } = await fetchUserChurchSelection<Church>(token, { signal });
    if (!current()) return "cancelled";
    // /mine honors the existing x-church-id even when another church was just created.
    const memberships = rows.map(normalizeChurch);
    reconcilePlanningStorage(principalId, memberships);
    const previous = new Set(churches.map(church => church.id));
    const added = memberships.filter(church => church.id && !previous.has(church.id));
    if (!added.length) return "unchanged";
    if (added.length !== 1 || added[0].role !== "ADMIN") {
      if (!selectedChurch || memberships.some(church => church.id === selectedChurch.id)) setChurches(memberships);
      return "ambiguous";
    }
    const activated = await activateChurch(added[0], memberships, signal);
    if (activated) return "selected";
    if (signal.aborted || activePrincipalRef.current !== principalId) return "cancelled";
    throw new Error("No se pudo activar la iglesia.");
  };

  return (
    <ChurchContext.Provider value={{ churches, selectedChurch, selectChurch, switchChurch: selectChurch, refreshCreatedChurch, loading, error }}>
      {children}
    </ChurchContext.Provider>
  );
}
