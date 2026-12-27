import { useCallback, useEffect, useRef, useState } from "react";
import { Preview } from "../varones/preview";
import { disableLibrary } from "../varones/shelf";
import { openSource } from "../varones/nativeSupport";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Capacitor } from "@capacitor/core";
import { Browser } from "@capacitor/browser";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import QRCode from "qrcode";
import { useApi } from "@/hooks/useApi";
import { sharedFilePath } from "@/lib/shareFile";
import { useAppAuth } from "@/hooks/useAppAuth";
import { useChurch } from "@/providers/ChurchProvider";
import { Studies } from "./studies";
import { Visitors, Weekly } from "./care";
import type { Runtime } from "./common";
import "./life.css";

const native = Capacitor.isNativePlatform();
function Code({ url }: { url: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ref.current)
      void QRCode.toCanvas(ref.current, url, { width: 540, margin: 4, errorCorrectionLevel: "M" });
  }, [url]);
  return <canvas ref={ref} role="img" aria-label={"QR · " + url} />;
}

async function save(blob: Blob, name: string) {
  if (!native) {
    const anchor = document.createElement("a");
    anchor.href = URL.createObjectURL(blob);
    anchor.download = name;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(anchor.href), 30_000);
    return;
  }
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.readAsDataURL(blob);
  });
  const path = sharedFilePath(name);
  const result = await Filesystem.writeFile({ path, data, directory: Directory.Cache, recursive: true });
  try {
    await Share.share({ title: name, files: [result.uri] });
  } catch (e) {
    if (!(e instanceof Error && /cancel/i.test(e.message))) throw e;
  } finally {
    // Android receivers can read the file after the native sheet closes.
    window.setTimeout(() => {
      void Filesystem.deleteFile({ path, directory: Directory.Cache }).catch(() => undefined);
    }, 600_000);
  }
}

function locale() {
  try {
    return localStorage.getItem("tchurch_language") === "en" ? "en" : "es";
  } catch {
    return "es";
  }
}

export default function Formation() {
  const { selectedChurch } = useChurch();
  const { userId } = useAppAuth();
  const { fetchApi } = useApi();
  const router = useNavigate();
  const { pathname, search } = useLocation();
  const churchId = selectedChurch?.id;
  const request = useCallback(
    async <T,>(path: string, body?: unknown) => {
      if (!churchId) throw new Error("No church selected");
      const result = await fetchApi<T>(path, {
        sensitiveBody: true,
        cache: "no-store",
        churchId,
        ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
      });
      if (result && typeof result === "object" && "churchId" in result && result.churchId !== churchId) {
        throw new Error("Church changed");
      }
      return result;
    },
    [churchId, fetchApi],
  );
  const lang = locale();
  const [resource, preview] = useState<{ path: string; owner: string } | null>(null);
  const scope = { accountId: userId || "", churchId: churchId || "" };
  const rt: Runtime = {
    lang,
    request,
    native,
    preview: (path) => preview({ path, owner: JSON.stringify(scope) }),
    onDisable: () => disableLibrary(scope),
    save,
    Code,
    query: search,
    go: (path, replace = false) => router("/app" + path, { replace }),
    open: native
      ? (url) => {
          void Browser.open({ url }).catch(() => window.open(url, "_blank", "noopener,noreferrer"));
        }
      : undefined,
  };
  if (!churchId || !userId) return <p role="status">{lang === "es" ? "Cargando…" : "Loading…"}</p>;
  const key = JSON.stringify([userId, churchId, selectedChurch.role, pathname, search]);
  if (pathname.endsWith("/training"))
    return (
      <>
        <Studies key={key} rt={rt} />
        {resource && resource.owner === JSON.stringify(scope) && (
          <Preview url={resource.path} close={() => preview(null)} rt={{ ...rt, scope, openSource }} />
        )}
      </>
    );
  if (selectedChurch.role !== "ADMIN")
    return (
      <p role="alert">
        {lang === "es" ? "Se requiere acceso de administrador." : "Administrator access required."}
      </p>
    );
  return pathname.endsWith("/visitors") ? <Visitors key={key} rt={rt} /> : <Weekly key={key} rt={rt} />;
}

export function TrainingTabs({ studies }: { studies: boolean }) {
  const es = locale() === "es";
  return (
    <div className="tc-life">
      <nav aria-label={es ? "Capacitación" : "Training"} className="lf-tabs">
        <Link aria-current={!studies ? "page" : undefined} to="/app/training">
          {es ? "Materiales" : "Materials"}
        </Link>
        <Link aria-current={studies ? "page" : undefined} to="/app/training?tab=studies">
          {es ? "Estudios semanales" : "Weekly studies"}
        </Link>
        <Link className="lf-varones-tab" to="/app/biblioteca">
          {es ? "Biblioteca VARONES" : "VARONES Library"}
        </Link>
      </nav>
    </div>
  );
}
