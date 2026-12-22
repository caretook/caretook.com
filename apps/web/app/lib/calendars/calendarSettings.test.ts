import type { CalendarSettings } from "./calendarSettings";

import { DETAILS_CONSENT_VERSION } from "@caretook/data/schema";
import { ORPCError } from "@orpc/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

// A member's calendar settings on the device: the cache,
// what's pending offline, and sending it later. The API is a stand-in.

const api = vi.hoisted(() => ({ get: vi.fn(), update: vi.fn() }));
vi.mock("../core/rpc", () => ({ rpc: { calendars: { settings: api } } }));

const {
  detailsConsentChange,
  forgetCalendarSettings,
  knownCalendarSettings,
  leftAfterSending,
  loadCalendarSettings,
  saveCalendarSettings,
  withChange,
  withCurrentConsent,
  withoutOutdatedConsent,
} = await import("./calendarSettings");
const { forgetUserData } = await import("../auth/forgetUserData");

const USER = "u1";
const GROUP = "g1";
const request = new Request("http://localhost/app/groups/g1/settings/calendar");
const offline = () => new TypeError("Failed to fetch");
const AGREE = { detailsConsent: true, detailsConsentVersion: DETAILS_CONSENT_VERSION };
const CACHE_KEY = `caretook:calendar:${USER}:${GROUP}`;
const PENDING_KEY = `caretook:calendar-pending:${USER}:${GROUP}`;

const store = new Map<string, string>();
vi.stubGlobal(
  "localStorage",
  new Proxy(
    {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    },
    {
      ownKeys: () => [...store.keys()],
      getOwnPropertyDescriptor: (_t, k) =>
        typeof k === "string" && store.has(k)
          ? { enumerable: true, configurable: true, value: store.get(k) }
          : undefined,
    },
  ),
);

/** The changes sent, in order. */
const sent = () => api.update.mock.calls.map(([change]) => change as unknown);

const settings = (v: Partial<CalendarSettings> = {}): CalendarSettings => ({
  groupId: GROUP,
  role: "caretaker",
  remindersOn: false,
  reminderLeads: ["eveningBefore", 60],
  doseDueOn: false,
  doseUnmarkedOn: false,
  detailsConsent: false,
  detailsConsentAt: null,
  detailsConsentVersion: null,
  detailsConsentStale: false,
  groupAllowsDetails: true,
  shareLevel: "generic",
  feed: { active: false, rotatedAt: null },
  ...v,
});

beforeEach(() => {
  forgetCalendarSettings();
  store.clear();
  api.get.mockReset();
  api.update.mockReset();
});

describe("withCurrentConsent", () => {
  const consentAt = "2026-03-02T18:00:00.000Z";

  it("reads a copy cached before the wording changed as out of date", () => {
    const cached = settings({
      detailsConsent: true,
      detailsConsentAt: consentAt,
      detailsConsentVersion: "2020-01-01",
      shareLevel: "details",
    });
    expect(withCurrentConsent(cached)).toMatchObject({
      detailsConsent: false,
      detailsConsentStale: true,
      shareLevel: "generic",
      detailsConsentAt: consentAt,
    });
  });

  it("leaves a current consent and a member who never agreed alone", () => {
    const current = settings({
      detailsConsent: true,
      detailsConsentAt: consentAt,
      detailsConsentVersion: DETAILS_CONSENT_VERSION,
      shareLevel: "details",
    });
    expect(withCurrentConsent(current)).toBe(current);
    const never = settings();
    expect(withCurrentConsent(never)).toBe(never);
  });
});

describe("withChange", () => {
  it("puts a change on top, the share level worked out again", () => {
    expect(withChange(settings(), { detailsConsent: true, remindersOn: true })).toMatchObject({
      detailsConsent: true,
      remindersOn: true,
      shareLevel: "details",
    });
    expect(withChange(settings({ groupAllowsDetails: false }), { detailsConsent: true }).shareLevel).toBe(
      "generic",
    );
    const agreed = settings({ detailsConsent: true, detailsConsentAt: "2026-11-18T18:00:00.000Z" });
    expect(withChange(agreed, { detailsConsent: true }).detailsConsentAt).toBe(agreed.detailsConsentAt);
    expect(withChange(agreed, { detailsConsent: false }).detailsConsentAt).toBeNull();

    const stale = settings({
      detailsConsentAt: "2026-03-02T18:00:00.000Z",
      detailsConsentVersion: "2020-01-01",
      detailsConsentStale: true,
    });
    expect(withChange(stale, { detailsConsent: true })).toMatchObject({
      detailsConsent: true,
      detailsConsentStale: false,
      detailsConsentAt: null,
      shareLevel: "details",
    });
    expect(withChange(stale, { detailsConsent: false })).toMatchObject({
      detailsConsent: false,
      detailsConsentStale: false,
      detailsConsentAt: null,
    });
    expect(withChange(stale, { remindersOn: true }).detailsConsentStale).toBe(true);
  });
});

