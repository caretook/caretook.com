import { describe, expect, it } from "vitest";
import {
  DEFAULT_PROVIDERS_VIEW,
  DEFAULT_TAGS_VIEW,
  MAX_GROUP_SETUP,
  mergeGroupSetup,
  resolveGroupSetup,
  resolveAuthorAvatars,
  resolveDaySummaryMode,
  showAuthorAvatars,
  resolveInstallTip,
  DEFAULT_TIMELINE_VIEW,
  resolveProvidersView,
  resolveTagsView,
  resolveTimelineView,
  savedOrDefault,
  userPreferencesZSchema,
} from "./userPreferences";
import { DEFAULT_LANGUAGE } from "./language";

describe("providersView (B-909)", () => {
  it("parses either layout and refuses anything else", () => {
    expect(userPreferencesZSchema.parse({ providersView: "cards" })).toEqual({ providersView: "cards" });
    expect(userPreferencesZSchema.parse({ providersView: "rows" })).toEqual({ providersView: "rows" });
    expect(userPreferencesZSchema.safeParse({ providersView: "grid" }).success).toBe(false);
  });

  it("resolves to Condensed when unset", () => {
    expect(DEFAULT_PROVIDERS_VIEW).toBe("rows");
    expect(resolveProvidersView(null)).toBe("rows");
    expect(resolveProvidersView({})).toBe("rows");
    expect(resolveProvidersView({ timelineView: "cards" })).toBe("rows");
    expect(resolveProvidersView({ providersView: "cards" })).toBe("cards");
  });

  it("leaves the timeline's layout alone", () => {
    expect(resolveTimelineView({ providersView: "cards" })).toBe(DEFAULT_TIMELINE_VIEW);
    expect(resolveTimelineView({ timelineView: "cards", providersView: "rows" })).toBe("cards");
  });
});

describe("daySummary", () => {
  it("reads as off when unset, and as on when stored on or as the old full line", () => {
    expect(resolveDaySummaryMode(null)).toBe("off");
    expect(resolveDaySummaryMode({})).toBe("off");
    expect(resolveDaySummaryMode({ daySummary: "off" })).toBe("off");
    expect(resolveDaySummaryMode(userPreferencesZSchema.parse({ daySummary: "highlights" }))).toBe(
      "highlights",
    );
    expect(resolveDaySummaryMode(userPreferencesZSchema.parse({ daySummary: "full" }))).toBe("highlights");
    expect(userPreferencesZSchema.safeParse({ daySummary: "some" }).success).toBe(false);
  });
});

describe("tagsView", () => {
  it("parses either layout and refuses anything else", () => {
    expect(userPreferencesZSchema.parse({ tagsView: "cards" })).toEqual({ tagsView: "cards" });
    expect(userPreferencesZSchema.parse({ tagsView: "rows" })).toEqual({ tagsView: "rows" });
    expect(userPreferencesZSchema.safeParse({ tagsView: "grid" }).success).toBe(false);
  });

  it("resolves to Condensed when unset, apart from the other layouts", () => {
    expect(DEFAULT_TAGS_VIEW).toBe("rows");
    expect(resolveTagsView(null)).toBe("rows");
    expect(resolveTagsView({})).toBe("rows");
    expect(resolveTagsView({ timelineView: "cards", providersView: "cards" })).toBe("rows");
    expect(resolveTagsView({ tagsView: "cards" })).toBe("cards");
    expect(resolveProvidersView({ tagsView: "cards" })).toBe(DEFAULT_PROVIDERS_VIEW);
  });
});

