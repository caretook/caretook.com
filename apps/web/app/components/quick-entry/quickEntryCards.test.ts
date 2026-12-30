import type { DueAt, QuickEntryCard } from "./quickEntryCards";
import type {
  AssistantAction,
  DueDose,
  DueMedication,
  NewItemDraft,
  QuickEntryPart,
  QuickEntryReading,
} from "@caretook/data/schema";

import { doseWarningText } from "@caretook/data/schema";
import { wordsOf } from "@caretook/data/i18n";
import { serverText } from "@caretook/data/i18n/server";
import { describe, expect, test } from "vitest";
import {
  doseDraftFrom,
  entryDraftFrom,
  medicationDraftFrom,
  providerDraftFrom,
  QUICK_ENTRY_DRAFT,
  todoDraftFrom,
  draftState,
} from "../../lib/assistant/quickEntryDraft";
import {
  buildCards,
  canSaveCards,
  carryCardState,
  cardActions,
  cardsAnnouncement,
  draftCardOf,
  draftSummary,
  editTarget,
  isDraftReading,
  markDraft,
  newItemLine,
  newItemPreview,
  newItemTarget,
  ONE_NEW_ITEM,
  openAfterSave,
  partsForRole,
  partKey,
  passGivesText,
  passOpenAt,
  passRepeatText,
  pruneCardState,
  savedText,
  staysPut,
  withDoseWarnings,
  withPassNotices,
  withPassPlans,
  withSymptomGates,
} from "./quickEntryCards";

const at = "2026-11-19T16:00:00.000Z";
const GROUP = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1b01";
const MED = "11111111-1111-4111-8111-111111111111";

const note = (text: string): QuickEntryReading => ({
  kind: "note",
  label: "Note",
  actions: [{ type: "addNote", text, occurredAt: at, providerIds: [] }],
  confidence: 0.4,
  warnings: [],
});
const dose = (medicationId: string, confidence = 0.9): QuickEntryReading => ({
  kind: "dose",
  label: "Dose",
  actions: [{ type: "logDose", medicationId, status: "given", amount: "1 tablet", occurredAt: at }],
  confidence,
  warnings: [],
});
const blocked: QuickEntryReading = {
  kind: "vital",
  label: "Vital",
  actions: [{ type: "logVital", readings: [{ type: "heartRate", value: 999 }], occurredAt: at }],
  confidence: 0.95,
  warnings: [
    { message: "Heart rate: enter a whole number from 20 to 300 bpm.", blocking: true },
    { message: "Something to check", blocking: false },
  ],
};
const titleOf = (r: QuickEntryReading) => {
  const a = r.actions[0]!;
  return a.type === "logDose" ? `Medication ${a.medicationId.slice(0, 2)}` : r.label;
};
const none = { chosen: new Map<string, number>(), removed: new Set<string>() };

test("a rewrite that joins two parts moves the card state after it with its parts", () => {
  const partsOf = (...texts: string[]) =>
    texts.map((text): QuickEntryPart => ({ text, readings: [note(text)] }));
  const before = {
    text: "Weight 72, and a half, metformin; dizzy; tired",
    parts: partsOf("Weight 72", "a half, metformin", "dizzy", "tired"),
  };
  const after = {
    text: "Weight 72.5, metformin; dizzy; tired",
    parts: partsOf("Weight 72.5", "metformin", "dizzy", "tired"),
  };
  const kept = carryCardState(
    {
      chosen: new Map([["3:tired", 1]]),
      removed: new Set(["1:a half, metformin", "2:dizzy"]),
      errors: new Map(),
      symptoms: new Map(),
    },
    before,
    after,
    { start: 7, end: 21, said: "72.5" },
  );
  expect([...kept.removed]).toEqual(["1:metformin", "2:dizzy"]);
  expect([...kept.chosen]).toEqual([["3:tired", 1]]);
});

describe("pruneCardState", () => {
  const parts: QuickEntryPart[] = [
    { text: "bp 120/80", readings: [note("bp 120/80")] },
    { text: "dizzy", readings: [note("dizzy")] },
  ];
  const first = partKey(0, parts[0]!);
  const second = partKey(1, parts[1]!);

  test("keeps state for keys still present and drops the rest", () => {
    const kept = pruneCardState(parts, {
      chosen: new Map([
        [first, 1],
        ["0:gone", 2],
      ]),
      removed: new Set([second, "1:gone"]),
      errors: new Map([
        [first, "Refused"],
        ["2:gone", "Stale"],
      ]),
    });
    expect([...kept.chosen]).toEqual([[first, 1]]);
    expect([...kept.removed]).toEqual([second]);
    expect([...kept.errors]).toEqual([[first, "Refused"]]);
  });

  test("the same text at another place is another card", () => {
    const kept = pruneCardState([parts[1]!], {
      chosen: new Map(),
      removed: new Set([second]),
      errors: new Map(),
    });
    expect(kept.removed.size).toBe(0);
  });

  test("no parts forgets everything", () => {
    const kept = pruneCardState([], {
      chosen: new Map([[first, 1]]),
      removed: new Set([first]),
      errors: new Map([[first, "Refused"]]),
    });
    expect([kept.chosen.size, kept.removed.size, kept.errors.size]).toEqual([0, 0, 0]);
  });

  test("returns the same maps when nothing changed, so rendering can't loop; only a map with something to drop is replaced", () => {
    const state = {
      chosen: new Map([[first, 1]]),
      removed: new Set([second]),
      errors: new Map([[first, "Refused"]]),
    };
    const kept = pruneCardState(parts, state);
    expect(kept.chosen).toBe(state.chosen);
    expect(kept.removed).toBe(state.removed);
    expect(kept.errors).toBe(state.errors);

    const stale = {
      chosen: new Map([[first, 1]]),
      removed: new Set(["9:gone"]),
      errors: new Map<string, string>(),
    };
    const pruned = pruneCardState(parts, stale);
    expect(pruned.chosen).toBe(stale.chosen);
    expect(pruned.removed).not.toBe(stale.removed);
    expect(pruned.errors).toBe(stale.errors);
  });
});

