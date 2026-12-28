import type { ContactHere } from "../providers/scannedContacts";

import { describe, expect, it } from "vitest";
import { aboutFor, visitFor } from "./paperSuggest";

// Everybody here is made up.

const LARK: ContactHere = { id: "lark", type: "clinician", name: "Mira Lark, MD", deletedAt: null };
const HILL: ContactHere = { id: "hill", type: "practice", name: "Hillside Clinic", deletedAt: null };
const named = (name: string, kind = "clinician") => ({ values: { name, kind } });

describe("whom a paper is about", () => {
  it("is the first person it names that the group has", () => {
    expect(
      aboutFor(
        [named("Hillside Clinic", "practice"), named("Ola Fenn"), named("Dr. Mira Lark")],
        [HILL, LARK],
      ),
    ).toBe(LARK);
  });

  it("is nobody where the group has none of them, or has deleted them", () => {
    expect(aboutFor([named("Ola Fenn")], [LARK])).toBeNull();
    expect(aboutFor([named("Mira Lark")], [{ ...LARK, deletedAt: "2026-12-01" }])).toBeNull();
  });
});

describe("the visit a paper belongs to", () => {
  const event = (id: string, day: string, ...providerIds: string[]) => ({ id, day, providerIds });

  it("is the event of its day, before a nearer contact's on another", () => {
    const events = [event("day", "2026-12-21", "hill"), event("theirs", "2026-12-20", "lark")];
    expect(visitFor("2026-12-21", "lark", events)?.id).toBe("day");
  });

  it("is, of two that day, the one with its contact", () => {
    const events = [event("other", "2026-12-21", "hill"), event("theirs", "2026-12-21", "lark")];
    expect(visitFor("2026-12-21", "lark", events)?.id).toBe("theirs");
    expect(visitFor("2026-12-21", null, events)?.id).toBe("other");
  });

  it("is else the nearest in the seven days before", () => {
    const events = ["2026-12-15", "2026-12-19", "2026-12-22"].map((day) => event(day, day, "hill"));
    expect(visitFor("2026-12-21", null, events)?.id).toBe("2026-12-19");
    expect(visitFor("2027-01-05", null, events)).toBeNull();
  });

  it("is none with no day read", () => {
    expect(visitFor(null, "lark", [event("day", "2026-12-21", "lark")])).toBeNull();
  });

  it("is never an event with no contact on it, on the paper's own day either", () => {
    const walk = event("walk", "2026-12-21");
    expect(visitFor("2026-12-21", "lark", [walk])).toBeNull();
    expect(visitFor("2026-12-21", null, [walk, event("visit", "2026-12-21", "hill")])?.id).toBe("visit");
    expect(visitFor("2026-12-21", null, [walk, event("visit", "2026-12-18", "hill")])?.id).toBe("visit");
  });
});