describe("leftAfterSending", () => {
  it("keeps only what changed again since it was sent", () => {
    expect(leftAfterSending({ detailsConsent: true }, { detailsConsent: true })).toBeNull();
    expect(leftAfterSending({ detailsConsent: false, remindersOn: true }, { detailsConsent: true })).toEqual({
      detailsConsent: false,
      remindersOn: true,
    });
    expect(leftAfterSending({ reminderLeads: [60] }, { reminderLeads: [60] })).toBeNull();
    expect(leftAfterSending({ doseDueOn: true, doseUnmarkedOn: true }, { doseDueOn: true })).toEqual({
      doseUnmarkedOn: true,
    });
    expect(leftAfterSending({ doseUnmarkedOn: false }, { doseUnmarkedOn: true })).toEqual({
      doseUnmarkedOn: false,
    });
  });
});

describe("the consent's version (B-659)", () => {
  it("names the wording on screen when agreeing, and nothing when turning off", () => {
    expect(detailsConsentChange(true)).toEqual(AGREE);
    expect(detailsConsentChange(false)).toEqual({ detailsConsent: false });
  });

  it("counts a pending consent only at the current version", () => {
    expect(withoutOutdatedConsent(AGREE)).toEqual(AGREE);
    expect(withoutOutdatedConsent({ detailsConsent: false })).toEqual({ detailsConsent: false });
    expect(withoutOutdatedConsent({ detailsConsent: true })).toBeNull();
    expect(
      withoutOutdatedConsent({
        detailsConsent: true,
        detailsConsentVersion: "2020-01-01",
        remindersOn: true,
      }),
    ).toEqual({ remindersOn: true });
  });

  it("treats the consent and its version as one answer once sent", () => {
    expect(leftAfterSending(AGREE, AGREE)).toBeNull();
    const newer = { detailsConsent: true, detailsConsentVersion: "2099-01-01" };
    expect(leftAfterSending(newer, AGREE)).toEqual(newer);
  });

  it.each([
    ["saved before this fix", { detailsConsent: true, remindersOn: true }],
    [
      "for an older wording",
      { detailsConsent: true, detailsConsentVersion: "2020-01-01", remindersOn: true },
    ],
  ])("drops a pending consent %s on replay and keeps the rest", async (_name, stored) => {
    store.set(`caretook:calendar:${USER}:${GROUP}`, JSON.stringify(settings()));
    store.set(PENDING_KEY, JSON.stringify(stored));
    expect(knownCalendarSettings(USER, GROUP)).toMatchObject({ detailsConsent: false, remindersOn: true });

    api.update.mockResolvedValueOnce(settings({ remindersOn: true }));
    api.get.mockResolvedValueOnce(settings({ remindersOn: true }));
    expect(await loadCalendarSettings(request, USER, GROUP)).toMatchObject({
      online: true,
      settings: { detailsConsent: false, remindersOn: true },
    });
    expect(sent()).toEqual([{ groupId: GROUP, remindersOn: true }]);
    expect(store.has(PENDING_KEY)).toBe(false);
  });

  it("sends nothing when the outdated consent was all that was pending", async () => {
    store.set(PENDING_KEY, JSON.stringify({ detailsConsent: true, detailsConsentVersion: "2020-01-01" }));
    api.get.mockResolvedValueOnce(settings());
    await loadCalendarSettings(request, USER, GROUP);
    expect(api.update).not.toHaveBeenCalled();
    expect(store.has(PENDING_KEY)).toBe(false);
  });

  it("drops the consent when the server has moved past this app's wording, and still sends the rest", async () => {
    store.set(PENDING_KEY, JSON.stringify({ ...AGREE, remindersOn: true }));
    api.update.mockRejectedValueOnce(
      new ORPCError("CONFLICT", {
        message: "The wording changed",
        data: { code: "calendarSettingService:consentOutdated" },
      }),
    );
    api.update.mockResolvedValueOnce(settings({ remindersOn: true }));
    api.get.mockResolvedValueOnce(settings({ remindersOn: true }));
    expect(await loadCalendarSettings(request, USER, GROUP)).toMatchObject({
      settings: { detailsConsent: false, remindersOn: true },
    });
    expect(sent().at(-1)).toEqual({ groupId: GROUP, remindersOn: true });
    expect(store.has(PENDING_KEY)).toBe(false);
  });

  it("turning off over a pending agreement leaves no version behind", async () => {
    api.update.mockRejectedValue(offline());
    await saveCalendarSettings(USER, GROUP, AGREE);
    await saveCalendarSettings(USER, GROUP, { detailsConsent: false });
    expect(JSON.parse(store.get(PENDING_KEY)!)).toEqual({ detailsConsent: false });
  });
});