describe("withSymptomGates (symptom-catalog)", () => {
  const catalog = [
    { id: "t-knee", name: "Knee pain" },
    { id: "t-nausea", name: "Nausea" },
  ];
  const symptom = (name: string): QuickEntryReading => ({
    kind: "symptom",
    label: "Symptom",
    actions: [{ type: "logSymptom", name, severity: 4, occurredAt: at }],
    confidence: 0.85,
    warnings: [],
  });
  const parts: QuickEntryPart[] = [
    { text: "knee pian 4", readings: [symptom("Knee pian"), note("knee pian 4")] },
    { text: "nausea 4", readings: [symptom("Nausea")] },
    { text: "itchy 4", readings: [symptom("Itchy")] },
    { text: "dizzy", readings: [note("dizzy")] },
  ];
  const key = partKey(0, parts[0]!);
  const gated = (choices = new Map()) => withSymptomGates(buildCards(parts, none, titleOf), catalog, choices);
  const names = (cards: ReturnType<typeof gated>) =>
    cards.map((c) => {
      const a = c.reading.actions[0]!;
      return a.type === "logSymptom" ? a.name : null;
    });

  test("an unanswered name like the catalog's saves as the closest one, and Save goes ahead", () => {
    const cards = gated();
    expect(names(cards)).toEqual(["Knee pain", "Nausea", "Itchy", null]);
    expect(cards.map((c) => c.symptomDefault ?? null)).toEqual([
      { typed: "Knee pian", using: "Knee pain", others: [] },
      null,
      null,
      null,
    ]);
    expect(cards[0]!.blocking).toEqual([]);
    expect(canSaveCards(cards)).toBe(true);
    expect(cardsAnnouncement(cards, titleOf)).not.toContain("can't be saved yet");
  });

  test("the default lists the typed name and the other similar names, closest first", () => {
    const wide = [
      { id: "t-left", name: "Left knee pain" },
      { id: "t-back", name: "Back pain" },
      { id: "t-knee", name: "Knee pain" },
    ];
    const part = { text: "pain knee 4", readings: [symptom("Pain knee")] };
    const cards = withSymptomGates(buildCards([part], none, titleOf), wide, new Map());
    expect(cards[0]!.symptomDefault).toEqual({
      typed: "Pain knee",
      using: "Knee pain",
      others: [{ id: "t-left", name: "Left knee pain" }],
    });
    expect(names(cards)).toEqual(["Knee pain"]);
    expect(canSaveCards(cards)).toBe(true);
  });

  test("an exact match has no default", () => {
    const cards = withSymptomGates(
      buildCards([{ text: "knee pain 4", readings: [symptom("Knee pain")] }], none, titleOf),
      catalog,
      new Map(),
    );
    expect(cards[0]!.symptomDefault).toBeUndefined();
    expect(names(cards)).toEqual(["Knee pain"]);
  });

  test("Use <name> saves the catalog's name; Add new restores the name as typed", () => {
    const used = gated(new Map([[key, { key: "knee pian", use: "Knee pain" }]]));
    expect(used[0]!.symptomDefault).toBeUndefined();
    expect(names(used)).toEqual(["Knee pain", "Nausea", "Itchy", null]);
    expect(canSaveCards(used)).toBe(true);

    const added = gated(new Map([[key, { key: "knee pian", use: null }]]));
    expect(added[0]!.symptomDefault).toBeUndefined();
    expect(names(added)).toEqual(["Knee pian", "Nausea", "Itchy", null]);
    expect(canSaveCards(added)).toBe(true);

    // An answer for another name falls back to the default.
    const other = gated(new Map([[key, { key: "knee pan", use: null }]]));
    expect(other[0]!.symptomDefault?.typed).toBe("Knee pian");
    expect(names(other)[0]).toBe("Knee pain");
  });

  test("pruneCardState drops answers for gone cards", () => {
    const symptoms = new Map([
      [key, { key: "knee pian", use: null }],
      ["9:gone", { key: "x", use: null }],
    ]);
    const kept = pruneCardState(parts, { ...none, errors: new Map(), symptoms });
    expect([...kept.symptoms!.keys()]).toEqual([key]);
  });
});

