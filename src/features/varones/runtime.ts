import type { ComponentType } from "react";
export type Scope = { accountId: string; churchId: string };
export type LibraryRuntime = {
  scope: Scope;
  lang: "es" | "en";
  go: (path: string, replace?: boolean) => void;
  query: string;
  native: boolean;
  request: <T>(path: string, input?: unknown) => Promise<T>;
  save: (blob: Blob, name: string) => Promise<void>;
  openSource: (url: string) => Promise<void>;
  Code?: ComponentType<{ url: string }>;
};
export const site = "https://varonespodcast.com";
export const appSite = "https://www.tchurchapp.com";
const sourceHosts = new Set([
  "www.gutenberg.org",
  "ccel.org",
  "www.ccel.org",
  "www.spurgeon.org",
  "www.spurgeongems.org",
  "nicaealibrary.com",
  "bookofconcord.cph.org",
  "es.ligonier.org",
  "librivox.org",
  "www.ibsj.org",
  "www.youtube.com",
  "www.chapellibrary.org",
  "www.augustinus.it",
  "summa.upsa.es",
  "www.coalicionporelevangelio.org",
  "varonespodcast.com",
  "www.varonespodcast.com",
]);
export function isSourceAllowed(value: string) {
  try {
    const u = new URL(value);
    if (u.protocol !== "https:" || u.port || u.username || u.password) return false;
    if (u.hostname === "www.paypal.com")
      return (
        u.pathname === "/checkoutnow" &&
        u.searchParams.getAll("token").length === 1 &&
        /^[A-Z0-9]{1,36}$/.test(u.searchParams.get("token") ?? "")
      );
    if (u.hostname === "checkout.stripe.com")
      return /^\/[cg]\/pay\/cs_(?:live|test)_[a-zA-Z0-9]+$/.test(u.pathname);
    return sourceHosts.has(u.hostname);
  } catch {
    return false;
  }
}
