import { lazy, useCallback, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Capacitor } from "@capacitor/core";
import { useApi } from "@/hooks/useApi";
import { useAppAuth } from "@/hooks/useAppAuth";
import { useChurch } from "@/providers/ChurchProvider";
import type { LibraryRuntime } from "./runtime";
import { openSource, saveLibraryFile } from "./nativeSupport";
import { PlayerProvider } from "./player";

const Library = lazy(() => import("./library").then(({ Library }) => ({ default: Library })));
const native = Capacitor.isNativePlatform();

function language(): LibraryRuntime["lang"] {
  try {
    return localStorage.getItem("tchurch_language") === "en" ? "en" : "es";
  } catch {
    return "es";
  }
}

function LibraryCode({ url }: { url: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    let cancelled = false;
    void import("qrcode").then(({ default: QRCode }) => {
      if (!cancelled && canvas.current) {
        return QRCode.toCanvas(canvas.current, url, { width: 540, margin: 4, errorCorrectionLevel: "M" });
      }
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [url]);
  return <canvas ref={canvas} role="img" aria-label={"QR · " + url} />;
}

function useLibraryContext() {
  const { userId } = useAppAuth();
  const { selectedChurch } = useChurch();
  const churchId = selectedChurch?.id;
  const scope = useMemo(
    () => userId && churchId ? { accountId: userId, churchId } : { accountId: "", churchId: "" },
    [userId, churchId],
  );
  const navigate = useNavigate();
  const navigateRef = useRef(navigate);
  useLayoutEffect(() => { navigateRef.current = navigate; }, [navigate]);
  const go = useCallback((path: string, replace = false) => {
    if (!/^\/(?:biblioteca|training)(?:\?|$)/.test(path)) return;
    navigateRef.current("/app" + path, { replace });
  }, []);
  return { scope, go, lang: language(), isAdmin: selectedChurch?.role === "ADMIN" };
}

export function LibraryShell({ children }: { children: ReactNode }) {
  const { scope, go, lang } = useLibraryContext();
  return <PlayerProvider scope={scope} go={go} lang={lang}>{children}</PlayerProvider>;
}

export default function LibraryPage() {
  const { scope, go, lang, isAdmin } = useLibraryContext();
  const { fetchApi } = useApi();
  const { search } = useLocation();
  const request = useCallback(async <T,>(path: string, input?: unknown) => {
    const reading = input === undefined && (path === "/formation/library" || path === "/formation/library?access=1");
    const enable = isAdmin && path === "/formation" && typeof input === "object" && input !== null &&
      "action" in input && input.action === "varones" && "enabled" in input && input.enabled === true;
    if (!scope.accountId || !scope.churchId || (!reading && !enable)) throw new Error("Invalid library request");
    const result = await fetchApi<T>(path, {
      churchId: scope.churchId,
      sensitiveBody: true,
      cache: "no-store",
      ...(enable ? { method: "POST", body: JSON.stringify({ action: "varones", enabled: true }) } : {}),
    });
    if (result && typeof result === "object" && "churchId" in result && result.churchId !== scope.churchId) {
      throw new Error("Church changed");
    }
    return result;
  }, [fetchApi, isAdmin, scope]);
  const rt = useMemo<LibraryRuntime>(() => ({
    scope, go, lang, query: search, request, native, save: saveLibraryFile, openSource, Code: LibraryCode,
  }), [scope, go, lang, search, request]);
  if (!scope.accountId) return <p role="status">{lang === "es" ? "Selecciona una iglesia para abrir la biblioteca." : "Select a church to open the library."}</p>;
  return <Library key={JSON.stringify(rt.scope)} rt={rt} />;
}