describe("buildCards", () => {
  const parts: QuickEntryPart[] = [
    { text: "hr 999", readings: [blocked, note("hr 999")] },
    {
      text: "gave met",
      readings: [dose(MED), dose("22222222-2222-4222-8222-222222222222", 0.85), note("gave met")],
    },
  ];

  test("each part shows its best reading, other kinds as 'Make it' buttons, and same-kind readings named by what they say", () => {
    const cards = buildCards(parts, none, titleOf);
    expect(
      cards.map((c) => [
        c.key,
        c.reading.kind,
        c.kindChoices.map((a) => a.label),
        c.alternatives.map((a) => a.label),
      ]),
    ).toEqual([
      ["0:hr 999", "vital", ["Make it a note"], []],
      ["1:gave met", "dose", ["Make it a note"], ["Medication 22 instead"]],
    ]);
    expect(cards[0]!.blocking).toEqual(["Heart rate: enter a whole number from 20 to 300 bpm."]);
    expect(cards[0]!.notices).toEqual(["Something to check"]);
    expect(canSaveCards(cards)).toBe(false);
  });

  test("a part read as symptom, event and note offers the two other kinds", () => {
    const symptom: QuickEntryReading = {
      kind: "symptom",
      label: "Symptom",
      actions: [{ type: "logSymptom", name: "Fall", occurredAt: at }],
      confidence: 0.9,
      warnings: [],
    };
    const event: QuickEntryReading = {
      kind: "event",
      label: "Event",
      actions: [{ type: "addEvent", title: "Fell", occurredAt: at, allDay: false }] as never,
      confidence: 0.6,
      warnings: [],
    };
    const part: QuickEntryPart = { text: "fell", readings: [symptom, event, note("fell")] };
    const [first] = buildCards([part], none, titleOf);
    expect(first!.kindChoices.map((c) => [c.index, c.label])).toEqual([
      [1, "Make it an event"],
      [2, "Make it a note"],
    ]);
    expect(first!.alternatives).toEqual([]);
    const [second] = buildCards([part], { ...none, chosen: new Map([[partKey(0, part), 2]]) }, titleOf);
    expect(second!.kindChoices.map((c) => c.label)).toEqual(["Make it a symptom", "Make it an event"]);
  });

  test("a line that may be a dose with its amount in doubt offers a dose once, and its amounts only then", () => {
    const dose = (amount: string | null, more: Partial<QuickEntryReading>): QuickEntryReading => ({
      kind: "dose",
      label: "Dose",
      actions: [
        { type: "logDose", medicationId: "m1", status: "given", amount, note: null, occurredAt: at },
      ] as never,
      confidence: 0.5,
      warnings: [],
      ...more,
    });
    const part: QuickEntryPart = {
      text: "ask about 1 or 2 met",
      readings: [
        note("ask about 1 or 2 met"),
        dose(null, { asksAmount: true }),
        dose("1 tablet", { amountChoice: "1 tablet" }),
        dose("2 tablets", { amountChoice: "2 tablets" }),
      ],
    };
    const [asNote] = buildCards([part], none, titleOf);
    expect(asNote!.kindChoices.map((c) => [c.index, c.label])).toEqual([[1, "Make it a dose"]]);
    expect(asNote!.alternatives).toEqual([]);
    const [asDose] = buildCards([part], { ...none, chosen: new Map([[partKey(0, part), 1]]) }, titleOf);
    expect(asDose!.alternatives.map((c) => c.label)).toEqual(["1 tablet", "2 tablets"]);
  });

  test("a chosen reading, removed parts, and a choice past the readings", () => {
    const cards = buildCards(
      parts,
      { chosen: new Map([[partKey(1, parts[1]!), 2]]), removed: new Set([partKey(0, parts[0]!)]) },
      titleOf,
    );
    expect(cards.map((c) => c.reading.kind)).toEqual(["note"]);
    expect(cards[0]!.kindChoices.map((a) => [a.index, a.label])).toEqual([[0, "Make it a dose"]]);
    expect(cards[0]!.alternatives).toEqual([]);
    expect(canSaveCards(cards)).toBe(true);
    expect(cardActions(cards)).toEqual([{ action: note("gave met").actions[0], key: "1:gave met" }]);
    // A choice past the readings falls back to the best; no cards, nothing to save.
    const past = buildCards(parts, { ...none, chosen: new Map([["0:hr 999", 9]]) }, titleOf);
    expect(past[0]!.index).toBe(0);
    expect(canSaveCards([])).toBe(false);
  });
});

test("savedText and cardsAnnouncement", () => {
  expect(savedText(1)).toBe("Saved 1 entry");
  expect(savedText(3)).toBe("Saved 3 entries");
  expect(savedText(1, 1)).toBe("Saved 1 todo");
  expect(savedText(3, 1)).toBe("Saved 2 entries and 1 todo");
  expect(savedText(3, 2)).toBe("Saved 1 entry and 2 todos");
  const cards = buildCards([{ text: "hr 999", readings: [blocked] }], none, titleOf);
  expect(cardsAnnouncement(cards, titleOf)).toBe(
    "1 card: Vital, Vital, Something to check, can't be saved yet",
  );
  expect(cardsAnnouncement([], titleOf)).toBe("");
});

describe("editTarget", () => {
  test("a vital opens the vitals sheet on its first type, with the draft in history state", () => {
    const target = editTarget(
      { type: "logVital", readings: [{ type: "heartRate", value: 72 }], note: "after lunch", occurredAt: at },
      GROUP,
      "?kind=vital",
    );
    expect(target).toEqual({
      to: `/app/groups/${GROUP}/timeline/new/vital?kind=vital&type=heartRate`,
      state: {
        sheetOverTimeline: true,
        ...draftState({
          kind: "vital",
          details: { readings: [{ type: "heartRate", value: 72 }] },
          body: "after lunch",
          occurredAt: at,
        }),
      },
    });
    expect(entryDraftFrom(target !== "saveAndOpen" && target.state)).toMatchObject({ kind: "vital" });
  });

  test("a symptom and a dose", () => {
    const symptom = editTarget({ type: "logSymptom", name: "Pain", severity: 4, occurredAt: at }, GROUP);
    expect(symptom !== "saveAndOpen" && symptom.to).toBe(`/app/groups/${GROUP}/timeline/new/symptom`);
    const d = editTarget(
      { type: "logDose", medicationId: MED, status: "refused", amount: null, note: "spat", occurredAt: at },
      GROUP,
    );
    expect(d !== "saveAndOpen" && d.to).toBe(`/app/groups/${GROUP}/timeline/new/dose?medication=${MED}`);
    expect(doseDraftFrom(d !== "saveAndOpen" && d.state)).toEqual({
      status: "refused",
      amount: null,
      note: "spat",
      occurredAt: at,
    });
  });

  test("a pass's Given all opens the Dose sheet on that pass", () => {
    const PASS = "77777777-7777-4777-8777-777777777777";
    const target = editTarget({ type: "givePass", passId: PASS, occurredAt: at }, GROUP);
    expect(target).toEqual({
      to: `/app/groups/${GROUP}/timeline/new/dose?pass=${PASS}`,
      state: { sheetOverTimeline: true },
    });
  });

  test("a todo opens the add-todo sheet filled in, coming back on close", () => {
    const SAM = "88888888-8888-4888-8888-888888888888";
    const target = editTarget(
      { type: "addTodo", title: "Call pharmacy", assigneeId: SAM, dueOn: "2026-11-20", dueTime: null },
      GROUP,
      "?kind=vital",
    );
    expect(target).toMatchObject({ to: `/app/groups/${GROUP}/todos/new`, state: { todoSheet: true } });
    expect(todoDraftFrom(target !== "saveAndOpen" && target.state)).toEqual({
      kind: "todo",
      title: "Call pharmacy",
      assigneeId: SAM,
      dueOn: "2026-11-20",
      dueTime: null,
      providerId: null,
      medicationId: null,
      eventId: null,
      repeatRule: null,
    });
  });

  test("a todo's Edit puts nothing of it in the URL, its repeat and links included", () => {
    const todo = {
      type: "addTodo",
      title: "Bins out",
      dueOn: "2026-11-23",
      dueTime: "17:00",
      providerId: "99999999-9999-4999-8999-999999999991",
      medicationId: "99999999-9999-4999-8999-999999999992",
      eventId: "99999999-9999-4999-8999-999999999993",
      repeatRule: "FREQ=WEEKLY;INTERVAL=1;BYDAY=MO",
    } as const;
    const target = editTarget(todo, GROUP, "?kind=vital");
    if (typeof target === "string") throw new Error("expected a link");
    const { type: _, ...fields } = todo;
    expect(target.to).toBe(`/app/groups/${GROUP}/todos/new`);
    expect(todoDraftFrom(target.state)).toEqual({ kind: "todo", assigneeId: null, ...fields });
  });

  test("notes, events and lab results are saved and opened on their page", () => {
    const labs: AssistantAction = {
      type: "addLabResults",
      results: [{ name: "Sodium", value: 131 }],
      occurredAt: at,
      providerIds: [],
    };
    expect(editTarget(labs, GROUP)).toBe("saveAndOpen");
    expect(editTarget({ type: "addNote", text: "Hi", occurredAt: at, providerIds: [] }, GROUP)).toBe(
      "saveAndOpen",
    );
  });
});

