import type { ScannedContact } from "@caretook/data/domain";
import type { ContactHere } from "./scannedContacts";

import { providerContentZSchema } from "@caretook/data/schema";
import { describe, expect, it } from "vitest";
import {
  acceptContact,
  fitContacts,
  isContactHere,
  planScannedContacts,
  sameContact,
} from "./scannedContacts";

const HERE: ContactHere[] = [
  { id: "h1", type: "clinician", name: "Dr. Elena Sample", deletedAt: null },
  { id: "h2", type: "practice", name: "Maple Example Clinic", deletedAt: null },
  { id: "h3", type: "pharmacy", name: "Gone Example Pharmacy", deletedAt: "2026-12-01T00:00:00.000Z" },
  { id: "h4", type: "lab", name: "Birch Example Lab", deletedAt: null },
];
const contact = (name: string, more: Partial<ScannedContact> = {}): ScannedContact => ({
  kind: "clinician",
  name,
  specialty: null,
  phone: null,
  phoneLabel: null,
  phone2: null,
  phone2Label: null,
  email: null,
  address: null,
  placeName: null,
  ...more,
});
const ids = () => {
  let n = 0;
  return () => `new${++n}`;
};
const plan = (...chosen: ScannedContact[]) => planScannedContacts(chosen, HERE, ids());
const named = (rows: ReturnType<typeof plan>["rows"]) =>
  rows.map((row) => `${row.content.type}:${row.content.name}`);

describe("isContactHere", () => {
  it("finds a person by the name alone, whatever title or letters stand with it", () => {
    expect(isContactHere({ kind: "clinician", name: "Elena Sample, MD" }, HERE)).toBe("here");
    expect(isContactHere({ kind: "person", name: "ELENA SAMPLE" }, HERE)).toBe("here");
    expect(isContactHere({ kind: "clinician", name: "Elena Samples, MD" }, HERE)).toBe(false);
  });
  it("keeps people and places apart, and leaves a deleted one out", () => {
    expect(isContactHere({ kind: "practice", name: "maple  example clinic" }, HERE)).toBe("here");
    expect(isContactHere({ kind: "person", name: "Maple Example Clinic" }, HERE)).toBe(false);
    expect(isContactHere({ kind: "pharmacy", name: "Gone Example Pharmacy" }, HERE)).toBe(false);
    expect(isContactHere({ kind: "clinician" }, HERE)).toBe(false);
  });
  it("calls two rows one contact by the same rule", () => {
    expect(sameContact({ kind: "clinician", name: "Dr. Dev Okafor" })).toBe(
      sameContact({ kind: "clinician", name: "Dev Okafor, NP" }),
    );
    expect(sameContact({ kind: "practice", name: "Dev Okafor" })).not.toBe(
      sameContact({ kind: "clinician", name: "Dev Okafor" }),
    );
    expect(sameContact({ kind: "clinician" })).toBe("");
  });
});

describe("a page's rows", () => {
  it("lose a value too long for its field, which is then unsure, and keep a typed one to its length", () => {
    const long = "5".repeat(41);
    const [row] = fitContacts([
      { reading: { values: { name: "Dr. Lark", phone: long }, unsure: [] }, source: "Dr. Lark" },
    ]);
    expect(row?.reading).toEqual({ values: { name: "Dr. Lark" }, unsure: ["phone"] });
    expect(acceptContact("phone", long)).toHaveLength(40);
    const [labelled] = fitContacts([
      {
        reading: { values: { name: "Dr. Lark", phone: "555-555-0100", phoneLabel: long }, unsure: [] },
        source: "Dr. Lark",
      },
    ]);
    // A label has no line in the review to answer on: the number stays, in no doubt.
    expect(labelled?.reading).toEqual({ values: { name: "Dr. Lark", phone: "555-555-0100" }, unsure: [] });
    // An email the saved contact's schema refuses is shown as seen, and unsure.
    const mail = (email: string) =>
      fitContacts([{ reading: { values: { name: "Dr. Lark", email }, unsure: [] }, source: "Dr. Lark" }])[0]!
        .reading;
    expect(mail("mira..lark@riverbend.example")).toEqual({
      values: { name: "Dr. Lark", email: "mira..lark@riverbend.example" },
      unsure: ["email"],
    });
    expect(mail("mira.lark@riverbend.example").unsure).toEqual([]);
    expect(acceptContact("kind", "wizard")).toBe("");
    expect(acceptContact("kind", "lab")).toBe("lab");
  });
});

