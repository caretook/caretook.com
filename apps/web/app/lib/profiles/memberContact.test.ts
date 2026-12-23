import { describe, expect, it } from "vitest";
import { memberContactLines, memberShare } from "./memberContact";
import { parsePhones } from "./phones";

const contact = {
  phones: [
    { label: "Mobile", number: "(555) 010-1234" },
    { label: "", number: "555 010 9999 x12" },
  ],
  contactEmail: "sam@example.com",
  address: "1 Elm St\nSpringfield",
};

describe("parsePhones", () => {
  it("keeps numbers with something in them", () => {
    expect(
      parsePhones('[{"label":"Mobile","number":"555"},{"number":" "},{"label":3,"number":"1"},7]'),
    ).toEqual([
      { label: "Mobile", number: "555" },
      { label: "", number: "1" },
    ]);
  });
});

describe("memberShare", () => {
  it("reads a share row; missing values are not shared", () => {
    expect(
      memberShare({
        share_phones: '[{"label":"Mobile","number":"555"}]',
        share_email: null,
        share_address: " ",
      }),
    ).toEqual({ phones: [{ label: "Mobile", number: "555" }], email: null, address: null });
  });
  it("shares nothing without a row", () => {
    expect(memberShare({ share_phones: null, share_email: null, share_address: null })).toEqual({
      phones: null,
      email: null,
      address: null,
    });
  });
});

describe("memberContactLines", () => {
  it("lists each number with call and text, then email, then the address on one line", () => {
    const lines = memberContactLines("Sam", {
      phones: contact.phones,
      email: contact.contactEmail,
      address: contact.address,
    });
    expect(lines.map((l) => [l.field, l.action?.kind, l.text, l.caption, l.sms?.href ?? null])).toEqual([
      ["phones", "call", "(555) 010-1234", "Mobile", "sms:5550101234"],
      ["phones", "call", "555 010 9999 x12", null, "sms:5550109999"],
      ["email", "email", "sam@example.com", null, null],
      ["address", "map", "1 Elm St, Springfield", null, null],
    ]);
    expect(lines[0]?.action?.label).toBe("Call Sam, mobile");
    expect(lines[0]?.sms?.label).toBe("Text Sam, mobile");
    expect(lines[1]?.action?.href).toBe("tel:5550109999,12");
  });

  it("shows a fax with nothing to tap", () => {
    const phones = [{ label: "Fax", number: "(555) 010-2201" }];
    expect(memberContactLines("Sam", { phones, email: null, address: null })).toEqual([
      { field: "phones", action: null, text: "(555) 010-2201", caption: "Fax", sms: null },
    ]);
  });

  it("shows only what's shared", () => {
    expect(memberContactLines("Sam", { phones: null, email: null, address: null })).toEqual([]);
    expect(
      memberContactLines("Sam", { phones: null, email: "sam@example.com", address: null }).map(
        (l) => l.field,
      ),
    ).toEqual(["email"]);
  });
});
