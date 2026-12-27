import { readFileSync } from "node:fs";
import { createElement, Fragment } from "react";
import { MemoryRouter } from "react-router-dom";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppLayout } from "@/layouts/AppLayout";
import {
  MOBILE_NAV_BASE_HEIGHT,
  MOBILE_NAV_CONTENT_CLEARANCE_CSS,
  MOBILE_NAV_HEIGHT_CSS,
  MOBILE_NAV_RESERVED_SPACE,
  MOBILE_NAV_RESERVE_GAP,
  MOBILE_NAV_SAFE_BOTTOM,
  MOBILE_PAGE_BOTTOM_BUFFER,
  getMobileNavContentClearanceCss,
  getMobileNavHeightCss,
  getMobilePageBottomBuffer,
  getMobileNavSafeBottom,
  getMobileNavReservedSpace,
  isMobileKeyboardOpen,
} from "./mobileNavLayout";

vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => true, useResponsiveLayout: () => ({ isPhone: true }) }));
vi.mock("@/hooks/usePushNotifications", () => ({ usePushNotifications: vi.fn() }));
vi.mock("@/hooks/useEventCheckInQueueSync", () => ({ useEventCheckInQueueSync: vi.fn() }));
vi.mock("@/hooks/useSongLyricsProposalSync", () => ({ useSongLyricsProposalSync: vi.fn() }));
vi.mock("@/providers/ChurchProvider", () => ({ useChurch: () => ({ selectedChurch: null }) }));
vi.mock("@/providers/NotificationsProvider", () => ({ NotificationsProvider: Fragment }));
vi.mock("@/components/AppSidebar", () => ({ AppSidebar: () => null }));
vi.mock("@/components/NotificationBell", () => ({ NotificationBell: () => null }));
const audio = vi.hoisted(() => ({ active: false, offset: vi.fn() }));
vi.mock("@/features/varones/native", () => ({ LibraryShell: Fragment }));
vi.mock("@/features/varones/nativeSupport", () => ({ useLibraryDockOffset: audio.offset }));
vi.mock("@/features/varones/player", () => ({ usePlayer: () => audio }));
vi.mock("@/components/ChatDock", () => ({ ChatDock: () => "Chat abierto" }));

describe("floating chat and navigation clearance", () => {
  afterEach(() => { cleanup(); audio.active = false; audio.offset.mockClear(); vi.restoreAllMocks(); });
  it.each([
    ["/app/weekly", false],
    ["/app/biblioteca?view=audio", false],
    ["/app/biblioteca?id=ryle-la-cruz&mode=audio&pista=1", false],
    ["/app/visitors/", false],
    ["/app/training", false],
    ["/app/training?tab=studies&plan=qa", false],
    ["/app/media/sermon", false],
    ["/app", true],
    ["/app/services", true],
    ["/app/ministries", true],
  ] as const)("keeps the mobile bar accessible on %s", (route, chatVisible) => {
    render(createElement(MemoryRouter, { initialEntries: [route] }, createElement(AppLayout)));
    expect(Boolean(screen.queryByText("Chat abierto"))).toBe(chatVisible);
    expect(screen.getByRole("button", { name: "Abrir menú completo" })).toBeEnabled();
    const clearance = screen.getByTestId("mobile-content-scrollport").style.scrollPaddingBottom;
    expect(clearance).toContain("var(--tchurch-mobile-content-clearance");
    expect(clearance.includes("3.75rem")).toBe(chatVisible);
    expect(clearance).not.toContain("--vp-dock-height");
  });

  it.each(["/app", "/app/services", "/app/biblioteca", "/app/messages"])(
    "adds player clearance on %s without removing the bar or exposing chat",
    (route) => {
      audio.active = true;
      // jsdom drops custom properties assigned to height and paddingBottom. Capture the actual React write.
      const reserve = vi.spyOn(CSSStyleDeclaration.prototype, route.endsWith("/messages") ? "paddingBottom" : "height", "set");
      render(createElement(MemoryRouter, { initialEntries: [route] }, createElement(AppLayout)));
      expect(screen.queryByText("Chat abierto")).toBeNull();
      const bar = screen.getByTestId("mobile-bottom-nav");
      expect(audio.offset.mock.calls.at(-1)?.[0].current).toBe(bar);
      expect(audio.offset.mock.calls.at(-1)?.[1]).toBe(true);
      const scroller = screen.getByTestId("mobile-content-scrollport");
      expect(scroller.style.scrollPaddingBottom).toContain("--vp-dock-height");
      expect(scroller.style.scrollPaddingBottom).toContain("--tchurch-mobile-content-clearance");
      expect(reserve).toHaveBeenCalledWith(scroller.style.scrollPaddingBottom);
      expect(scroller.querySelector("[data-route-content]")?.hasAttribute("data-private-controls")).toBe(route.endsWith("/biblioteca"));
    },
  );
});