describe("saving and loading", () => {
  it("saves at once online, and caches the server's copy", async () => {
    api.update.mockResolvedValue(settings({ detailsConsent: true, shareLevel: "details" }));
    expect(await saveCalendarSettings(USER, GROUP, AGREE)).toBe("saved");
    expect(sent().at(-1)).toEqual({ groupId: GROUP, ...AGREE });
    expect(knownCalendarSettings(USER, GROUP)?.detailsConsent).toBe(true);
  });

  it("keeps an offline change pending, shows it, and sends it on the next load", async () => {
    api.get.mockResolvedValueOnce(settings());
    await loadCalendarSettings(request, USER, GROUP);
    api.update.mockRejectedValueOnce(offline());
    expect(await saveCalendarSettings(USER, GROUP, AGREE)).toBe("pending");
    expect(knownCalendarSettings(USER, GROUP)?.detailsConsent).toBe(true);

    // Still offline: the device's copy, with the change.
    api.update.mockRejectedValueOnce(offline());
    expect(await loadCalendarSettings(request, USER, GROUP)).toMatchObject({
      online: false,
      settings: { detailsConsent: true },
    });

    // Back online: sent, then read.
    api.update.mockResolvedValueOnce(settings({ detailsConsent: true }));
    api.get.mockResolvedValueOnce(
      settings({ detailsConsent: true, detailsConsentAt: "2026-11-18T18:00:00.000Z" }),
    );
    expect(await loadCalendarSettings(request, USER, GROUP)).toMatchObject({
      online: true,
      settings: { detailsConsent: true, detailsConsentAt: "2026-11-18T18:00:00.000Z" },
    });
    expect(sent().at(-1)).toEqual({ groupId: GROUP, ...AGREE });

    // Nothing left to send.
    api.get.mockResolvedValueOnce(settings({ detailsConsent: true }));
    await loadCalendarSettings(request, USER, GROUP);
    expect(api.update).toHaveBeenCalledTimes(3);
  });

  it("drops a pending change the server refuses, and uses its copy", async () => {
    api.update.mockRejectedValueOnce(offline());
    await saveCalendarSettings(USER, GROUP, AGREE);
    api.update.mockRejectedValueOnce(
      new ORPCError("FORBIDDEN", { message: "Your group's owners keep details private" }),
    );
    api.get.mockResolvedValueOnce(settings({ groupAllowsDetails: false }));
    expect(await loadCalendarSettings(request, USER, GROUP)).toMatchObject({
      online: true,
      settings: { detailsConsent: false, groupAllowsDetails: false },
    });
    api.get.mockResolvedValueOnce(settings());
    await loadCalendarSettings(request, USER, GROUP);
    expect(api.update).toHaveBeenCalledTimes(2);
  });

  it("rejects a refused save and forgets it", async () => {
    api.get.mockResolvedValueOnce(settings());
    await loadCalendarSettings(request, USER, GROUP);
    api.update.mockRejectedValueOnce(new ORPCError("FORBIDDEN", { message: "No" }));
    await expect(saveCalendarSettings(USER, GROUP, AGREE)).rejects.toBeInstanceOf(ORPCError);
    expect(knownCalendarSettings(USER, GROUP)?.detailsConsent).toBe(false);
  });

  it("knows nothing offline without a cached copy", async () => {
    api.get.mockRejectedValueOnce(offline());
    expect(await loadCalendarSettings(request, USER, GROUP)).toEqual({ online: false, settings: null });
  });

  it("forgets every copy and pending change at sign-out", async () => {
    api.get.mockResolvedValueOnce(settings());
    await loadCalendarSettings(request, USER, GROUP);
    api.update.mockRejectedValueOnce(offline());
    await saveCalendarSettings(USER, GROUP, { remindersOn: true });
    store.set("caretook:theme", "dark");
    forgetCalendarSettings();
    expect([...store.keys()]).toEqual(["caretook:theme"]);
    expect(knownCalendarSettings(USER, GROUP)).toBeNull();
  });
});

