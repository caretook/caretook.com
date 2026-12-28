import { describe, expect, it } from "vitest";
import {
  findPharmacy,
  findPrescriber,
  fitsContact,
  isContactOf,
  isOneContact,
  type LabelContact,
} from "./labelContacts";

const rows = (...texts: string[]) => texts.map((text) => ({ text }));
const person = (name: string): LabelContact => ({ name, pharmacy: false });
const shop = (name: string): LabelContact => ({ name, pharmacy: true });

describe("who prescribed it", () => {
  it.each([
    ["PRESCRIBER: DR. A. PLACEHOLDER", "DR. A. PLACEHOLDER"],
    ["Prescribed by A. Placeholder, MD", "A. Placeholder"],
    ["PRSCBR: A PLACEHOLDER", "A PLACEHOLDER"],
    ["Dr. Avery Placeholder  555-0142", "Dr. Avery Placeholder"],
    ["MD: PLACEHOLDER, AVERY", "PLACEHOLDER, AVERY"],
    // The label's word cut short, and garbled by the camera.
    ["PRESCRIB. A PLACEHOLDER", "A PLACEHOLDER"],
    ["PRESCRIBOR: A PLACEHOLDER", "A PLACEHOLDER"],
    ["PRSCBB A PLACEHOLDER QTY 30", "A PLACEHOLDER"],
    ["Prescriptor: Luz Ejemplo", "Luz Ejemplo"],
    ["RECETADO POR DRA. LUZ EJEMPLO", "DRA. LUZ EJEMPLO"],
  ])("reads %s", (row, value) => {
    expect(findPrescriber(rows("LISINOPRIL 10 MG TABLET", row), [])).toEqual({ value, from: [row] });
  });

  it("takes the name a narrow label prints under its heading", () => {
    expect(findPrescriber(rows("PRESCRIBED BY:", "A. PLACEHOLDER", "QTY: 30"), [])).toEqual({
      value: "A. PLACEHOLDER",
      from: ["PRESCRIBED BY:", "A. PLACEHOLDER"],
    });
  });

  it("finds one of the group's own with no word before the name, a letter off, and never by surname alone", () => {
    const contacts = [person("Dr. Avery Placeholder")];
    expect(findPrescriber(rows("RX 6104427", "A PLACEHOLDEP MD"), contacts)).toEqual({
      value: "Dr. Avery Placeholder",
      from: ["A PLACEHOLDEP MD"],
    });
    expect(findPrescriber(rows("PLACEHOLDER, MORGAN"), contacts)).toBeNull();
    expect(findPrescriber(rows("PATIENT: AVERY PLACEHOLDER"), contacts)).toBeNull();
  });

  it.each([
    "ASK YOUR DOCTOR OR PHARMACIST",
    "DOCTOR OR PHARMACIST BEFORE USE",
    "Patient: Dr. Avery Placeholder",
    "PHARMACIST: A PLACEHOLDER",
    "RPH A PLACEHOLDER",
    "TAKE 1 TABLET BY MOUTH ONCE DAILY",
    "TOME 1 TABLETA POR LA BOCA CADA DIA",
    "PRESCRIPTION LABEL",
    "DR 20 MG CAPSULE",
    "DR CAPSULE",
    "PREGUNTE A SU MEDICO",
    "DR. AUTH REQUIRED",
    "PRESCRIBER INFORMATION",
  ])("finds nobody in %s", (row) => {
    expect(findPrescriber(rows(row), [])).toBeNull();
  });
});

describe("which pharmacy filled it", () => {
  it.each([
    ["CVS/pharmacy #1234", "CVS"],
    ["WEGMANZ 12 SAMPLE LANE", "Wegmans"],
    ["R1TE AID PHARMACY", null],
    ["RITEAID PHARMACY", "Rite Aid"],
    ["MAPLE EXAMPLE PHARMACY 555-0142", "MAPLE EXAMPLE PHARMACY"],
    ["MAPLE EXAMPLE PHARNACY", "MAPLE EXAMPLE PHARNACY"],
    ["FARMACIA EL EJEMPLO", "FARMACIA EL EJEMPLO"],
  ])("reads %s", (row, value) => {
    const found = findPharmacy(rows("LISINOPRIL 10 MG TABLET", row), []);
    if (value === null) expect(found?.value).not.toBe("Rite Aid");
    else expect(found).toEqual({ value, from: [row] });
  });

  it("finds the group's own by its own words, a letter off, and a name printed over the word", () => {
    expect(findPharmacy(rows("BRASSW00D CORNER"), [shop("Brasswood Corner Pharmacy")])?.value).toBe(
      "Brasswood Corner Pharmacy",
    );
    expect(findPharmacy(rows("MAPLE EXAMPLE", "PHARMACY"), [])).toEqual({
      value: "MAPLE EXAMPLE PHARMACY",
      from: ["MAPLE EXAMPLE", "PHARMACY"],
    });
  });

  it.each([
    "CALL YOUR PHARMACY FOR REFILLS",
    "PHARMACIST: A WEGMANS",
    "PATIENT: C COSTCO",
    "OUTPATIENT PHARMACY",
    "MAPLE EXAMPLE PHARMACEUTICALS",
    "PHARMACY ADVICE",
    "TAKE 1 TABLET BY MOUTH",
    "KEEP OUT OF PUBLIC REACH",
    "LLAME A SU FARMACIA",
  ])("finds none in %s", (row) => {
    expect(findPharmacy(rows(row), [])).toBeNull();
  });
});

