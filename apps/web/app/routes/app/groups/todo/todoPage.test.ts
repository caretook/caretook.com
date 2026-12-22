import { describe, expect, it } from "vitest";
import { ENGLISH } from "@caretook/data/i18n";
import { assigneeText, doneByLine, dueLines, todoBadge } from "./todoPage";

const LA = "America/Los_Angeles";
// Thursday, Nov 19 2026, 10:00 in Los Angeles.
const NOW = new Date("2026-11-19T18:00:00Z");
const ME = "u-me";
const nameOf = (id: string) => (id === ME ? "you" : id === "u-sam" ? "Sam Okafor" : "Former member");

/** Intl puts a narrow no-break space before AM and PM; read it as a plain one. */
const plain = (text: string | null) => text?.replaceAll("\u202f", " ") ?? null;

const open = { dueOn: null, dueTime: null, doneAt: null };

describe("todoBadge", () => {
  it("is Done or Overdue, else none", () => {
    expect(todoBadge("done")).toEqual({ label: "Done", tone: "done" });
    expect(todoBadge("overdue")).toEqual({ label: "Overdue", tone: "overdue" });
    for (const state of ["today", "upcoming", "undated"] as const) expect(todoBadge(state)).toBeNull();
  });
});

describe("assigneeText", () => {
  it("names a member, a typed name outside the group, or nobody", () => {
    expect(
      assigneeText({ assigneeId: "u-sam", assigneeName: null, contactId: null, contact: null }, nameOf),
    ).toBe("Sam Okafor");
    expect(assigneeText({ assigneeId: ME, assigneeName: null, contactId: null, contact: null }, nameOf)).toBe(
      "you",
    );
    expect(
      assigneeText({ assigneeId: null, assigneeName: "Aunt May", contactId: null, contact: null }, nameOf),
    ).toBe("Aunt May (not in this group)");
    expect(
      assigneeText({ assigneeId: null, assigneeName: null, contactId: null, contact: null }, nameOf),
    ).toBe("Unassigned (anyone)");
  });
});

describe("dueLines", () => {
  it("gives the day in full, with the time, and the list's due line while open", () => {
    // The language in use (American English here) reads AM and PM; words with no locale, 24-hour.
    const american = dueLines({ ...open, dueOn: "2026-11-21", dueTime: "17:00" }, NOW, LA);
    expect({ day: plain(american.day), status: plain(american.status) }).toEqual({
      day: "Saturday, Nov 21 at 5:00 PM",
      status: "Due Sat 5:00 PM",
    });
    expect(dueLines({ ...open, dueOn: "2026-11-21", dueTime: "17:00" }, NOW, LA, ENGLISH).status).toBe(
      "Due Sat 17:00",
    );
    expect(dueLines({ ...open, dueOn: "2026-11-17" }, NOW, LA)).toEqual({
      day: "Tuesday, Nov 17",
      status: "2 days late",
    });
  });

  it("says nothing of an overdue one late only since a time today (the badge says it), and counts from a day", () => {
    expect(dueLines({ ...open, dueOn: "2026-11-19", dueTime: "09:00" }, NOW, LA).status).toBeNull();
    expect(dueLines({ ...open, dueOn: "2026-11-18", dueTime: "09:00" }, NOW, LA).status).toBe("1 day late");
  });

  it("adds the year for another year's day, drops the status once done, and says when there's no day", () => {
    expect(dueLines({ ...open, dueOn: "2027-01-04" }, NOW, LA).day).toBe("Monday, Jan 4, 2027");
    expect(dueLines({ ...open, dueOn: "2026-11-17", doneAt: "2026-11-18T17:00:00Z" }, NOW, LA)).toEqual({
      day: "Tuesday, Nov 17",
      status: null,
    });
    expect(dueLines(open, NOW, LA)).toEqual({ day: "No due date", status: null });
  });
});

describe("doneByLine", () => {
  it("says who finished it and when, in the recipient's zone", () => {
    expect(plain(doneByLine({ doneAt: "2026-11-19T17:05:00Z", doneBy: "u-sam" }, nameOf, NOW, LA))).toBe(
      "Done by Sam Okafor · today at 9:05 AM",
    );
    // 02:30 UTC on the 19th is still the 18th in Los Angeles.
    expect(plain(doneByLine({ doneAt: "2026-11-19T02:30:00Z", doneBy: ME }, nameOf, NOW, LA, ME))).toBe(
      "Done by you · yesterday at 6:30 PM",
    );
    expect(plain(doneByLine({ doneAt: "2026-11-19T17:05:00Z", doneBy: null }, nameOf, NOW, LA))).toBe(
      "Done by someone · today at 9:05 AM",
    );
    expect(doneByLine({ doneAt: null, doneBy: null }, nameOf, NOW, LA)).toBeNull();
  });
});

describe("doneByLine keys", () => {
  it("uses the done-by-me key only when the viewer did it", () => {
    const keys: string[] = [];
    const words = {
      ...ENGLISH,
      of: () => (key: string) => {
        keys.push(key);
        return key;
      },
    } as unknown as typeof ENGLISH;
    const at = "2026-11-19T17:05:00Z";
    doneByLine({ doneAt: at, doneBy: ME }, nameOf, NOW, LA, ME, words);
    doneByLine({ doneAt: at, doneBy: "u-sam" }, nameOf, NOW, LA, ME, words);
    expect(keys.filter((k) => k.startsWith("page.done"))).toEqual(["page.doneByMe", "page.doneBy"]);
  });
});
