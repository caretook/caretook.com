import { describe, expect, it } from "vitest";
import type { PlaceProvider } from "./entryPlace";

import { CONTACT_LIMITS, PROVIDER_LIMITS, RECIPIENT_LIMITS, TIMELINE_LIMITS } from "@caretook/data/schema";
import {
  placeMapAction,
  placeRecord,
  placeSuggestions,
  placeSources,
  placeToFill,
  shownPlace,
} from "./entryPlace";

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
  placeIds: ["practice"],
};
const aide: PlaceProvider = { id: "aide", type: "other", name: "Sam Aide", address: "3 Fir Rd" };
const hospital: PlaceProvider = {
  id: "hospital",
  type: "practice",
  name: "Birch Hospital",
  address: "40 Birch Way",
};
const twoOffices = { ...doctor, placeIds: ["practice", "hospital"] };
const unsorted: PlaceProvider = { id: "unsorted", type: "place", name: "Ana's", address: "7 Ash Ct" };
const removed = "2026-11-01T00:00:00Z";
const group = [practice, drugstore, doctor, aide];
const wider = [...group, hospital];

describe("placeSources", () => {
  const addresses = (...args: Parameters<typeof placeSources>) => placeSources(...args).map((s) => s.address);

  it("gives a practice or pharmacy its own address, and other contacts none", () => {
    expect(addresses(practice, group)).toEqual(["12 Elm St, Springfield"]);
    expect(addresses(drugstore, group)).toEqual(["5 Main St"]);
    expect(addresses(aide, group)).toEqual([]);
  });

  it("gives a clinician each of their places' addresses, else their own", () => {
    expect(addresses(doctor, group)).toEqual(["12 Elm St, Springfield"]);
    expect(addresses(twoOffices, wider)).toEqual(["40 Birch Way", "12 Elm St, Springfield"]);
    expect(addresses(doctor, [{ ...practice, deletedAt: removed }])).toEqual(["9 Oak Ave"]);
    expect(addresses(doctor, [{ ...practice, address: null }])).toEqual(["9 Oak Ave"]);
    expect(addresses({ ...doctor, placeIds: [] }, group)).toEqual(["9 Oak Ave"]);
  });

  it("gives a clinician who is a member or an emergency contact only their office's", () => {
    for (const known of [{ memberId: "u-dee" }, { emergencyRank: 1 }]) {
      expect(addresses({ ...doctor, ...known }, group)).toEqual(["12 Elm St, Springfield"]);
      expect(addresses({ ...doctor, ...known, placeIds: [] }, group)).toEqual([]);
      expect(placeToFill(null, { ...doctor, ...known, placeIds: [] }, group)).toBeNull();
    }
  });

  it("gives a person whose kind isn't set their office's address, which fills a place, and never their own", () => {
    const person: PlaceProvider = { ...doctor, type: "person" };
    expect(addresses(person, group)).toEqual(["12 Elm St, Springfield"]);
    expect(placeToFill(null, person, group)).toBe("Elm Family Practice, 12 Elm St, Springfield");
    expect(addresses({ ...person, placeIds: [] }, group)).toEqual([]);
  });

  it("gives a removed provider none", () => {
    expect(addresses({ ...practice, deletedAt: removed }, group)).toEqual([]);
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

  it("never fills with a place whose kind isn't set, but offers it", () => {
    const all = [...group, unsorted];
    expect(placeToFill(null, unsorted, all)).toBeNull();
    expect(placeToFill(null, { ...doctor, placeIds: ["unsorted"] }, all)).toBeNull();
    const offered = placeSuggestions({ linked: [], groupProviders: all, typed: "ash" });
    expect(offered.map((s) => s.text)).toEqual(["Ana's, 7 Ash Ct"]);
  });

  it("fills nothing for a clinician at two offices, and the other when only one has an address", () => {
    expect(placeToFill(null, twoOffices, wider)).toBeNull();
    const noAddress = [...group, { ...hospital, address: null }];
    expect(placeToFill(null, twoOffices, noAddress)).toBe("Elm Family Practice, 12 Elm St, Springfield");
  });
});

describe("shownPlace through the practice", () => {
  it("shows a clinician's practice, named for the clinician, past providers giving none", () => {
    expect(shownPlace(null, [aide, doctor], group)).toEqual({
      text: "12 Elm St, Springfield",
      from: "Dr. Alvarez",
    });
  });

  it("shows neither of two offices, but the next linked provider's", () => {
    expect(shownPlace(null, [twoOffices], wider)).toBeNull();
    expect(shownPlace(null, [twoOffices, drugstore], wider)?.from).toBe("Corner Pharmacy");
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

  it("offers a linked clinician's two offices first", () => {
    const offered = placeSuggestions({ ...all, linked: [twoOffices], groupProviders: wider });
    expect(offered.map((o) => o.name).slice(0, 3)).toEqual([
      "Birch Hospital",
      "Elm Family Practice",
      "Corner Pharmacy",
    ]);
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

describe("placeRecord", () => {
  const clinicA: PlaceProvider = {
    id: "a",
    type: "practice",
    name: "Elm Clinic",
    address: "12 Elm St\nSpringfield",
  };
  const clinicB: PlaceProvider = { ...clinicA, id: "b", name: "Birch Lab", type: "lab" };
  const person: PlaceProvider = { id: "p", type: "clinician", name: "Dr. Alvarez", address: "9 Oak Ave" };
  const all = [clinicB, clinicA, person];
  const idOf = (place: string | null) => placeRecord(place, all)?.id ?? null;

  it("knows what a pick saved, so of two at one address it's the one picked", () => {
    for (const { text } of placeSuggestions({ linked: [], groupProviders: [clinicA] }))
      expect(idOf(text)).toBe("a");
    expect(idOf("Birch Lab, 12 Elm St, Springfield")).toBe("b");
  });

  it("knows a name or an address typed alone, whatever its case and line breaks", () => {
    expect(idOf(" elm clinic ")).toBe("a");
    expect(idOf("12 Elm St\nSpringfield")).toBe("b");
  });

  it("is null for other text, a person's address, a removed place and none", () => {
    expect(["Elm", "9 Oak Ave", "", null].map(idOf)).toEqual([null, null, null, null]);
    expect(placeRecord("Elm Clinic", [{ ...clinicA, deletedAt: "2026-11-01T00:00:00Z" }])).toBeNull();
  });
});