describe("groupSetup", () => {
  const A = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8c0a01";
  const B = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8c0a02";

  it("keeps both devices' groups and retirements, and never drops opened", () => {
    const phone = { [A]: { opened: true as const, retired: ["help" as const] } };
    const laptop = { [A]: { retired: ["entry" as const] }, [B]: { opened: true as const } };
    expect(mergeGroupSetup(phone, laptop)).toEqual({
      [A]: { opened: true, retired: ["help", "entry"] },
      [B]: { opened: true },
    });
    expect(mergeGroupSetup(laptop, phone)).toEqual({
      [A]: { opened: true, retired: ["entry", "help"] },
      [B]: { opened: true },
    });
    expect(mergeGroupSetup(phone, { [A]: {} })).toEqual(phone);
    expect(mergeGroupSetup(phone, { [A]: { retired: ["help"] } })).toEqual(phone);
    expect(mergeGroupSetup(null, undefined)).toEqual({});
  });

  it("keeps openedInApp from either side, apart from opened (B-3985)", () => {
    const web = { [A]: { opened: true as const } };
    const app = { [A]: { openedInApp: true as const } };
    const both = { [A]: { opened: true, openedInApp: true } };
    expect(mergeGroupSetup(web, app)).toEqual(both);
    expect(mergeGroupSetup(app, web)).toEqual(both);
    expect(mergeGroupSetup(web, web)).toEqual(web);
    expect(userPreferencesZSchema.parse({ groupSetup: both })).toEqual({ groupSetup: both });
  });

  it("holds the cap, keeping the newest groups", () => {
    const id = (n: number) => `0b6f3c1e-5d1a-4c2e-9a77-${n.toString().padStart(12, "0")}`;
    const full = Object.fromEntries(
      Array.from({ length: MAX_GROUP_SETUP }, (_, n) => [id(n), { opened: true as const }]),
    );
    const merged = mergeGroupSetup(full, { [id(MAX_GROUP_SETUP)]: { opened: true } });
    expect(Object.keys(merged)).toHaveLength(MAX_GROUP_SETUP);
    expect(merged[id(0)]).toBeUndefined();
    expect(merged[id(MAX_GROUP_SETUP)]).toEqual({ opened: true });
    expect(userPreferencesZSchema.safeParse({ groupSetup: merged }).success).toBe(true);
    expect(userPreferencesZSchema.safeParse({ groupSetup: { ...full, [id(999_999)]: {} } }).success).toBe(
      false,
    );
  });

  it("parses a record and refuses an unknown nudge, a key that isn't a group id, or another field", () => {
    const setup = { [A]: { opened: true, retired: ["help", "entry"] } };
    expect(userPreferencesZSchema.parse({ groupSetup: setup })).toEqual({ groupSetup: setup });
    for (const groupSetup of [
      { [A]: { retired: ["tour"] } },
      { "not-a-group": { opened: true } },
      { [A]: { opened: false } },
      { [A]: { dismissed: true } },
    ])
      expect(userPreferencesZSchema.safeParse({ groupSetup }).success).toBe(false);
  });

  it("resolves to no record when unset", () => {
    expect(resolveGroupSetup(null)).toEqual({});
    expect(resolveGroupSetup({ groupSetup: { [B]: { opened: true } } })).toEqual({ [B]: { opened: true } });
  });
});

describe("installTip", () => {
  it("parses never and refuses anything else", () => {
    expect(userPreferencesZSchema.parse({ installTip: "never" })).toEqual({ installTip: "never" });
    expect(userPreferencesZSchema.parse({})).toEqual({});
    for (const installTip of ["later", true, null])
      expect(userPreferencesZSchema.safeParse({ installTip }).success).toBe(false);
  });

  it("resolves to unset unless it's never, whatever is stored", () => {
    expect(resolveInstallTip(null)).toBeUndefined();
    expect(resolveInstallTip({})).toBeUndefined();
    expect(resolveInstallTip({ installTip: "never" })).toBe("never");
    for (const stored of ["later", true, null])
      expect(resolveInstallTip({ installTip: stored as never })).toBeUndefined();
  });
});

describe("savedOrDefault", () => {
  it("gives the saved language, else the default", () => {
    expect(savedOrDefault({ language: "es" })).toBe("es");
    expect(savedOrDefault(null)).toBe(DEFAULT_LANGUAGE);
    expect(savedOrDefault({})).toBe(DEFAULT_LANGUAGE);
    expect(savedOrDefault({ language: "xx" } as never)).toBe(DEFAULT_LANGUAGE);
  });
});

describe("authorAvatars", () => {
  it("unset hides them unless two or more authors are filtered; a choice wins either way", () => {
    for (const authors of [0, 1]) expect(showAuthorAvatars(undefined, authors)).toBe(false);
    for (const authors of [2, 3]) expect(showAuthorAvatars(undefined, authors)).toBe(true);
    for (const authors of [0, 1, 2, 3]) {
      expect(showAuthorAvatars("show", authors)).toBe(true);
      expect(showAuthorAvatars("hide", authors)).toBe(false);
    }
  });

  it("reads an unknown stored value as unset", () => {
    expect(resolveAuthorAvatars({})).toBeUndefined();
    expect(resolveAuthorAvatars({ authorAvatars: "hide" })).toBe("hide");
    expect(resolveAuthorAvatars({ authorAvatars: "sometimes" } as never)).toBeUndefined();
  });
});
