import { describe, expect, it } from "vitest";
import type { PlaceProvider } from "./entryPlace";

import { CONTACT_LIMITS, PROVIDER_LIMITS, RECIPIENT_LIMITS, TIMELINE_LIMITS } from "@caretook/data/schema";
import { placeMapAction, placeSuggestions, placeToFill, providerPlace, shownPlace } from "./entryPlace";

const clinic = { name: "Dr. Alvarez", address: "12 Elm St\nSuite 4\nSpringfield" };
const pharmacy = { name: "Corner Pharmacy", address: "5 Main St" };

describe("shownPlace", () => {
  it("shows a typed place, whatever is linked", () => {
    expect(shownPlace("Lab, 2nd floor", [clinic])).toEqual({ text: "Lab, 2nd floor", from: null });
  });

  it("defaults to the first linked provider's address, on one line", () => {
    expect(shownPlace(null, [clinic, pharmacy])).toEqual({
      text: "12 Elm St, Suite 4, Springfield",
      from: "Dr. Alvarez",
    });
    expect(shownPlace("  ", [clinic])?.from).toBe("Dr. Alvarez");
  });

  it("skips removed providers and those without an address", () => {
    expect(shownPlace(null, [{ ...clinic, deletedAt: "2026-11-01T00:00:00Z" }, pharmacy])).toEqual({
      text: "5 Main St",
      from: "Corner Pharmacy",
    });
    expect(shownPlace(null, [{ name: "Aide", address: " \n " }, pharmacy])?.from).toBe("Corner Pharmacy");
  });

  it("is null with neither", () => {
    expect(shownPlace(null, [])).toBeNull();
    expect(shownPlace("", [{ name: "Aide", address: null }])).toBeNull();
  });
});

const practice: PlaceProvider = {
  id: "practice",
  type: "practice",
  name: "Elm Family Practice",
  address: "12 Elm St\nSpringfield",
};
const drugstore: PlaceProvider = {
  id: "drugstore",
  type: "pharmacy",
  name: "Corner Pharmacy",
  address: "5 Main St",
};
const doctor: PlaceProvider = {
  id: "doctor",
  type: "clinician",
  name: "Dr. Alvarez",
  address: "9 Oak Ave",
  practiceId: "practice",
};
const aide: PlaceProvider = { id: "aide", type: "other", name: "Sam Aide", address: "3 Fir Rd" };
const removed = "2026-11-01T00:00:00Z";
const group = [practice, drugstore, doctor, aide];

describe("providerPlace", () => {
  it("gives a practice or pharmacy its own address, and other contacts none", () => {
    expect(providerPlace(practice, group)).toBe("12 Elm St, Springfield");
    expect(providerPlace(drugstore, group)).toBe("5 Main St");
    expect(providerPlace(aide, group)).toBeNull();
  });

  it("gives a clinician their practice's address, else their own", () => {
    expect(providerPlace(doctor, group)).toBe("12 Elm St, Springfield");
    expect(providerPlace(doctor, [{ ...practice, deletedAt: removed }])).toBe("9 Oak Ave");
    expect(providerPlace(doctor, [{ ...practice, address: null }])).toBe("9 Oak Ave");
    expect(providerPlace({ ...doctor, practiceId: null }, group)).toBe("9 Oak Ave");
  });

  it("gives a removed provider none", () => {
    expect(providerPlace({ ...practice, deletedAt: removed }, group)).toBeNull();
  });
});

describe("placeToFill", () => {
  it("fills an empty or blank place with the name and address of the office", () => {
    expect(placeToFill(null, doctor, group)).toBe("Elm Family Practice, 12 Elm St, Springfield");
    expect(placeToFill("  ", drugstore, group)).toBe("Corner Pharmacy, 5 Main St");
  });

  it("never replaces a set place, and has nothing for a provider without one", () => {
    expect(placeToFill("Lab, 2nd floor", practice, group)).toBeNull();
    expect(placeToFill(null, aide, group)).toBeNull();
  });
});

