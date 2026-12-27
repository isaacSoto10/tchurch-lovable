import { describe, expect, it } from "vitest";
import {
  areAppRoutesEquivalent,
  normalizeAppRoute,
  routeFromAppUrl,
  routeFromNotificationData,
  shouldApplyNativeLaunchRoute,
} from "@/lib/navigation";

describe("mobile app navigation helpers", () => {
  it("normalizes app-relative routes", () => {
    expect(normalizeAppRoute("/events/event-1")).toBe("/app/events/event-1");
    expect(normalizeAppRoute("/app/events/event-1/qr")).toBe("/app/events/event-1/qr");
    expect(normalizeAppRoute("#/app/events/event-1")).toBe("/app/events/event-1");
    expect(normalizeAppRoute("/events/event-1?tab=registration")).toBe("/app/events/event-1/rsvp");
    expect(normalizeAppRoute("/app/events/event-1?tab=rsvp")).toBe("/app/events/event-1/rsvp");
  });

  it("resolves supported deep link URL shapes to event routes", () => {
    expect(routeFromAppUrl("https://tchurchapp.com/app/events/event-1")).toBe("/app/events/event-1");
    expect(routeFromAppUrl("https://tchurchapp.com/events/event-1?tab=registration")).toBe("/app/events/event-1/rsvp");
    expect(routeFromAppUrl("tchurchapp://app/events/event-1/qr")).toBe("/app/events/event-1/qr");
    expect(routeFromAppUrl("tchurchapp://events/event-1/scanner")).toBe("/app/events/event-1/scanner");
  });

  it("resolves supported ministry deep links", () => {
    expect(routeFromAppUrl("https://tchurchapp.com/app/ministries/ministry-1")).toBe("/app/ministries/ministry-1");
    expect(routeFromAppUrl("tchurchapp://app/ministries/ministry-1")).toBe("/app/ministries/ministry-1");
    expect(routeFromAppUrl("tchurchapp://ministries/ministry-1")).toBe("/app/ministries/ministry-1");
  });

  it("preserves church invite query deep links", () => {
    expect(routeFromAppUrl("https://www.tchurchapp.com/join-church?invite=Mixed_token%2F%2B")).toBe("/join-church?invite=Mixed_token%2F%2B");
    expect(routeFromAppUrl("tchurchapp://join-church?token=Mixed_token%2F%2B")).toBe("/join-church?token=Mixed_token%2F%2B");
    expect(routeFromAppUrl("tchurchapp://tchurchapp.com?code=ABC12345")).toBe("/join-church?code=ABC12345");
    expect(routeFromAppUrl("https://www.tchurchapp.com?code=ABC12345")).toBe("/join-church?code=ABC12345");
  });

  it("keeps one-time audience /present links outside native routing", () => {
    const token = "A".repeat(48);
    expect(routeFromAppUrl(`https://tchurchapp.com/present#${token}`)).toBeNull();
    expect(routeFromAppUrl(`https://www.tchurchapp.com/present#${token}`)).toBeNull();
    expect(routeFromAppUrl("https://www.tchurchapp.com/present/#/app/events/demo")).toBeNull();
  });

  it("accepts hash routes only on supported app URLs and local route strings", () => {
    expect(routeFromAppUrl("tchurchapp://tchurchapp.com/#/app/giving?success=true")).toBe("/app/giving?success=true");
    expect(routeFromAppUrl("https://www.tchurchapp.com/#/app/events/demo")).toBe("/app/events/demo");
    expect(routeFromAppUrl("#/app/events/demo")).toBe("/app/events/demo");
    expect(routeFromAppUrl("https://example.com/#/app/events/demo")).toBeNull();
    expect(routeFromAppUrl("https://www.tchurchapp.com:8443/#/app/events/demo")).toBeNull();
    expect(routeFromAppUrl("https://name@www.tchurchapp.com/#/app/events/demo")).toBeNull();
    expect(routeFromAppUrl("http://www.tchurchapp.com/#/app/events/demo")).toBeNull();
    expect(routeFromAppUrl("https://www.tchurchapp.com/#//example.com")).toBeNull();
    expect(routeFromNotificationData({ route: "https://example.com/#/app/events/demo" })).toBeNull();
  });

  it("keeps the section, audio and track when resolving a Tchurch library deep link", () => {
    const query = "?id=ryle-la-cruz&mode=audio&pista=1";
    const destination = "/app/biblioteca" + query;
    expect(routeFromAppUrl("tchurchapp://biblioteca" + query)).toBe(destination);
    expect(routeFromAppUrl("https://www.tchurchapp.com/biblioteca/" + query)).toBe(destination);
    expect(routeFromAppUrl("#/app/biblioteca" + query)).toBe(destination);
    expect(routeFromNotificationData({ route: "biblioteca?view=audio" })).toBe("/app/biblioteca?view=audio");
    expect(routeFromAppUrl("https://example.invalid/biblioteca" + query)).toBeNull();
  });

  it("opens My Assignments from a calendar change notice", () => {
    expect(routeFromNotificationData({ route: "/assignments" })).toBe("/app/my-assignments");
    expect(routeFromNotificationData({ data: { route: "/app/assignments?filter=accepted" } })).toBe("/app/my-assignments?filter=accepted");
  });

  it("opens the affected service directly from a preparation notice", () => {
    expect(routeFromNotificationData({ route: "/services/sunday-1" })).toBe("/app/services/sunday-1");
  });

  it("preserves the selected study and tab when opening a group notification", () => {
    const id = "544abcbc-e4a2-46b2-b3c7-53cce49a5424";
    expect(routeFromNotificationData({ route: "/training?tab=studies&plan=" + id }))
      .toBe("/app/training?tab=studies&plan=" + id);
  });

  it("builds event routes from push notification payloads", () => {
    expect(routeFromNotificationData({ eventId: "event-1" })).toBe("/app/events/event-1");
    expect(routeFromNotificationData({ event_id: "event-1", action: "scanner" })).toBe("/app/events/event-1/scanner");
    expect(routeFromNotificationData({ event: { id: "event-1" }, tab: "admin" })).toBe("/app/events/event-1/admin");
    expect(routeFromNotificationData({ route: "/events/event-1/qr" })).toBe("/app/events/event-1/qr");
    expect(routeFromNotificationData("events/event-1/participation")).toBe("/app/events/event-1/participation");
  });

  it("resolves event routes from iOS/APNs-style nested push data", () => {
    expect(routeFromNotificationData({
      aps: { alert: { title: "Evento" } },
      data: { eventId: "event-2", screen: "check-in" },
    })).toBe("/app/events/event-2/check-in");

    expect(routeFromNotificationData({
      aps: { alert: "Scanner" },
      payload: JSON.stringify({ event_id: "event-3", action: "scanner" }),
    })).toBe("/app/events/event-3/scanner");

    expect(routeFromNotificationData({
      data: { route: "/events/event-4/qr" },
    })).toBe("/app/events/event-4/qr");
  });

  it("supports Android push aliases for event navigation", () => {
    expect(routeFromNotificationData({ eventID: "event-5", tab: "myQr" })).toBe("/app/events/event-5/qr");
    expect(routeFromNotificationData({ eventId: "event-6", click_action: "event_check_in" })).toBe("/app/events/event-6/check-in");
    expect(routeFromNotificationData({ metadata: { targetUrl: "events/event-7/scanner" } })).toBe("/app/events/event-7/scanner");
    expect(routeFromNotificationData({ notification: { event_id: "event-8", view: "signup_items" } })).toBe("/app/events/event-8/participation");
    expect(routeFromNotificationData({ customData: JSON.stringify({ event_id: "event-9", type: "event_qr" }) })).toBe("/app/events/event-9/qr");
  });

  it("guards native launch routes from overriding in-app navigation", () => {
    expect(areAppRoutesEquivalent("/app", "/app/")).toBe(true);
    expect(shouldApplyNativeLaunchRoute("/app/ministries", "/app", "/app")).toBe(true);
    expect(shouldApplyNativeLaunchRoute("/app/ministries", "/app/ministries", "/app/ministries/ministry-1")).toBe(false);
    expect(shouldApplyNativeLaunchRoute("/app/ministries", "/app/ministries", "/app/ministries")).toBe(false);
  });
});

describe("public church links", () => {
  it.each([
    ["tchurchapp://signup", "/signup"],
    ["https://www.tchurchapp.com/sign-up/", "/signup"],
    ["tchurchapp://sign-in", "/login"],
    ["tchurchapp://create-church", "/create-church"],
    ["tchurchapp://signup?intent=create", "/create-church"],
    ["tchurchapp://onboarding?intent=create", "/create-church"],
    ["tchurchapp://onboarding?intent=join", "/onboarding?intent=join"],
    ["tchurchapp://onboarding", "/onboarding"],
    ["https://www.tchurchapp.com/sign-up?redirect_url=%2Fonboarding%3Fintent%3Dcreate&lang=es", "/create-church"],
    ["tchurchapp://sign-up?redirect_url=https://example.invalid", "/signup"],
    ["tchurchapp://signup?intent=create&code=AB12", "/join-church?intent=create&code=AB12"],
  ])("normalizes %s without an unregistered /app prefix", (url, route) => {
    expect(routeFromAppUrl(url)).toBe(route);
  });
});
