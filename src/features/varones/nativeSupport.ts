import { useLayoutEffect, type RefObject } from "react";
import { Capacitor } from "@capacitor/core";
import { Browser } from "@capacitor/browser";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { sharedFilePath } from "@/lib/shareFile";
import { isSourceAllowed } from "./runtime";

const native = Capacitor.isNativePlatform();

export async function openSource(url: string) {
  if (!/^https:\/\//i.test(url) || !isSourceAllowed(url)) throw new Error("Invalid library destination");
  const { hostname } = new URL(url);
  if (hostname === "www.paypal.com" || hostname === "checkout.stripe.com") {
    if (!navigator.userActivation?.isActive || !document.querySelector(".vp-lib dialog.vp-dialog[open]")) {
      throw new Error("Checkout requires confirmation");
    }
  }
  if (native) {
    await Browser.open({ url });
  } else {
    window.open(url, "_blank", "noopener,noreferrer");
  }
}

export async function saveLibraryFile(blob: Blob, name: string) {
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
  const file = await Filesystem.writeFile({ directory: Directory.Cache, path, data, recursive: true });
  try {
    await Share.share({ files: [file.uri], title: name });
  } catch (error) {
    if (!(error instanceof Error && /cancel/i.test(error.message))) throw error;
  } finally {
    // Some receiving apps finish reading the file after the share sheet closes.
    window.setTimeout(() => {
      void Filesystem.deleteFile({ directory: Directory.Cache, path }).catch(() => undefined);
    }, 600_000);
  }
}

export function useLibraryDockOffset(navRef: RefObject<HTMLElement>, mobile: boolean) {
  useLayoutEffect(() => {
    const root = document.documentElement;
    const navigation = mobile ? navRef.current : null;
    const measure = () => {
      const height = navigation?.getBoundingClientRect().height ?? 0;
      root.style.setProperty("--vp-dock-bottom", Math.ceil(height) + "px");
    };
    measure();
    const observer = typeof ResizeObserver === "function" && navigation ? new ResizeObserver(measure) : null;
    if (navigation) observer?.observe(navigation);
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
      root.style.removeProperty("--vp-dock-bottom");
    };
  }, [navRef, mobile]);
}