describe("shownPlace through the practice", () => {
  it("shows a clinician's practice, named for the clinician, past providers giving none", () => {
    expect(shownPlace(null, [aide, doctor], group)).toEqual({
      text: "12 Elm St, Springfield",
      from: "Dr. Alvarez",
    });
  });
});

describe("placeSuggestions", () => {
  const home = { name: "Home", address: "1 Birch Ln" };
  const members = [
    { userId: "u1", name: "Riley", address: "1 BIRCH LN" },
    { userId: "u2", name: "Jordan", address: "8 Pine Ct\nUnit 2" },
    { userId: "u3", name: "Casey", address: null },
  ];
  const all = { linked: [drugstore, doctor], groupProviders: group, home, members };

  it("orders linked, offices, home, members, listing an address once", () => {
    expect(placeSuggestions(all).map((o) => o.name)).toEqual([
      "Corner Pharmacy",
      "Elm Family Practice",
      "Home",
      "Jordan",
    ]);
    expect(placeSuggestions({ ...all, linked: [] }).map((o) => o.name)[0]).toBe("Elm Family Practice");
    expect(placeSuggestions(all).at(-1)).toEqual({
      id: "member:u2",
      name: "Jordan",
      address: "8 Pine Ct, Unit 2",
      text: "Jordan, 8 Pine Ct, Unit 2",
    });
  });

  it("narrows by name or address as typed", () => {
    expect(placeSuggestions({ ...all, typed: "corner" }).map((o) => o.name)).toEqual(["Corner Pharmacy"]);
    expect(placeSuggestions({ ...all, typed: " pine " }).map((o) => o.name)).toEqual(["Jordan"]);
  });

  it("finds a later name whose address an earlier option shares", () => {
    expect(placeSuggestions({ ...all, typed: "riley" }).map((o) => o.name)).toEqual(["Riley"]);
  });

  it("offers no home or member addresses when none are given", () => {
    expect(placeSuggestions({ linked: [], groupProviders: group }).map((o) => o.id)).toEqual([
      "provider:practice",
      "provider:drugstore",
    ]);
  });
});

describe("the longest place", () => {
  // Every other character a line break: each becomes ", ", one longer.
  const address = (max: number) => "x\n".repeat(max).slice(0, max - 1) + "x";
  const name = (max: number) => "n".repeat(max);

  it("is held whole, from any record, as a suggestion or a fill", () => {
    const office: PlaceProvider = {
      id: "office",
      type: "practice",
      name: name(PROVIDER_LIMITS.name),
      address: address(PROVIDER_LIMITS.address),
    };
    const longest = [
      { groupProviders: [office] },
      {
        groupProviders: [],
        home: { name: name(RECIPIENT_LIMITS.name), address: address(CONTACT_LIMITS.address) },
      },
      {
        groupProviders: [],
        members: [
          { userId: "u1", name: name(CONTACT_LIMITS.name), address: address(CONTACT_LIMITS.address) },
        ],
      },
    ].map((from) => placeSuggestions({ linked: [], ...from })[0]?.text.length);
    expect(longest).toHaveLength(3);
    for (const length of [...longest, placeToFill(null, office, [office])?.length]) {
      expect(length).toBeGreaterThan(CONTACT_LIMITS.address);
      expect(length).toBeLessThanOrEqual(TIMELINE_LIMITS.place);
    }
  });
});

describe("placeMapAction", () => {
  it("searches maps for whichever place shows", () => {
    const typed = placeMapAction(shownPlace("Lab, 2nd floor", [clinic]));
    expect(typed).toEqual({
      kind: "map",
      href: "https://www.google.com/maps/search/?api=1&query=Lab%2C%202nd%20floor",
      label: "Open Lab, 2nd floor in maps",
      value: "Lab, 2nd floor",
    });
    expect(placeMapAction(shownPlace(null, [clinic]))?.href).toContain("12%20Elm%20St%2C%20Suite%204");
  });

  it("is null without a place", () => {
    expect(placeMapAction(null)).toBeNull();
  });
});