it("fits a contact by surname and first letter, a shop by its own words", () => {
  const [anita, arun] = [person("Dr. Anita Example"), person("Morgan Example")];
  expect([anita, arun].map((one) => fitsContact("DR A EXAMPLE", one))).toEqual([true, false]);
  expect(fitsContact("EXAMPLE, ANITA", anita)).toBe(true);
  expect(fitsContact("EXAMPLE", arun)).toBe(true);
  expect(fitsContact("Wegmans", shop("Wegmans on Main"))).toBe(true);
  expect(fitsContact("MAPLE EXAMPLE PHARMACY", shop("Maple Example"))).toBe(true);
  expect(fitsContact("CVS", shop("Maple Example"))).toBe(false);
});

it("links a contact unasked only where both whole first names are the same", () => {
  const jane = person("Jane Example");
  expect(
    ["DR J EXAMPLE", "EXAMPLE, JANE", "Dr. Jane Example, MD", "Example"].map((said) =>
      isContactOf(said, jane),
    ),
  ).toEqual([true, true, true, true]);
  expect(isContactOf("Jane Example", person("J. Example"))).toBe(true);
  expect(isContactOf("José Example", person("Jose Example"))).toBe(true);
  // A look the question still offers.
  for (const [said, name] of [
    ["Jane Example", "John Example"],
    ["Andrea Example", "Andrew Example"],
  ] as const)
    expect([fitsContact(said, person(name)), isContactOf(said, person(name))]).toEqual([true, false]);
  expect(isContactOf("K Example", jane)).toBe(false);
  expect(isContactOf("CVS", shop("CVS Pharmacy"))).toBe(true);
});

it.each([
  ["John Brian Example", "John Alan Example", false],
  ["John B Example", "John Alan Example", false],
  ["John A Example", "John Alan Example", true],
  ["John Example", "John Alan Example", true],
  ["John Alan Example", "John Example", true],
  ["EXAMPLE, JOHN B", "John Alan Example", false],
  ["EXAMPLE, JOHN A", "John Alan Example", true],
  ["John Example", "Example, John A", true],
  ["John Example Jr", "John Example Sr", false],
  ["John Example, Jr., MD", "John Example Jr", true],
  ["John Example", "John Example Jr", true],
  ["James Smith", "S. James", false],
  ["JAMES, S", "S. James", true],
  ["JAMES SMITH", "Dr. James", false],
  ["JANE SMITH, PA", "Jane Smith", true],
  ["JANE SMITH PA", "Jane Smith", true],
  ["JANE SMITH MBBS", "Jane Smith", true],
  ["JANE SMITH Md", "Jane Smith", true],
  ["JANE SMITH, FNP-C", "Jane Smith", true],
  ["JANE SMITH FNP-BC", "Jane Smith", true],
  ["JANE SMITH M D", "Jane Smith", true],
  ["JANE SMITH, MD, FACP", "Jane Smith", true],
  ["JANE SMITH MD PHD", "Jane Smith", true],
  ["JANE SMITH NPI 123", "Jane Smith", true],
  ["SMITH, JANE PA", "Jane Smith", true],
  ["JAMES SMITH, PA", "Dr. James", false],
  ["John Alan Do", "John Alan", false],
  ["Anh T Do", "Anh T Do", true],
  ["Anh T Do, MD", "Anh T Do", true],
  ["JOHN SMITH DO", "John Smith", true],
  ["James Martin Smith", "Dr. Martin", false],
  ["James Martin Smith", "James Martin", false],
  ["James A Smith", "A. James", false],
  ["SMITH J", "J. Smith", false],
  ["SMITH JANE", "Jane Smith", false],
])("links %s with %s unasked: %s", (said, name, is) => {
  expect(isContactOf(said, person(name))).toBe(is);
});

it("tells a contact entered twice from two of a surname, or two shops of a chain", () => {
  const same = (a: LabelContact, b: LabelContact) => isOneContact(a, b);
  expect(same(person("John Alan Example"), person("John Brian Example"))).toBe(false);
  expect(same(person("John Alan Example"), person("John A. Example"))).toBe(true);
  expect(same(person("John Alan Example"), person("John Example"))).toBe(true);
  expect(same(person("John Example"), person("Example, John"))).toBe(true);
  expect(same(person("John Example"), person("John Example Jr"))).toBe(false);
  expect(same(person("John Alan Do"), person("John Alan"))).toBe(false);
  expect(same(person("Dr. Jane Example"), person("J Example, MD"))).toBe(true);
  expect(same(person("Jane Example"), person("John Example"))).toBe(false);
  expect(same(person("Jane Example"), person("Jane Exemple"))).toBe(false);
  expect(same(shop("CVS"), shop("CVS Pharmacy"))).toBe(true);
  expect(same(shop("CVS Main"), shop("CVS Elm"))).toBe(false);
  expect(same(shop("Pharmacy"), shop("The Pharmacy"))).toBe(false);
});