describe("planScannedContacts", () => {
  it("makes a place two people share once, of the kind its name says, before them", () => {
    const made = plan(
      contact("Dev Okafor, NP", { placeName: "Cedar Example Pharmacy", phone: "555-555-0142" }),
      contact("Ines Sample, DO", { placeName: "cedar example pharmacy" }),
    );
    expect(named(made.rows)).toEqual([
      "pharmacy:Cedar Example Pharmacy",
      "clinician:Dev Okafor, NP",
      "clinician:Ines Sample, DO",
    ]);
    expect(made.made).toEqual(["new3"]);
    expect(made.links).toEqual([
      { providerId: "new1", placeId: "new3" },
      { providerId: "new2", placeId: "new3" },
    ]);
    expect(made.rows[1]?.content.phones).toEqual([{ label: "", number: "555-555-0142" }]);
    for (const row of made.rows) expect(providerContentZSchema.safeParse(row.content).success).toBe(true);
  });

  it("writes both phones in order under their usual labels, and the email", () => {
    const [both, none] = plan(
      contact("Dev Okafor, NP", {
        phone: "555-555-0142",
        phoneLabel: "O",
        phone2: "555-555-0143",
        phone2Label: "Direct",
        email: " dev@maple.example ",
      }),
      contact("Dr. Lark"),
    ).rows.map((row) => providerContentZSchema.parse(row.content));
    expect(both).toMatchObject({
      phones: [
        { label: "Office", number: "555-555-0142" },
        { label: "Direct", number: "555-555-0143" },
      ],
      email: "dev@maple.example",
    });
    expect(none).toMatchObject({ phones: [], email: null });
  });

  it("uses a place that is here, and a chosen row over one that is here", () => {
    const here = plan(contact("Dev Okafor, NP", { placeName: "Maple Example Clinic" }));
    expect(named(here.rows)).toEqual(["clinician:Dev Okafor, NP"]);
    expect(here.links).toEqual([{ providerId: "new1", placeId: "h2" }]);

    const chosen = plan(
      contact("Dev Okafor, NP", { placeName: "Maple Example Clinic" }),
      contact("Maple Example Clinic", { kind: "practice", address: "100 Example St" }),
    );
    expect(named(chosen.rows)).toEqual(["practice:Maple Example Clinic", "clinician:Dev Okafor, NP"]);
    expect(chosen.links).toEqual([{ providerId: "new1", placeId: "new2" }]);
    expect(chosen.made).toEqual([]);
  });

  it("links nothing the rules refuse, and makes no place for such a link", () => {
    // A practice works nowhere; a lab is never at another lab.
    const refused = plan(
      contact("Aspen Example Clinic", { kind: "practice", placeName: "Somewhere Example Hospital" }),
      contact("Elm Example Lab", { kind: "lab", placeName: "Birch Example Lab" }),
      contact("Oak Example Lab", { kind: "lab", placeName: "Maple Example Clinic" }),
    );
    expect(named(refused.rows)).toEqual([
      "practice:Aspen Example Clinic",
      "lab:Elm Example Lab",
      "lab:Oak Example Lab",
    ]);
    expect(refused.links).toEqual([{ providerId: "new3", placeId: "h2" }]);
  });

  it("says which chosen row each written row is, and none for a place it made", () => {
    const made = plan(contact("Dev Okafor, NP", { placeName: "Cedar Example Clinic" }), contact("Dr. Lark"));
    expect(made.rows.map((row) => row.sourceId)).toEqual(["", "0", "1"]);
  });
});