test("drafts are read only from quick entry's history state", () => {
  expect(entryDraftFrom(null)).toBeNull();
  expect(entryDraftFrom({ sheetOverTimeline: true })).toBeNull();
  expect(entryDraftFrom({ [QUICK_ENTRY_DRAFT]: { kind: "dose" } })).toBeNull();
  expect(doseDraftFrom({ [QUICK_ENTRY_DRAFT]: { kind: "vital" } })).toBeNull();
});

describe("openAfterSave", () => {
  test("a lone note, event or lab results opens its page; anything else stays", () => {
    expect(openAfterSave([{ type: "addLabResults", ids: ["l1"] }])).toBe("l1");
    expect(openAfterSave([{ type: "addNote", ids: ["n1"] }])).toBe("n1");
    expect(openAfterSave([{ type: "addEvent", ids: ["e1"] }])).toBe("e1");
    expect(
      openAfterSave([
        { type: "logVital", ids: ["v1"] },
        { type: "addNote", ids: ["n1"] },
      ]),
    ).toBeNull();
    expect(
      openAfterSave([
        { type: "addNote", ids: ["n1"] },
        { type: "addNote", ids: ["n2"] },
      ]),
    ).toBeNull();
    expect(openAfterSave([{ type: "logDose", ids: ["d1"] }])).toBeNull();
    expect(openAfterSave([{ type: "addTodo", ids: ["t1"] }])).toBeNull();
    expect(openAfterSave([])).toBeNull();
  });
});

describe("staysPut", () => {
  const reading = (kind: "event" | "todo", action: AssistantAction): QuickEntryReading => ({
    kind,
    label: kind,
    actions: [action],
    confidence: 0.8,
    warnings: [],
  });
  const event = reading("event", {
    type: "addEvent",
    title: "Haircut",
    occurredAt: at,
    providerIds: [],
    timeZone: "America/Los_Angeles",
  });
  const todo = reading("todo", { type: "addTodo", title: "Call the pharmacy" });
  const cardsOf = (...readings: QuickEntryReading[]) =>
    markDraft(
      buildCards(
        readings.map((r, i) => ({ text: `part ${i}`, readings: [r] })),
        none,
        titleOf,
      ),
    );

  test("only a lone note, and only once the device says it's your first", () => {
    const lone = cardsOf(note("Went for a walk"));
    expect(staysPut(lone, false)).toBe(true);
    expect(staysPut(lone, true)).toBe(false);
    expect(staysPut(lone, null)).toBe(false);
    expect(staysPut(cardsOf(event), false)).toBe(false);
    expect(staysPut(cardsOf(note("Went for a walk"), todo), false)).toBe(false);
    expect(staysPut(cardsOf(note("Went for a walk"), note("Ate lunch")), false)).toBe(false);
  });
});