const refused = () => new ORPCError("FORBIDDEN", { message: "No" });
const signedOut = () => new ORPCError("UNAUTHORIZED");
const outdated = () =>
  new ORPCError("CONFLICT", { data: { code: "calendarSettingService:consentOutdated" } });
const stored = () => JSON.parse(store.get(PENDING_KEY) ?? "null") as unknown;

describe("a lost session", () => {
  it("keeps a saved change pending and shown, and says so as offline does", async () => {
    store.set(CACHE_KEY, JSON.stringify(settings()));
    api.update.mockRejectedValueOnce(signedOut());
    expect(await saveCalendarSettings(USER, GROUP, { remindersOn: true })).toBe("pending");
    expect(stored()).toEqual({ remindersOn: true });
    expect(knownCalendarSettings(USER, GROUP)?.remindersOn).toBe(true);
  });

  it.each(["the send", "the read"])("goes to sign-in from a load, told by %s", async (told) => {
    if (told === "the send") store.set(PENDING_KEY, JSON.stringify(AGREE));
    api.update.mockRejectedValue(signedOut());
    api.get.mockRejectedValue(signedOut());
    const thrown: unknown = await loadCalendarSettings(request, USER, GROUP).catch((e: unknown) => e);
    expect(thrown).toBeInstanceOf(Response);
    expect((thrown as Response).headers.get("location")).toMatch(/^\/sign-in/);
    expect(stored()).toEqual(told === "the send" ? AGREE : null);
  });

  /** Agree under a session that's gone; the device is then wiped, the change kept for its owner. */
  const agreeThenLoseSession = async () => {
    api.update.mockRejectedValueOnce(signedOut());
    await saveCalendarSettings(USER, GROUP, { ...AGREE, remindersOn: true });
    void forgetUserData({ keepPending: { of: USER } });
    api.update.mockReset();
  };

  it("an agreement is sent after the next sign-in, with the wording agreed to", async () => {
    await agreeThenLoseSession();
    api.update.mockResolvedValue(settings());
    api.get.mockResolvedValue(settings({ detailsConsent: true, remindersOn: true }));
    await loadCalendarSettings(request, USER, GROUP);
    expect(sent()).toEqual([{ groupId: GROUP, ...AGREE, remindersOn: true }]);
    expect(stored()).toBeNull();
  });

  it("an agreement isn't sent after the next sign-in once this app's wording has changed", async () => {
    await agreeThenLoseSession();
    // The app the person signs in to shows another wording than the one kept.
    store.set(PENDING_KEY, JSON.stringify({ ...(stored() as object), detailsConsentVersion: "2020-01-01" }));
    api.update.mockResolvedValue(settings({ remindersOn: true }));
    api.get.mockResolvedValue(settings({ remindersOn: true }));
    const { settings: loaded } = await loadCalendarSettings(request, USER, GROUP);
    expect(sent()).toEqual([{ groupId: GROUP, remindersOn: true }]);
    expect(loaded).toMatchObject({ detailsConsent: false, remindersOn: true });
    expect(stored()).toBeNull();
  });

  it("an agreement the server's newer wording refuses after the next sign-in is dropped, the rest sent", async () => {
    await agreeThenLoseSession();
    api.update.mockRejectedValueOnce(outdated()).mockResolvedValue(settings({ remindersOn: true }));
    api.get.mockResolvedValue(settings({ remindersOn: true }));
    await loadCalendarSettings(request, USER, GROUP);
    expect(sent().at(-1)).toEqual({ groupId: GROUP, remindersOn: true });
    expect(stored()).toBeNull();
  });
});