function expectOrder(source: string, labels: string[]) {
  const indexes = labels.map((label) => source.indexOf(label));
  indexes.forEach((index, itemIndex) => {
    expect(index, `${labels[itemIndex]} should be present`).toBeGreaterThanOrEqual(0);
  });

  for (let index = 1; index < indexes.length; index += 1) {
    expect(indexes[index], `${labels[index]} should follow ${labels[index - 1]}`).toBeGreaterThan(indexes[index - 1]);
  }
}

describe("mobile nav layout", () => {
  it("uses a stable bottom inset so browser chrome scroll cannot resize the tab bar", () => {
    expect(getMobileNavSafeBottom()).toBe(MOBILE_NAV_SAFE_BOTTOM);
  });

  it("reserves enough fixed space below every mobile page for the nav and tap clearance", () => {
    expect(getMobileNavReservedSpace()).toBe(MOBILE_NAV_RESERVED_SPACE);
    expect(MOBILE_NAV_RESERVED_SPACE).toBe(MOBILE_NAV_BASE_HEIGHT + MOBILE_NAV_RESERVE_GAP);
    expect(MOBILE_NAV_RESERVED_SPACE).toBeGreaterThanOrEqual(120);
    expect(getMobilePageBottomBuffer()).toBe(MOBILE_PAGE_BOTTOM_BUFFER);
  });

  it("uses CSS safe-area values for live viewport clearance", () => {
    expect(getMobileNavHeightCss()).toBe(MOBILE_NAV_HEIGHT_CSS);
    expect(getMobileNavContentClearanceCss()).toBe(MOBILE_NAV_CONTENT_CLEARANCE_CSS);
    expect(MOBILE_NAV_CONTENT_CLEARANCE_CSS).toContain("--app-safe-area-bottom");
    expect(MOBILE_NAV_CONTENT_CLEARANCE_CSS).toContain("--tchurch-mobile-nav-height");
  });

  it("keeps AppLayout nav geometry stable while adapting to the native keyboard viewport", () => {
    const source = readFileSync(`${process.cwd()}/src/layouts/AppLayout.tsx`, "utf8");

    expect(source).toContain("mobileNavGeometryStyle");
    expect(source).toContain('data-mobile-shell={showShortcutBar ? "true" : undefined}');
    expect(source).toContain("h-svh max-h-svh min-h-0 overflow-hidden overscroll-none");
    expect(source).toContain('data-testid={showShortcutBar ? "mobile-content-scrollport" : undefined}');
    expect(source).toContain('data-testid="mobile-bottom-nav"');
    expect(source).toContain("scrollPaddingBottom");
    expect(source).toContain("MOBILE_CONTENT_WITH_CHAT_CLEARANCE");
    expect(source).toContain("keyboardOpen ? 0");
    expect(source).toContain("isMessagesRoute || hideChatDock ? MOBILE_CONTENT_CLEARANCE : MOBILE_CONTENT_WITH_CHAT_CLEARANCE");
    expect(source).toContain("var(--app-safe-area-bottom, var(--tchurch-mobile-safe-bottom, 22px))");
    expect(source).toContain("h-[3.75rem]");
    expect(source).toContain("window.visualViewport");
    expect(source).toContain("isMobileKeyboardOpen");
    expect(source).toContain('viewport.addEventListener("resize", update)');
    expect(source).toContain("showShortcutBar && !keyboardOpen");
    expect(source).toContain('const isSermonsRoute = location.pathname === "/app/media"');
    expect(source).toContain('const contentRouteKey = isLibraryRoute || isSermonsRoute || path === "/app/ministries" ? location.pathname : routeKey');
    expect(source).toContain("key={contentRouteKey}");
    expect(source).toContain("<ChatDock keyboardOpen={keyboardOpen} hasBottomNav={showShortcutBar} />");
    expect(source).toContain("!hideChatDock ? <ChatDock keyboardOpen={keyboardOpen} hasBottomNav={showShortcutBar} /> : null");

    const sidebarCloseIndex = source.indexOf("</SidebarInset>");
    const navIndex = source.indexOf('data-testid="mobile-bottom-nav"');
    expect(navIndex).toBeGreaterThan(sidebarCloseIndex);
  });

  it("does not mistake browser viewport resize or zoom for an open keyboard", () => {
    expect(isMobileKeyboardOpen({
      innerHeight: 900,
      viewportHeight: 620,
      viewportOffsetTop: 0,
      viewportScale: 1,
      activeElement: document.body,
    })).toBe(false);

    const input = document.createElement("input");
    document.body.appendChild(input);
    input.focus();

    expect(isMobileKeyboardOpen({
      innerHeight: 900,
      viewportHeight: 620,
      viewportOffsetTop: 0,
      viewportScale: 1,
      activeElement: document.activeElement,
    })).toBe(true);

    expect(isMobileKeyboardOpen({
      innerHeight: 900,
      viewportHeight: 620,
      viewportOffsetTop: 0,
      viewportScale: 1.25,
      activeElement: document.activeElement,
    })).toBe(false);

    input.remove();
  });

  it("keeps mobile pages clear of the fixed bottom navigation", () => {
    const css = readFileSync(`${process.cwd()}/src/index.css`, "utf8");

    expect(css).toContain('[data-mobile-shell="true"] .mobile-page');
    expect(css).toContain("--tchurch-mobile-page-bottom-buffer");
    expect(css).toContain("scroll-margin-bottom");
    expect(css).toContain("env(safe-area-inset-bottom");
    expect(css).toContain("height: 100svh");
    expect(css).toContain("max-height: 100svh");
    expect(css).toContain("overscroll-behavior: none");
  });

  it("applies mobile page clearance to every primary bottom-tab screen", () => {
    const primaryScreens = ["Dashboard", "Services", "Giving", "Ministries", "Devotionals", "Announcements"];

    for (const screen of primaryScreens) {
      const source = readFileSync(`${process.cwd()}/src/pages/app/${screen}.tsx`, "utf8");
      expect(source).toContain("mobile-page");
    }
  });

  it("keeps the five primary hubs in the new mobile information architecture", () => {
    const appLayoutSource = readFileSync(`${process.cwd()}/src/layouts/AppLayout.tsx`, "utf8");
    const sidebarSource = readFileSync(`${process.cwd()}/src/components/AppSidebar.tsx`, "utf8");

    expectOrder(appLayoutSource, [
      'label: "Inicio"',
      'label: "Agenda"',
      'label: "Servicios"',
      'label: "Comunidad"',
      'label: "Más"',
    ]);
    expectOrder(sidebarSource, [
      'title: "Servicios"',
      'title: "Agenda"',
      'title: "Comunidad"',
      'title: "Devocionales"',
      'title: "Dar"',
      'title: "Ministerios"',
      'title: "Personas"',
    ]);
    expect(sidebarSource).not.toContain('title: "Oración"');
    expect(sidebarSource).toContain('title: "Biblioteca VARONES", url: "/app/biblioteca"');
    expect(sidebarSource).toContain('className="h-11 w-11 shrink-0');
    expect(sidebarSource).toContain('className="min-h-11 group-data-[collapsible=icon]:!size-11"');
  });

  it("shows recent announcements above my ministries on the dashboard", () => {
    const source = readFileSync(`${process.cwd()}/src/pages/app/Dashboard.tsx`, "utf8");
    const orderedSectionSource = source.slice(source.indexOf("announcements.length > 0"));

    expectOrder(source, ['label: "Anuncios"', 'label: "Ministerios"']);
    expectOrder(orderedSectionSource, ["Anuncios recientes", "Mis ministerios"]);
    expect(source).toContain("announcements.slice(0, 3)");
    expect(source).toContain("Boletín de la iglesia");
    expect(source).toContain('featured ? "h-60" : "h-40"');
  });

  it("keeps announcements as a calm feed above mobile nav clearance", () => {
    const source = readFileSync(`${process.cwd()}/src/pages/app/Announcements.tsx`, "utf8");

    expect(source).toContain("mobile-page mx-auto max-w-5xl space-y-5");
    expect(source).toContain('<SectionNav section="community" label="Comunidad" />');
    expect(source).toContain("AnnouncementAiImageField");
    expect(source).toContain("announcement.imageUrl");
    expect(source).toContain("src={announcement.imageUrl}");
    expect(source).toContain("Crear anuncio");
  });

  it("keeps every ministry detail section scrollable above the bottom nav", () => {
    const detailSource = readFileSync(`${process.cwd()}/src/pages/app/MinistryDetail.tsx`, "utf8");
    const resourceSource = readFileSync(`${process.cwd()}/src/components/MinistryResources.tsx`, "utf8");

    expect(detailSource).toContain("pb-[calc(var(--tchurch-mobile-content-clearance");
    expect(detailSource).toContain("--tchurch-mobile-nav-reserved");
    expect(detailSource).toContain('value="finance"');
    expect(detailSource).toContain('value="announcements"');
    expect(resourceSource).not.toContain("pb-[calc(var(--tchurch-mobile-content-clearance");
    expect(resourceSource).not.toContain("md:pb-0");
  });
});