describe("the event draft (quick-entry slice 3)", () => {
  const ALV = "33333333-3333-4333-8333-333333333333";
  const LEE = "44444444-4444-4444-8444-444444444444";
  const event = (title: string, providerIds: string[], text?: string | null): QuickEntryReading => ({
    kind: "event",
    label: "Event",
    actions: [
      {
        type: "addEvent",
        title,
        ...(text !== undefined && { text }),
        occurredAt: at,
        allDay: true,
        providerIds,
        timeZone: "America/Los_Angeles",
      },
    ],
    confidence: 0.8,
    warnings: [],
  });
  const vital: QuickEntryReading = {
    kind: "vital",
    label: "Vital",
    actions: [
      {
        type: "logVital",
        readings: [{ type: "bloodPressure", systolic: 130, diastolic: 85 }],
        occurredAt: at,
      },
    ],
    confidence: 0.95,
    warnings: [],
  };
  const cardsOf = (parts: QuickEntryPart[], chosen = new Map<string, number>()) =>
    markDraft(buildCards(parts, { chosen, removed: new Set() }, titleOf));

  test("the first event with a provider opens as the draft; the rest are written", () => {
    const parts: QuickEntryPart[] = [
      { text: "bp 130/85", readings: [vital, note("bp 130/85")] },
      { text: "Dr. Lee friday 2pm", readings: [event("Dr. Lee", [LEE]), note("Dr. Lee friday 2pm")] },
    ];
    const cards = cardsOf(parts);
    expect(cards.map((c) => c.opensDraft)).toEqual([false, true]);
    const { draft, rest } = draftCardOf(cards);
    expect(draft?.text).toBe("Dr. Lee friday 2pm");
    expect(rest.map((c) => c.text)).toEqual(["bp 130/85"]);

    // A second provider event in the line is written directly.
    const twice: QuickEntryPart[] = [
      { text: "Alvarez on the 25th", readings: [event("Dr. Elena Alvarez", [ALV])] },
      { text: "Dr. Lee friday", readings: [event("Dr. Lee", [LEE])] },
    ];
    const second = draftCardOf(cardsOf(twice));
    expect(second.draft?.text).toBe("Alvarez on the 25th");
    expect(second.rest.map((c) => c.text)).toEqual(["Dr. Lee friday"]);
  });

  test("none: an event without a provider, a note, or the provider event switched to a note", () => {
    const parts: QuickEntryPart[] = [
      { text: "party saturday", readings: [event("Party", [])] },
      { text: "Dr. Lee friday", readings: [event("Dr. Lee", [LEE]), note("Dr. Lee friday")] },
    ];
    const switched = cardsOf(parts, new Map([[partKey(1, parts[1]!), 1]]));
    expect(switched.some((c) => c.opensDraft)).toBe(false);
    expect(draftCardOf(switched)).toEqual({ draft: null, rest: switched });
    expect(draftCardOf(cardsOf([parts[0]!])).draft).toBeNull();
    expect(draftCardOf([]).draft).toBeNull();
  });

  test("a provider event with a text isn't a draft: it's written, and opens as a lone event", () => {
    const written = event("Dr. Lee", [LEE], "Saw @Dr. Lee, who changed the dose.");
    const parts: QuickEntryPart[] = [{ text: "e: Dr. Lee. Saw Dr. Lee", readings: [written] }];
    expect(isDraftReading(written)).toBe(false);
    const cards = cardsOf(parts);
    expect(cards[0]!.opensDraft).toBe(false);
    expect(draftCardOf(cards)).toEqual({ draft: null, rest: cards });
    expect(openAfterSave([{ type: cards[0]!.reading.actions[0]!.type, ids: ["e1"] }])).toBe("e1");

    // The draft is the first provider event without one.
    const both = cardsOf([...parts, { text: "Alvarez friday", readings: [event("Dr. Alvarez", [ALV])] }]);
    expect(both.map((c) => c.opensDraft)).toEqual([false, true]);

    // An empty or null text is none: the provider event still opens as the draft.
    for (const text of [undefined, null, ""]) {
      const reading = event("Dr. Lee", [LEE], text);
      expect(isDraftReading(reading)).toBe(true);
      const cards = cardsOf([{ text: "Dr. Lee friday", readings: [reading] }]);
      expect(draftCardOf(cards).draft).toBe(cards[0]);
    }
  });

  test("buildCards alone marks nothing; the draft card's line", () => {
    const parts: QuickEntryPart[] = [{ text: "Dr. Lee", readings: [event("Dr. Lee", [LEE])] }];
    expect(buildCards(parts, none, titleOf)[0]!.opensDraft).toBe(false);
    expect(isDraftReading(parts[0]!.readings[0]!)).toBe(true);
    expect(draftSummary(["Dr. Elena Alvarez"], "Wed, Nov 25")).toBe(
      "Opens to finish · Dr. Elena Alvarez · Wed, Nov 25",
    );
    expect(draftSummary([], "Fri")).toBe("Opens to finish · Fri");
  });
});

describe("new medications and providers (B-762)", () => {
  const MED_DRAFT: NewItemDraft = {
    kind: "medication",
    name: "Lisinopril",
    strength: "10 mg",
    form: "tablet",
    directions: "once daily",
  };
  const PROVIDER_DRAFT: NewItemDraft = {
    kind: "provider",
    type: "clinician",
    name: "Dr Kim",
    specialty: "Cardiology",
    practiceId: null,
    phone: "555-0100",
    address: null,
  };
  const item = (draft: NewItemDraft): QuickEntryReading => ({
    kind: draft.kind,
    label: draft.kind === "medication" ? "New medication" : "New contact",
    actions: [],
    confidence: 0.97,
    warnings: [],
    newItem: draft,
  });
  const LEE = "44444444-4444-4444-8444-444444444444";
  const providerEvent: QuickEntryReading = {
    kind: "event",
    label: "Event",
    actions: [
      {
        type: "addEvent",
        title: "Dr. Lee",
        occurredAt: at,
        allDay: true,
        providerIds: [LEE],
        timeZone: "UTC",
      },
    ],
    confidence: 0.8,
    warnings: [],
  };
  const cardsOf = (parts: QuickEntryPart[]) => markDraft(buildCards(parts, none, titleOf));

  test("Save opens the Add sheet with the draft in history state, closing back to where it came from", () => {
    const med = newItemTarget(MED_DRAFT, GROUP);
    expect(med.to).toBe(`/app/groups/${GROUP}/medications/list/new`);
    expect(medicationDraftFrom(med.state)).toEqual(MED_DRAFT);
    expect(med.state).toMatchObject({ medicationSheet: true });
    const provider = newItemTarget(PROVIDER_DRAFT, GROUP);
    expect(provider.to).toBe(`/app/groups/${GROUP}/contacts/new`);
    expect(providerDraftFrom(provider.state)).toEqual(PROVIDER_DRAFT);
    expect(provider.state).toMatchObject({ sheetOverProviders: true });
    expect(newItemTarget({ ...PROVIDER_DRAFT, type: "pharmacy" }, GROUP).to).toBe(
      `/app/groups/${GROUP}/contacts/new?type=pharmacy`,
    );
    // Each sheet reads only its own draft; malformed fields are dropped.
    expect(providerDraftFrom(med.state)).toBeNull();
    expect(
      medicationDraftFrom({ [QUICK_ENTRY_DRAFT]: { kind: "medication", name: 3, form: "goo" } }),
    ).toEqual({
      kind: "medication",
      name: "",
      strength: null,
      form: null,
      directions: null,
    });
  });

  test("the first new item opens to finish, ahead of a provider event (written directly); a second is blocked", () => {
    const parts: QuickEntryPart[] = [
      { text: "Dr. Lee friday", readings: [providerEvent] },
      { text: "new med lisinopril", readings: [item(MED_DRAFT), note("new med lisinopril")] },
      { text: "add contact Dr Kim", readings: [item(PROVIDER_DRAFT)] },
    ];
    const cards = cardsOf(parts);
    expect(cards.map((c) => c.opensDraft)).toEqual([false, true, false]);
    expect(cards[2]!.blocking).toEqual([ONE_NEW_ITEM]);
    expect(canSaveCards(cards)).toBe(false);
    const { draft, rest } = draftCardOf(cards.slice(0, 2));
    expect(draft?.text).toBe("new med lisinopril");
    expect(rest.map((c) => c.text)).toEqual(["Dr. Lee friday"]);
    expect(cardActions([draft!])).toEqual([]);
    // Switched to its note, it's an ordinary card.
    const switched = markDraft(
      buildCards(
        parts.slice(1, 2),
        { chosen: new Map([[partKey(0, parts[1]!), 1]]), removed: new Set() },
        titleOf,
      ),
    );
    expect(switched[0]!.opensDraft).toBe(false);
  });

  test("a viewer's parts lose their new items", () => {
    const parts: QuickEntryPart[] = [{ text: "new med lisinopril", readings: [item(MED_DRAFT), note("x")] }];
    expect(partsForRole(parts, true)[0]!.readings.map((r) => r.kind)).toEqual(["medication", "note"]);
    expect(partsForRole(parts, false)[0]!.readings.map((r) => r.kind)).toEqual(["note"]);
  });

  test("the card's wording", () => {
    expect(newItemPreview(MED_DRAFT)).toEqual({
      title: "Lisinopril",
      detail: "10 mg · Tablet · once daily",
      when: "",
    });
    expect(newItemPreview({ ...MED_DRAFT, name: "", strength: null, form: null, directions: null })).toEqual({
      title: "New medication",
      detail: null,
      when: "",
    });
    expect(newItemPreview({ ...PROVIDER_DRAFT, practiceId: "p1" }, () => "Riverside Dialysis").detail).toBe(
      "Cardiology · Riverside Dialysis · 555-0100",
    );
    const spanish = wordsOf(serverText("es", { throwOnMissing: true }), "es");
    expect(newItemPreview(MED_DRAFT, undefined, spanish).detail).toBe("10 mg · Tableta · once daily");
    expect(newItemPreview({ ...MED_DRAFT, name: "" }, undefined, spanish).title).toBe("Medicamento nuevo");
    expect(newItemPreview({ ...PROVIDER_DRAFT, name: "" }, undefined, spanish).title).toBe("Contacto nuevo");
    expect(newItemLine(MED_DRAFT)).toBe("Opens Add a medication to finish");
    expect(newItemLine(PROVIDER_DRAFT)).toBe("Opens Add a contact to finish");
  });
});

