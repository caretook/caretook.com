import { describe, expect, it } from "vitest";
import { DETAILS_FIELD, detailsFromForm, memberDetails, sameDetails } from "./memberDetails";

const OPENED = memberDetails({
  relationship: "Son",
  contact_phones: '[{"label":"Mobile","number":"555 010 1001"}]',
  contact_email: null,
  contact_address: "1 Example Way",
  contacts: "[]",
});

/** The sheet as it opened, with `typed` changed. */
const form = (typed: Record<string, string> = {}) => {
  const data = new FormData();
  const values = {
    [DETAILS_FIELD.before]: JSON.stringify(OPENED),
    phoneLabel: "Mobile",
    phoneNumber: "555 010 1001",
    relationship: "Son",
    email: "",
    address: "1 Example Way",
    ...typed,
  };
  for (const [name, value] of Object.entries(values)) data.append(name, value);
  return data;
};

describe("detailsFromForm", () => {
  it("sends only what changed", () => {
    expect(detailsFromForm(form()).input).toEqual({});
    expect(detailsFromForm(form({ relationship: "Nephew" })).input).toEqual({ relationship: "Nephew" });
    expect(detailsFromForm(form({ phoneNumber: "555 010 2002" })).input).toEqual({
      phones: [{ label: "Mobile", number: "555 010 2002" }],
    });
  });

  it("sends an emptied detail as empty", () => {
    expect(detailsFromForm(form({ phoneNumber: "", phoneLabel: "", address: "" })).input).toEqual({
      phones: [],
      address: "",
    });
  });
});

describe("sameDetails", () => {
  it("compares what's saved, not how a blank is written", () => {
    expect(sameDetails(OPENED, { ...OPENED, email: "" })).toBe(true);
    expect(sameDetails(OPENED, { ...OPENED, phones: [] })).toBe(false);
    expect(sameDetails(OPENED, { ...OPENED, relationship: "Nephew" })).toBe(false);
  });
});
