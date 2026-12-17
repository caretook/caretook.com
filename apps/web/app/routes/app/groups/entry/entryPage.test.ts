import type { EventDraft } from "../../../../lib/assistant/quickEntryDraft";
import type { EntryPageData } from "./loadEntry";

import { describe, expect, it } from "vitest";
import {
  entryHeading,
  landingField,
  showTitleChips,
  titleState,
  withEventDraft,
  wordsKind,
} from "./entryPage";

describe("entryHeading", () => {
  it("says when a saved, unnamed event is, and keeps a name, a draft and an event in progress", () => {
    const upcoming = entryHeading("Event", "Event", false, "upcoming");
    const past = entryHeading("Event", "", false, "past");
    expect(new Set([upcoming, past, "Event"]).size).toBe(3);
    expect(entryHeading("Event", "Event", false, "now")).toBe("Event");
    expect(entryHeading("Event", "Cardiology", false, "upcoming")).toBe("Cardiology");
    expect(entryHeading("Event", null, true, "upcoming")).toBe(entryHeading("Event", null, true));
  });

  it("is the title when there is one", () => {
    expect(entryHeading("Note", "Morning", true)).toBe("Morning");
    expect(entryHeading("Event", "Physical therapy", false)).toBe("Physical therapy");
  });

  it("names the kind on a draft without a title, apart from a stored one", () => {
    for (const label of ["Note", "Event", "Lab results"]) {
      const draft = entryHeading(label, null, true);
      expect(draft).toContain(label.toLowerCase());
      expect(draft).not.toBe(label);
      expect(entryHeading(label, "", true)).toBe(draft);
    }
  });

  it("is the kind's label for a stored entry without a title", () => {
    expect(entryHeading("Note", null, false)).toBe("Note");
    expect(entryHeading("Note", "", false)).toBe("Note");
  });
});

describe("wordsKind", () => {
  it("gives each kind with a page its own words", () => {
    expect((["note", "event", "labResults"] as const).map(wordsKind)).toEqual([
      "note",
      "event",
      "labResults",
    ]);
  });
});

describe("titleState", () => {
  const writer = { canWrite: true, deleted: false };

  it("is plain text for viewers, deleted entries and kinds without a live title", () => {
    expect(titleState({ ...writer, canWrite: false, kind: "note", title: "A", saved: true })).toEqual({
      editable: false,
    });
    expect(titleState({ ...writer, deleted: true, kind: "note", title: "A", saved: true })).toEqual({
      editable: false,
    });
    expect(titleState({ ...writer, kind: "symptom", title: "A", saved: true })).toEqual({ editable: false });
  });

  it("gives a note's title, which is optional", () => {
    expect(titleState({ ...writer, kind: "note", title: null, saved: false })).toMatchObject({
      editable: true,
      value: "",
    });
    expect(titleState({ ...writer, kind: "note", title: null, saved: false })).not.toHaveProperty("required");
    expect(titleState({ ...writer, kind: "note", title: "Morning", saved: true })).toMatchObject({
      value: "Morning",
    });
  });

  it("shows an unnamed event empty: Enter a title to save on a draft (required), Add a title once saved", () => {
    const draft = titleState({ ...writer, kind: "event", title: null, saved: false });
    const unnamed = titleState({ ...writer, kind: "event", title: "Event", saved: true });
    const named = titleState({ ...writer, kind: "event", title: "Fall", saved: true });
    const note = titleState({ ...writer, kind: "note", title: null, saved: false });
    expect(draft).toMatchObject({ editable: true, value: "", required: true });
    expect(unnamed).toMatchObject({ editable: true, value: "" });
    expect(unnamed).not.toHaveProperty("required");
    expect(named).toMatchObject({ editable: true, value: "Fall" });
    // Each asks its own way; a named event's field reads as a note's.
    expect(new Set([draft.placeholder, unnamed.placeholder, named.placeholder]).size).toBe(3);
    expect(named.placeholder).toBe(note.placeholder);
  });
});