describe("withPassNotices", () => {
  const PASS = "22222222-2222-4222-8222-222222222222";
  const now = new Date("2026-11-19T18:00:00.000Z");
  const pass = { id: PASS, name: "Comfort", time: "16:00", timing: null, deletedAt: null as string | null };
  const due =
    (over: Partial<typeof pass> = {}): DueAt =>
    (when) => ({
      medications: [
        {
          id: MED,
          name: "Morphine",
          strength: null,
          dose: null,
          schedule: { type: "scheduled", slots: [{ passId: PASS }] },
          status: "current",
          deletedAt: null,
        },
      ],
      passes: [{ ...pass, ...over }],
      doses: [],
      lastAnswers: [],
      changes: [],
      now: when,
      timeZone: "UTC",
    });
  const card = (action: AssistantAction, over: Partial<QuickEntryCard> = {}): QuickEntryCard => ({
    key: `${action.type}`,
    text: "",
    reading: { kind: "dose", label: "Dose", actions: [action], confidence: 1, warnings: [] },
    index: 0,
    alternatives: [],
    kindChoices: [],
    blocking: [],
    notices: [],
    opensDraft: false,
    ...over,
  });
  const give = (occurredAt = at) => card({ type: "givePass", passId: PASS, occurredAt });
  const log = (occurredAt = at, status: "given" | "skipped" | "refused" = "given") =>
    card({ type: "logDose", medicationId: MED, status, occurredAt });
  const noticesOf = (cards: QuickEntryCard[], dueAt: DueAt | null = due()) =>
    withPassNotices(cards, dueAt, now).map((c) => c.notices);
  const said = [passGivesText("Comfort")];

  test("is on the dose after its med time, blocking nothing, beside the card's own notices", () => {
    expect(noticesOf([give(), log()])).toEqual([[], said]);
    expect(noticesOf([give(), { ...log(), notices: ["Look"] }])).toEqual([[], ["Look", ...said]]);
    expect(canSaveCards(withPassNotices([give(), log()], due(), now))).toBe(true);
  });

  test("reads no rows and keeps the same cards without a med time before a given dose", () => {
    const unread: DueAt = () => {
      throw new Error("read");
    };
    for (const cards of [[], [give()], [log()], [log(), give()], [give(), log(at, "skipped")]])
      expect(withPassNotices(cards, unread, now)).toBe(cards);
    expect(noticesOf([give(), log()], null)).toEqual([[], []]);
  });

  test("a med time gone, deleted or given already plans nothing", () => {
    const other = "33333333-3333-4333-8333-333333333333";
    const gone = card({ type: "givePass", passId: other, occurredAt: at });
    expect(noticesOf([gone, log()])).toEqual([[], []]);
    expect(noticesOf([give(), log()], due({ deletedAt: at }))).toEqual([[], []]);
    expect(noticesOf([log(), give(), log()])).toEqual([[], [], []]);
  });

  test("a blocked card plans nothing", () => {
    expect(noticesOf([{ ...give(), blocking: ["No"] }, log()])).toEqual([[], []]);
    expect(noticesOf([give(), { ...log(), blocking: ["No"] }])).toEqual([[], []]);
  });

  test("a med time before today, or a dose before yesterday, has none", () => {
    expect(noticesOf([give("2026-11-18T16:00:00.000Z"), log("2026-11-18T16:00:00.000Z")])).toEqual([[], []]);
    expect(noticesOf([give(), log("2026-11-17T16:00:00.000Z")])).toEqual([[], []]);
    expect(noticesOf([give(), log("2026-11-18T16:00:00.000Z")])).toEqual([[], []]);
  });

  test("an unnamed med time still reads as one", () => {
    expect(passGivesText(" ")).toMatch(/^A med time /);
  });

  test("a med time card counts at its moment: now's count near now, none before yesterday", () => {
    const counted = { id: PASS, open: 7 };
    const minute = (n: number) => new Date(now.getTime() + n * 60_000);
    expect(passOpenAt(counted, minute(-1), due(), now)).toBe(7);
    expect(passOpenAt(counted, new Date(at), null, now)).toBe(7);
    expect(passOpenAt(counted, new Date(at), due(), now)).toBe(1);
    expect(passOpenAt(counted, new Date("2026-11-17T16:00:00.000Z"), due(), now)).toBeUndefined();
  });

  test("a med time after a dose of its own counts without it, as Save writes, near now too", () => {
    const counted = { id: PASS, open: 7 };
    const dose = { occurredAt: at, details: { medicationId: MED, status: "given" as const } };
    expect(passOpenAt(counted, new Date(at), due(), now, [dose])).toBe(0);
    expect(passOpenAt(counted, now, due(), now, [dose])).toBe(0);
    expect(passOpenAt(counted, now, null, now, [dose])).toBe(7);
  });

  test("withPassPlans gives each med time the doses the line plans before it", () => {
    const plansOf = (cards: QuickEntryCard[]) => withPassPlans(cards, due()).map((c) => c.planned);
    const dose = { occurredAt: at, details: { medicationId: MED, status: "given" } };
    expect(plansOf([log(), give()])).toEqual([undefined, [dose]]);
    // An earlier med time's doses are planned too.
    expect(plansOf([give(), give()])).toEqual([
      undefined,
      [{ occurredAt: at, details: expect.objectContaining({ medicationId: MED }) as unknown }],
    ]);
    // The draft card isn't in the batch.
    expect(plansOf([{ ...log(), opensDraft: true }, give()])).toEqual([undefined, undefined]);
    for (const cards of [[], [give()], [give(), log()]]) expect(withPassPlans(cards, due())).toBe(cards);
    const cards = [log(), give()];
    expect(withPassPlans(cards, null)).toBe(cards);
  });

  test("a med time an earlier card already gives counts nothing, and Save leaves it out", () => {
    const repeated = withPassPlans([give(), { ...give(), key: "again" }], due());
    expect(repeated.map((c) => [c.givenEarlier, c.notices])).toEqual([
      [undefined, []],
      [true, [passRepeatText("Comfort")]],
    ]);
    expect(passOpenAt({ id: PASS }, new Date(at), due(), now, repeated[1]!.planned)).toBe(0);
    expect(canSaveCards(repeated)).toBe(true);
    expect(cardActions(repeated)).toEqual([{ action: give().reading.actions[0], key: "givePass" }]);
    // Its round's doses logged first leave it nothing too, but no earlier card gives it: Save refuses as before.
    expect(withPassPlans([log(), give()], due())[1]?.givenEarlier).toBeUndefined();
    // Another day's round has doses of its own to give.
    const other = withPassPlans([give(), give("2026-11-18T16:00:00.000Z")], due());
    expect(other[1]?.givenEarlier).toBeUndefined();
  });

  test("an as-needed med time named twice at one time is given once, Save leaving the second out (B-1457)", () => {
    const prn = due({ timing: { type: "asNeeded" } } as unknown as Partial<typeof pass>);
    expect(passOpenAt({ id: PASS }, new Date(at), prn, now)).toBe(1);
    const repeated = withPassPlans([give(), { ...give(), key: "again" }], prn);
    expect(repeated.map((c) => c.givenEarlier)).toEqual([undefined, true]);
    expect(passOpenAt({ id: PASS }, new Date(at), prn, now, repeated[1]!.planned)).toBe(0);
    expect(cardActions(repeated)).toHaveLength(1);
    // A minute later is another round.
    const later = withPassPlans([give(), give("2026-11-19T16:01:00.000Z")], prn);
    expect(later[1]?.givenEarlier).toBeUndefined();
  });

  test("a repeated med time at a time no round answers isn't left out: Save refuses as before", () => {
    const timing = { type: "interval", everyMinutes: 360, from: "due", startsAt: "2026-11-19T08:00:00.000Z" };
    const sixHourly = due({ timing } as unknown as Partial<typeof pass>);
    const cards = [give("2026-11-19T08:05:00.000Z"), { ...give("2026-11-19T11:00:00.000Z"), key: "again" }];
    const planned = withPassPlans(cards, sixHourly);
    expect(planned.map((c) => [c.givenEarlier, c.notices])).toEqual([
      [undefined, []],
      [undefined, []],
    ]);
    expect(cardActions(planned)).toHaveLength(2);
  });

  test("a med time at a typed time tells Save so, for its refusal's words", () => {
    const typed = give();
    const cards = [{ ...typed, reading: { ...typed.reading, typedTime: true as const } }, log()];
    expect(cardActions(cards).map((a) => a.typedTime)).toEqual([true, undefined]);
  });
});

