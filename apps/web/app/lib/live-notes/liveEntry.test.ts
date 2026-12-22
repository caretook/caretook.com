import { describe, expect, it } from "vitest";
import {
  DEFAULT_EVENT_TITLE,
  isLiveEntryKind,
  isUnnamedEvent,
  savedTitle,
  shouldMaterialize,
  titleField,
} from "./liveEntry";

describe("shouldMaterialize", () => {
  it("waits for a real change", () => {
    expect(shouldMaterialize({ saved: false, hasContent: false, title: "" })).toBe(false);
    expect(shouldMaterialize({ saved: false, hasContent: false, title: "  " })).toBe(false);
  });

  it("saves on the first text or photo in the document", () => {
    expect(shouldMaterialize({ saved: false, hasContent: true, title: "" })).toBe(true);
  });

  it("saves on the first title", () => {
    expect(shouldMaterialize({ saved: false, hasContent: false, title: "Morning" })).toBe(true);
  });

  it("never saves twice", () => {
    expect(shouldMaterialize({ saved: true, hasContent: true, title: "Morning" })).toBe(false);
  });
});

describe("savedTitle", () => {
  it("keeps a note's title optional", () => {
    expect(savedTitle("note", "")).toBeNull();
    expect(savedTitle("note", "   ")).toBeNull();
    expect(savedTitle("note", " Morning ")).toBe("Morning");
    expect(savedTitle("labResults", " ")).toBeNull();
  });

  it('saves an unnamed event as "Event"', () => {
    expect(DEFAULT_EVENT_TITLE).toBe("Event");
    expect(savedTitle("event", "")).toBe("Event");
    expect(savedTitle("event", "   ")).toBe("Event");
    expect(savedTitle("event", " Physical therapy ")).toBe("Physical therapy");
  });
});

describe("unnamed events", () => {
  it("are events with no title, or the default one", () => {
    expect(isUnnamedEvent("event", null)).toBe(true);
    expect(isUnnamedEvent("event", "")).toBe(true);
    expect(isUnnamedEvent("event", "Event")).toBe(true);
    expect(isUnnamedEvent("event", "Dr. Patel")).toBe(false);
    expect(isUnnamedEvent("note", null)).toBe(false);
  });

  it("show an empty title field, prompting for a name once saved", () => {
    expect(titleField("event", null, false)).toEqual({ value: "", placeholder: "Enter a title to save" });
    expect(titleField("event", "Event", true)).toEqual({
      value: "",
      placeholder: "Add a title",
    });
    expect(titleField("event", "Dr. Patel", true)).toMatchObject({ value: "Dr. Patel" });
  });

  it("leave a note's optional title alone", () => {
    expect(titleField("note", null, true)).toEqual({
      value: "",
      placeholder: "Title",
    });
    expect(titleField("note", "Event", true)).toMatchObject({ value: "Event" });
    expect(titleField("labResults", null, false)).toEqual(titleField("note", null, false));
  });
});

describe("kinds", () => {
  it("knows which kinds start as live documents", () => {
    expect(isLiveEntryKind("note")).toBe(true);
    expect(isLiveEntryKind("event")).toBe(true);
    expect(isLiveEntryKind("labResults")).toBe(true);
    expect(isLiveEntryKind("symptom")).toBe(false);
    expect(isLiveEntryKind(null)).toBe(false);
  });
});
