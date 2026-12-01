import { afterEach, describe, expect, test, vi } from "vitest";
import {
  doseDraftFrom,
  draftState,
  entryDraftFrom,
  eventDraftFor,
  eventDraftFrom,
  medicationDraftFrom,
  providerDraftFrom,
  QUICK_ENTRY_DRAFT,
} from "./quickEntryDraft";

/** Whose copy the page has open. */
const shown = vi.hoisted(() => ({ id: null as string | null }));
vi.mock("../sync", () => ({ syncUserId: () => shown.id }));

const ALV = "33333333-3333-4333-8333-333333333333";

describe("the event draft", () => {
  test("round-trips through history state (structured clone included)", () => {
    const draft = eventDraftFor({
      type: "addEvent",
      title: "Dr. Elena Alvarez",
      occurredAt: "2026-11-25T08:00:00.000Z",
      allDay: true,
      place: "400 Example Ave, Springfield",
      providerIds: [ALV],
      timeZone: "America/Los_Angeles",
    });
    expect(draft).toEqual({
      kind: "event",
      title: "Dr. Elena Alvarez",
      occurredAt: "2026-11-25T08:00:00.000Z",
      allDay: true,
      place: "400 Example Ave, Springfield",
      providerIds: [ALV],
      timeZone: "America/Los_Angeles",
    });
    const state = structuredClone({ sheetOverTimeline: true, [QUICK_ENTRY_DRAFT]: draft });
    expect(eventDraftFrom(state)).toEqual(draft);
  });

  test("no place and no all day read as none", () => {
    const draft = eventDraftFor({
      type: "addEvent",
      title: "PT",
      occurredAt: "2026-11-20T17:00:00.000Z",
      providerIds: [ALV],
      timeZone: "America/Los_Angeles",
    });
    expect(draft).toMatchObject({ allDay: false, place: null });
    expect(eventDraftFrom({ [QUICK_ENTRY_DRAFT]: draft })).toEqual(draft);
  });

  test("anything else is no draft", () => {
    const good = {
      kind: "event",
      title: "PT",
      occurredAt: "2026-11-20T17:00:00.000Z",
      allDay: false,
      place: null,
      providerIds: [],
      timeZone: "America/Los_Angeles",
    };
    expect(eventDraftFrom(null)).toBeNull();
    expect(eventDraftFrom({})).toBeNull();
    expect(eventDraftFrom({ [QUICK_ENTRY_DRAFT]: { ...good, kind: "symptom" } })).toBeNull();
    expect(eventDraftFrom({ [QUICK_ENTRY_DRAFT]: { ...good, occurredAt: "soon" } })).toBeNull();
    expect(eventDraftFrom({ [QUICK_ENTRY_DRAFT]: { ...good, providerIds: [1] } })).toBeNull();
    expect(eventDraftFrom({ [QUICK_ENTRY_DRAFT]: { ...good, title: undefined } })).toBeNull();
    expect(eventDraftFrom({ [QUICK_ENTRY_DRAFT]: good })).toEqual(good);
  });
});

describe("a draft left in history", () => {
  const at = "2026-11-25T08:00:00.000Z";
  const readers: [string, object, (state: unknown) => object | null][] = [
    ["a vital", { kind: "vital", details: { readings: [] }, body: null, occurredAt: at }, entryDraftFrom],
    ["a dose", { status: "given", amount: null, note: null, occurredAt: at }, doseDraftFrom],
    [
      "an event",
      {
        kind: "event",
        title: "PT",
        occurredAt: at,
        allDay: false,
        place: null,
        providerIds: [],
        timeZone: "UTC",
      },
      eventDraftFrom,
    ],
    [
      "a medication",
      { kind: "medication", name: "Fictional", strength: null, form: null, directions: null },
      medicationDraftFrom,
    ],
    [
      "a provider",
      {
        kind: "provider",
        type: "clinician",
        name: "Dr. Fictional",
        specialty: null,
        practiceId: null,
        phone: null,
        address: null,
      },
      providerDraftFrom,
    ],
  ];
  afterEach(() => void (shown.id = null));

  for (const [what, draft, from] of readers) {
    /** The history state quick entry leaves as u1, as a Back or a reload reads it. */
    const left = () => {
      shown.id = "u1";
      return structuredClone({ sheetOverTimeline: true, ...draftState(draft as never) });
    };

    test(`${what}: opens for its owner, after Back, a reload or signing in again`, () => {
      const state = left();
      expect(from(state)).toEqual(draft);
      shown.id = null;
      shown.id = "u1";
      expect(from(state)).toEqual(draft);
    });

    test(`${what}: never for anyone else, nor one that names nobody`, () => {
      const state = left();
      shown.id = "u2";
      expect(from(state)).toBeNull();
      expect(from({ [QUICK_ENTRY_DRAFT]: draft })).toBeNull();
    });
  }
});
