import { connections } from "@caretook/data/i18n";
import { describe, expect, test } from "vitest";
import { askedOn, assistantsGroupFor, canAskAgain, connectClients, guideView, mcpUrl } from "./connectGuide";

const CONNECT_CLIENTS = connectClients();
const { off: OFF_NOTE, viewer: VIEWER_NOTE } = connections.text.guide;

describe("mcpUrl", () => {
  test("is the page's origin plus /mcp", () => {
    expect(mcpUrl(undefined, "https://caretook.example")).toBe("https://caretook.example/mcp");
    expect(mcpUrl("", "http://localhost:5173")).toBe("http://localhost:5173/mcp");
  });

  test("prefers the configured API origin (the native app's web origin), trailing slash or not", () => {
    expect(mcpUrl("https://api.example.com", "capacitor://localhost")).toBe("https://api.example.com/mcp");
    expect(mcpUrl("https://api.example.com/", "capacitor://localhost")).toBe("https://api.example.com/mcp");
  });
});

describe("the clients", () => {
  test("Claude then ChatGPT, 3 or 4 steps each, and an https help link", () => {
    expect(CONNECT_CLIENTS.map((c) => c.name)).toEqual(["Claude", "ChatGPT"]);
    for (const c of CONNECT_CLIENTS) {
      expect(c.steps.length).toBeGreaterThanOrEqual(3);
      expect(c.steps.length).toBeLessThanOrEqual(4);
      expect(new URL(c.help.href).protocol).toBe("https:");
    }
  });
});

describe("guideView", () => {
  test("a group with the switch on: the steps, no note", () => {
    const steps = { show: "steps", viewerNote: null };
    expect(guideView({ role: "owner", enabled: true }, true)).toEqual(steps);
    expect(guideView({ role: "caretaker", enabled: true })).toEqual(steps);
  });

  test("a group with the switch off: the off note, which tells an owner to turn it on", () => {
    expect(guideView({ role: "owner", enabled: false }, true)).toEqual({ show: "off", note: OFF_NOTE.owner });
    expect(guideView({ role: "caretaker", enabled: false })).toEqual({ show: "off", note: OFF_NOTE.member });
    // A role not yet synced.
    expect(guideView({ role: null, enabled: true })).toMatchObject({ show: "off" });
  });

  test("the easy roles get no guide at all", () => {
    expect(guideView({ role: "easy_helper", enabled: true })).toEqual({ show: "none" });
    expect(guideView({ role: "easy_viewer", enabled: false })).toEqual({ show: "none" });
  });

  test("a viewer gets the steps with the read-only note", () => {
    expect(guideView({ role: "viewer", enabled: true })).toEqual({ show: "steps", viewerNote: VIEWER_NOTE });
  });
});

describe("the group Devices points to", () => {
  const june = { id: "june", role: "caretaker" };
  const ray = { id: "ray", role: "viewer" };
  const easy = { id: "easy", role: "easy_helper" };

  test("the remembered one, else the first, never one with an easy role or no role yet", () => {
    expect(assistantsGroupFor([june, ray], "ray")).toBe(ray);
    expect(assistantsGroupFor([june, ray], null)).toBe(june);
    expect(assistantsGroupFor([june, ray], "left")).toBe(june);
    expect(assistantsGroupFor([easy, june], "easy")).toBe(june);
    expect(assistantsGroupFor([{ id: "new", role: null }, ray], "new")).toBe(ray);
    expect(assistantsGroupFor([easy], "easy")).toBeUndefined();
    expect(assistantsGroupFor([], null)).toBeUndefined();
  });
});

describe("asking the owners", () => {
  const now = new Date("2026-11-21T18:00:00.000Z");
  const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();

  test("may ask with no request, and again only once the window has passed", () => {
    expect(canAskAgain(null, now, 7)).toBe(true);
    expect(canAskAgain(daysAgo(0), now, 7)).toBe(false);
    expect(canAskAgain(daysAgo(6.9), now, 7)).toBe(false);
    expect(canAskAgain(daysAgo(7), now, 7)).toBe(true);
    expect(canAskAgain(daysAgo(30), now, 7)).toBe(true);
  });

  test("says the day of the last request, in the given zone", () => {
    expect(askedOn("2026-11-21T18:00:00.000Z", "America/Los_Angeles", "en")).toBe("Asked on November 21");
    expect(askedOn("2026-11-22T03:00:00.000Z", "America/Los_Angeles", "en")).toBe("Asked on November 21");
    expect(askedOn("2026-11-22T03:00:00.000Z", "UTC", "en")).toBe("Asked on November 22");
  });
});
