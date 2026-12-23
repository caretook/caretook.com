import { describe, expect, it } from "vitest";
import { PROVIDER_TYPES, providerContentZSchema } from "@caretook/data/schema";
import { issuesForRows, KIND_CHOICES, providerFromForm, sideOf } from "./providerFormData";

const form = (fields: [string, string][]) => {
  const data = new FormData();
  for (const [k, v] of fields) data.append(k, v);
  return data;
};

describe("KIND_CHOICES", () => {
  it("offers every type once, on its own side", () => {
    expect([...KIND_CHOICES.person, ...KIND_CHOICES.place].sort()).toEqual([...PROVIDER_TYPES].sort());
    for (const side of ["person", "place"] as const)
      expect(KIND_CHOICES[side].map(sideOf)).toEqual(KIND_CHOICES[side].map(() => side));
  });
});

describe("providerFromForm", () => {
  it("reads every field, dropping blank phone rows", () => {
    const { input, phoneRows } = providerFromForm(
      form([
        ["type", "clinician"],
        ["name", " Dr. Kim "],
        ["specialty", "Cardiology"],
        ["placeIds", "7d1c2b3a-0000-4000-8000-000000000001"],
        ["placeIds", "7d1c2b3a-0000-4000-8000-000000000002"],
        ["placeBefore", "7d1c2b3a-0000-4000-8000-000000000001"],
        ["newPlace", "Harbor Clinic"],
        ["phoneLabel", "Office"],
        ["phoneNumber", "555 0100"],
        ["phoneLabel", ""],
        ["phoneNumber", " "],
        ["phoneLabel", "Fax"],
        ["phoneNumber", "555 0101"],
        ["email", "kim@clinic.example"],
        ["address", "1 Main St"],
        ["website", "clinic.example"],
        ["isPrimary", "on"],
      ]),
    );
    expect(input).toEqual({
      type: "clinician",
      name: " Dr. Kim ",
      specialty: "Cardiology",
      placeIds: ["7d1c2b3a-0000-4000-8000-000000000001", "7d1c2b3a-0000-4000-8000-000000000002"],
      placesBefore: ["7d1c2b3a-0000-4000-8000-000000000001"],
      newPlaces: ["Harbor Clinic"],
      phones: [
        { label: "Office", number: "555 0100" },
        { label: "Fax", number: "555 0101" },
      ],
      email: "kim@clinic.example",
      address: "1 Main St",
      website: "clinic.example",
      status: "current",
      isPrimary: true,
    });
    expect(phoneRows).toEqual([0, 2]);
    const { placeIds: _ids, placesBefore: _before, newPlaces: _names, ...content } = input;
    expect(providerContentZSchema.safeParse(content).success).toBe(true);
  });

  it("marks past, ignores places for practices and pharmacies, and defaults an unknown type", () => {
    const pharmacy = providerFromForm(
      form([
        ["type", "pharmacy"],
        ["name", "Rx"],
        ["placeIds", "7d1c2b3a-0000-4000-8000-000000000001"],
        ["newPlace", "Harbor Clinic"],
        ["past", "on"],
      ]),
    ).input;
    expect(pharmacy).toMatchObject({ type: "pharmacy", placeIds: [], newPlaces: [], status: "past" });
    expect(pharmacy.isPrimary).toBe(false);
    expect(providerFromForm(form([["type", "bogus"]])).input.type).toBe("person");
  });

  it("saves an aide at a practice, and a person by name alone", () => {
    const placeId = "7d1c2b3a-0000-4000-8000-000000000001";
    const aide = providerFromForm(
      form([
        ["type", "aide"],
        ["name", "Carla"],
        ["placeIds", placeId],
      ]),
    ).input;
    expect(aide).toMatchObject({ type: "aide", name: "Carla", placeIds: [placeId] });
    const person = providerFromForm(
      form([
        ["type", "person"],
        ["name", "Dee"],
      ]),
    ).input;
    expect(providerContentZSchema.parse(person)).toMatchObject({ type: "person", name: "Dee" });
    const place = providerFromForm(
      form([
        ["type", "place"],
        ["name", "The Tuesday club"],
      ]),
    ).input;
    expect(providerContentZSchema.parse(place)).toMatchObject({ type: "place", name: "The Tuesday club" });
  });

  it("reads hours for a place only, and leaves a specialty the form didn't show out", () => {
    const at = (type: string) =>
      providerFromForm(
        form([
          ["type", type],
          ["name", "Rx"],
          ["hours", "9 to 5"],
        ]),
      ).input;
    expect(at("pharmacy").hours).toBe("9 to 5");
    expect(at("aide").hours).toBeUndefined();
    expect("specialty" in at("pharmacy")).toBe(false);
  });

  it("keeps a phone row with only a label, so its missing number is reported", () => {
    const { input, phoneRows } = providerFromForm(
      form([
        ["phoneLabel", ""],
        ["phoneNumber", ""],
        ["phoneLabel", "Office"],
        ["phoneNumber", ""],
      ]),
    );
    expect(input.phones).toEqual([{ label: "Office", number: "" }]);
    expect(phoneRows).toEqual([1]);
  });
});

describe("issuesForRows", () => {
  it("moves phone issues onto the form's rows and leaves others alone", () => {
    expect(
      issuesForRows(
        [
          { path: "phones.0.number", message: "a" },
          { path: "phones.1", message: "b" },
          { path: "phones", message: "c" },
          { path: "name", message: "d" },
        ],
        [1, 3],
      ),
    ).toEqual([
      { path: "phones.1.number", message: "a" },
      { path: "phones.3", message: "b" },
      { path: "phones", message: "c" },
      { path: "name", message: "d" },
    ]);
  });
});
