import { describe, expect, it } from "vitest";
import { copiedTitle } from "./noteTitle";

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