describe("showTitleChips", () => {
  const unnamed = { editable: true, kind: "event" as const, title: "Event", typed: "" };

  it("shows for an editable, unnamed event with nothing typed", () => {
    expect(showTitleChips(unnamed)).toBe(true);
    expect(showTitleChips({ ...unnamed, title: null })).toBe(true);
    expect(showTitleChips({ ...unnamed, typed: "  " })).toBe(true);
  });

  it("hides once something is typed, the event is named, or it isn't editable", () => {
    expect(showTitleChips({ ...unnamed, typed: "Vi" })).toBe(false);
    expect(showTitleChips({ ...unnamed, title: "Fall" })).toBe(false);
    expect(showTitleChips({ ...unnamed, editable: false })).toBe(false);
  });

  it("never shows for notes", () => {
    expect(showTitleChips({ ...unnamed, kind: "note", title: null })).toBe(false);
  });
});

describe("landingField", () => {
  it("is the empty field, the title first, and neither when both are filled", () => {
    expect(landingField({ kind: "note", title: "Walk", hasText: false })).toBe("text");
    expect(landingField({ kind: "note", title: null, hasText: true })).toBe("title");
    expect(landingField({ kind: "note", title: " ", hasText: false })).toBe("title");
    expect(landingField({ kind: "note", title: "Walk", hasText: true })).toBeNull();
  });

  it("takes an unnamed event's title as empty, but not a note called Event", () => {
    expect(landingField({ kind: "event", title: "Event", hasText: true })).toBe("title");
    expect(landingField({ kind: "note", title: "Event", hasText: true })).toBeNull();
  });
});

describe("withEventDraft", () => {
  const PROVIDER = "33333333-3333-4333-8333-333333333333";
  const OTHER = "44444444-4444-4444-8444-444444444444";
  const page = (over: Partial<EntryPageData> = {}): EntryPageData => ({
    isNew: true,
    pickDay: false,
    withProviders: [],
    entry: {
      id: "e1",
      kind: "event",
      title: null,
      occurredAt: "2026-11-19T20:00:00.000Z",
      timeZone: "America/New_York",
      allDay: false,
      place: null,
    },
    heading: "New event",
    hasDocument: false,
    initial: { snapshot: null, updates: [] },
    entryRows: [],
    ...over,
  });
  const draft: EventDraft = {
    kind: "event",
    title: "Dr. Elena Alvarez",
    occurredAt: "2026-11-25T08:00:00.000Z",
    allDay: true,
    place: "400 Example Ave",
    providerIds: [PROVIDER],
    timeZone: "America/Los_Angeles",
  };

  it("fills a new event from the draft, on top of ?provider=", () => {
    const data = page({ withProviders: [OTHER] });
    const next = withEventDraft(data, draft);
    expect(next.entry).toEqual({
      id: "e1",
      kind: "event",
      title: "Dr. Elena Alvarez",
      occurredAt: "2026-11-25T08:00:00.000Z",
      timeZone: "America/Los_Angeles",
      allDay: true,
      place: "400 Example Ave",
    });
    expect(withEventDraft(data, { ...draft, id: OTHER }).entry.id).toBe(OTHER);
    expect(next.withProviders).toEqual([OTHER, PROVIDER]);
    expect(next.heading).toBe("Dr. Elena Alvarez");
    expect(next.entryRows).toBe(data.entryRows);
    expect(withEventDraft(page({ withProviders: [PROVIDER] }), draft).withProviders).toEqual([PROVIDER]);
  });

  it("leaves anything else as it was: no draft, a stored entry, a note", () => {
    const data = page({ withProviders: [OTHER] });
    expect(withEventDraft(data, null)).toBe(data);
    const stored = page({ isNew: false });
    expect(withEventDraft(stored, draft)).toBe(stored);
    const note = page({ entry: { ...page().entry, kind: "note" } });
    expect(withEventDraft(note, draft)).toBe(note);
  });
});
