import { describe, expect, it } from "vitest";
import {
  copiedTitle,
  DEFAULT_EVENT_TITLE,
  isLiveEntryKind,
  isUnnamedEvent,
  savedTitle,
  shouldMaterialize,
  titleField,
} from "./liveEntry";

describe("shouldMaterialize", () => {
  it("waits for a real change", () => {
    expect(shouldMaterialize({ saved: false, text: "", title: "" })).toBe(false);
    expect(shouldMaterialize({ saved: false, text: " \n ", title: "  " })).toBe(false);
  });

  it("saves on the first text in the document", () => {
    expect(shouldMaterialize({ saved: false, text: "A", title: "" })).toBe(true);
  });

  it("saves on the first title", () => {
    expect(shouldMaterialize({ saved: false, text: "", title: "Morning" })).toBe(true);
  });

  it("never saves twice", () => {
    expect(shouldMaterialize({ saved: true, text: "A", title: "Morning" })).toBe(false);
  });
});

describe("savedTitle", () => {
  it("keeps a note's title optional", () => {
    expect(savedTitle("note", "")).toBeNull();
    expect(savedTitle("note", "   ")).toBeNull();
    expect(savedTitle("note", " Morning ")).toBe("Morning");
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
  });
});

describe("kinds", () => {
  it("knows which kinds start as live documents", () => {
    expect(isLiveEntryKind("note")).toBe(true);
    expect(isLiveEntryKind("event")).toBe(true);
    expect(isLiveEntryKind("symptom")).toBe(false);
    expect(isLiveEntryKind(null)).toBe(false);
  });
});

describe("an untitled note's title from its text", () => {
  const copy = (title: string | null, copied: string | null, text: string, kind = "note") =>
    copiedTitle({ kind, title, copied, text });

  it("follows the text's first line while untitled, and stops once a title is typed", () => {
    // Untitled: the text's first line, as rows name it.
    expect(copy(null, null, "\n  Called the pharmacy \nThey said Friday")).toBe("Called the pharmacy");
    // The copy follows the text as it's typed on.
    expect(copy("Called the", "Called the", "Called the pharmacy")).toBe("Called the pharmacy");
    expect(copy("Called the pharmacy", "Called the pharmacy", "Called the pharmacy")).toBeNull();
    // Another device's copy is the text's too.
    expect(copy("Called the pharmacy", "Called the", "Called the pharmacy\nok")).toBeNull();
    // A typed title is the note's own: the text no longer names it.
    expect(copy("Night shift", "Called the", "Called the pharmacy")).toBeNull();
    expect(copy("Night shift", null, "Called the pharmacy")).toBeNull();
    // Cleared, it follows again; the text's start deleted, the copy goes too.
    expect(copy("", null, "Called the pharmacy")).toBe("Called the pharmacy");
    expect(copy("Called", "Called", "  ")).toBe("");
    // An event is never named from its text; a copy fits a title's length.
    expect(copy(null, null, "Bring the card", "event")).toBeNull();
    expect(copy(null, null, "x".repeat(300))).toHaveLength(200);
  });
});