describe("an answer after the device was wiped", () => {
  const CHANGE = { ...AGREE, remindersOn: true };
  const copy = settings({ detailsConsent: true, remindersOn: true });
  type Answer = { resolve: (value: unknown) => void; reject: (e: unknown) => void };
  const held = (call: typeof api.update) => {
    const answer = {} as Answer;
    call.mockReturnValueOnce(
      new Promise((resolve, reject) => {
        answer.resolve = resolve;
        answer.reject = reject;
      }),
    );
    return answer;
  };
  const wipe = () => forgetUserData({ keepPending: { of: USER } });
  const nothingChanged = () => {
    expect(stored()).toEqual(CHANGE);
    expect(store.has(CACHE_KEY)).toBe(false);
  };

  it.each([
    ["taken", (a: Answer) => a.resolve(copy)],
    ["refused", (a: Answer) => a.reject(refused())],
    ["refused for its wording", (a: Answer) => a.reject(outdated())],
    ["refused for the session", (a: Answer) => a.reject(signedOut())],
  ])("a save's (%s) clears nothing kept and caches nothing", async (_outcome, answer) => {
    const update = held(api.update);
    const saving = saveCalendarSettings(USER, GROUP, CHANGE).catch(() => undefined);
    void wipe();
    answer(update);
    await saving;
    nothingChanged();
  });

  it.each([
    ["taken", (a: Answer) => a.resolve(copy)],
    ["refused", (a: Answer) => a.reject(refused())],
    ["refused for its wording", (a: Answer) => a.reject(outdated())],
  ])("a load's send (%s) clears nothing kept, and asks for nothing more", async (_outcome, answer) => {
    store.set(PENDING_KEY, JSON.stringify(CHANGE));
    const update = held(api.update);
    api.update.mockResolvedValue(copy);
    api.get.mockResolvedValue(copy);
    const loading = loadCalendarSettings(request, USER, GROUP);
    void wipe();
    answer(update);
    expect(await loading).toEqual({ online: false, settings: null });
    nothingChanged();
    expect(api.update).toHaveBeenCalledTimes(1);
    expect(api.get).not.toHaveBeenCalled();
  });

  it("a load's send told the session is gone still goes to sign-in", async () => {
    store.set(PENDING_KEY, JSON.stringify(CHANGE));
    const update = held(api.update);
    const loading = loadCalendarSettings(request, USER, GROUP);
    void wipe();
    update.reject(signedOut());
    await expect(loading).rejects.toBeInstanceOf(Response);
    nothingChanged();
  });

  it("a load's read caches nothing", async () => {
    const get = held(api.get);
    const loading = loadCalendarSettings(request, USER, GROUP);
    void wipe();
    get.resolve(copy);
    expect(await loading).toEqual({ online: false, settings: null });
    expect([...store.keys()]).toEqual([]);
  });

  it("a kept change whose late answer was a success is sent again at the next load", async () => {
    const update = held(api.update);
    const saving = saveCalendarSettings(USER, GROUP, CHANGE);
    void wipe();
    update.resolve(copy);
    expect(await saving).toBe("saved");
    api.update.mockResolvedValue(copy);
    api.get.mockResolvedValue(copy);
    expect(await loadCalendarSettings(request, USER, GROUP)).toEqual({ online: true, settings: copy });
    expect(api.update).toHaveBeenCalledTimes(2);
    expect(stored()).toBeNull();
  });
});

describe("the dose switches", () => {
  it("read as off from a copy cached before there were any, and keep an offline change", async () => {
    const { doseDueOn: _due, doseUnmarkedOn: _unmarked, ...before } = settings();
    store.set(CACHE_KEY, JSON.stringify(before));
    expect(knownCalendarSettings(USER, GROUP)).toMatchObject({ doseDueOn: false, doseUnmarkedOn: false });

    api.update.mockRejectedValue(offline());
    expect(await saveCalendarSettings(USER, GROUP, { doseUnmarkedOn: true })).toBe("pending");
    expect(knownCalendarSettings(USER, GROUP)).toMatchObject({ doseDueOn: false, doseUnmarkedOn: true });
    expect(JSON.parse(store.get(PENDING_KEY)!)).toEqual({ doseUnmarkedOn: true });
  });
});