describe("withDoseWarnings", () => {
  const CLOCK = "44444444-4444-4444-8444-444444444444";
  const PRN = "55555555-5555-4555-8555-555555555555";
  const now = new Date("2026-11-19T18:00:00.000Z");
  const medication = (id: string, name: string, schedule: DueMedication["schedule"]): DueMedication => ({
    id,
    name,
    strength: null,
    dose: "1 tablet",
    schedule,
    status: "current",
    deletedAt: null,
    createdAt: "2026-01-01T00:00:00.000Z",
  });
  const saved = (id: string, medicationId: string, occurredAt: string): DueDose => ({
    id,
    occurredAt,
    details: { medicationId, status: "given", scheduledFor: null },
  });
  const due: DueAt = (when) => ({
    medications: [
      medication(CLOCK, "Lisinopril", { type: "scheduled", slots: [{ time: "08:00" }, { time: "20:00" }] }),
      medication(PRN, "Tylenol", { type: "asNeeded", maxPerDay: 1 }),
    ],
    passes: [],
    doses: [saved("d1", CLOCK, "2026-11-19T08:05:00.000Z"), saved("d2", PRN, "2026-11-19T12:00:00.000Z")],
    lastAnswers: [],
    changes: [],
    now: when,
    timeZone: "UTC",
  });
  const card = (
    medicationId: string,
    occurredAt: string,
    status: "given" | "skipped" | "refused" = "given",
  ): QuickEntryCard => ({
    key: `${medicationId}:${occurredAt}`,
    text: "",
    reading: {
      kind: "dose",
      label: "Dose",
      actions: [{ type: "logDose", medicationId, status, occurredAt }],
      confidence: 1,
      warnings: [],
    },
    index: 0,
    alternatives: [],
    kindChoices: [],
    blocking: [],
    notices: [],
    opensDraft: false,
  });
  const noticesOf = (cards: QuickEntryCard[], dueAt: DueAt | null = due) =>
    withDoseWarnings(cards, dueAt, now).map((c) => c.notices);
  const given = doseWarningText(
    { type: "alreadyGiven", time: "08:00", givenAt: "2026-11-19T08:05:00.000Z" },
    "UTC",
  );
  const most = doseWarningText({ type: "overMax", count: 1, max: 1 }, "UTC");

  test("with en-US words a dose already given warns with an AM or PM time", () => {
    const us = wordsOf(serverText("en"), "en", "en-US");
    const [notices] = withDoseWarnings([card(CLOCK, "2026-11-19T08:30:00.000Z")], due, now, us).map(
      (c) => c.notices,
    );
    expect(notices?.map((n) => n.replaceAll("\u202f", " "))).toEqual([
      doseWarningText(
        { type: "alreadyGiven", time: "08:00", givenAt: "2026-11-19T08:05:00.000Z" },
        "UTC",
        us,
      ).replaceAll("\u202f", " "),
    ]);
    expect(notices?.[0]).toMatch(/8:05\sAM/);
  });

  test("a dose given earlier today says so, as the Dose sheet does, and still saves", () => {
    expect(noticesOf([card(CLOCK, "2026-11-19T08:30:00.000Z")])).toEqual([[given]]);
    expect(noticesOf([card(PRN, "2026-11-19T17:00:00.000Z")])).toEqual([[most]]);
    const cards = withDoseWarnings(
      [{ ...card(CLOCK, "2026-11-19T08:30:00.000Z"), notices: ["Look"] }],
      due,
      now,
    );
    expect(cards[0]?.notices).toEqual(["Look", given]);
    expect(canSaveCards(cards)).toBe(true);
  });

  test("none for a clock dose past the slot's reach, a skipped one, or one before yesterday", () => {
    expect(noticesOf([card(CLOCK, "2026-11-19T11:00:00.000Z")])).toEqual([[]]);
    expect(noticesOf([card(CLOCK, "2026-11-19T08:30:00.000Z", "skipped")])).toEqual([[]]);
    expect(noticesOf([card(CLOCK, "2026-11-17T08:30:00.000Z")])).toEqual([[]]);
  });

  test("an as-needed dose from before yesterday warns when the 24 hours around it are full", () => {
    const old: DueAt = (when) => ({
      ...due(when),
      doses: [],
      lastAnswers: [saved("d4", PRN, "2026-11-17T08:00:00.000Z")],
    });
    const around = doseWarningText({ type: "overMax", count: 1, max: 1, around: true }, "UTC");
    expect(noticesOf([card(PRN, "2026-11-16T23:00:00.000Z")], old)).toEqual([[around]]);
    expect(noticesOf([card(PRN, "2026-11-16T07:00:00.000Z")], old)).toEqual([[]]);
  });

  test("a dose between a given slot and an open one warns by the slot it's written against", () => {
    const TWICE = "66666666-6666-4666-8666-666666666666";
    const twice: DueAt = (when) => ({
      ...due(when),
      medications: [
        medication(TWICE, "Metformin", { type: "scheduled", slots: [{ time: "08:00" }, { time: "10:00" }] }),
      ],
      doses: [saved("d3", TWICE, "2026-11-19T08:00:00.000Z")],
    });
    const eight = doseWarningText(
      { type: "alreadyGiven", time: "08:00", givenAt: "2026-11-19T08:00:00.000Z" },
      "UTC",
    );
    // 08:30 is written against 08:00 (given); 09:50 against 10:00 (open).
    expect(noticesOf([card(TWICE, "2026-11-19T08:30:00.000Z")], twice)).toEqual([[eight]]);
    expect(noticesOf([card(TWICE, "2026-11-19T09:50:00.000Z")], twice)).toEqual([[]]);
  });

  test("an as-needed Med time given by name warns as Today's Given all does, each medication by name", () => {
    const KIT = "77777777-7777-4777-8777-777777777777";
    const TWO = "88888888-8888-4888-8888-888888888888";
    const timing = { type: "asNeeded" as const, maxPerDay: 1 };
    const inKit: DueMedication["schedule"] = { type: "scheduled", slots: [{ passId: KIT }] };
    const kit =
      (doses: DueDose[]): DueAt =>
      (when) => ({
        ...due(when),
        medications: [medication(PRN, "Tylenol", inKit), medication(TWO, "Senna", inKit)],
        passes: [{ id: KIT, name: "Comfort kit", time: "08:00", timing, deletedAt: null }],
        doses,
      });
    const byName = card(PRN, "2026-11-19T17:00:00.000Z");
    byName.reading.actions = [{ type: "givePass", passId: KIT, occurredAt: "2026-11-19T17:00:00.000Z" }];
    const noon = "2026-11-19T12:00:00.000Z";
    expect(noticesOf([byName], kit([saved("k1", PRN, noon), saved("k2", TWO, noon)]))).toEqual([
      [`Senna: ${most}`, `Tylenol: ${most}`],
    ]);
    expect(noticesOf([byName], kit([]))).toEqual([[]]);
  });

  test("says nothing of yesterday's given slot once the schedule is unknown", () => {
    const before: DueMedication["schedule"] = { type: "scheduled", slots: [{ time: "08:00" }] };
    const changedTo =
      (schedule: DueMedication["schedule"]): DueAt =>
      (when) => ({
        ...due(when),
        medications: [medication(CLOCK, "Lisinopril", schedule)],
        doses: [saved("d4", CLOCK, "2026-11-18T08:05:00.000Z")],
        changes: [
          {
            id: "changed",
            occurredAt: "2026-11-19T09:00:00.000Z",
            details: {
              medicationId: CLOCK,
              change: "changed",
              before: { schedule: before },
              after: { schedule },
            },
          },
        ],
      });
    const yesterday = [card(CLOCK, "2026-11-18T08:30:00.000Z")];
    expect(noticesOf(yesterday, changedTo(before))[0]).toHaveLength(1);
    expect(noticesOf(yesterday, changedTo({ type: "unknown" }))).toEqual([[]]);
  });

  test("keeps the same cards before the rows are read", () => {
    const cards = [card(CLOCK, "2026-11-19T08:30:00.000Z")];
    expect(withDoseWarnings(cards, null, now)).toBe(cards);
  });
});
