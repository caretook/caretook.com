import type { ScannedMedication } from "@caretook/data/domain";
import type { PickableProvider } from "../providers/providerPicker";
import type { ScanFill } from "./scanFill";

import { describe, expect, it } from "vitest";
import { fillFromScan, readAnything, scannedProvider, suggestProvider } from "./scanFill";

const NOTHING: ScannedMedication = {
  name: "",
  nameRead: null,
  strength: null,
  form: null,
  directions: null,
  quantity: null,
  refillsLeft: null,
  rxNumber: null,
  lastFilledOn: null,
  type: null,
  schedule: null,
  prescriberName: null,
  pharmacyName: null,
};

it("a scan that read nothing is no reading, whatever lists it carries", () => {
  expect(readAnything(NOTHING)).toBe(false);
  expect(readAnything({ ...NOTHING, doubt: [] })).toBe(false);
  expect(readAnything({ ...NOTHING, strength: "10 mg", doubt: ["strength"] })).toBe(true);
});
const contact = (
  id: string,
  name: string,
  type: PickableProvider["type"],
  deletedAt: string | null = null,
) => ({
  id,
  name,
  type,
  specialty: null,
  placeIds: [],
  status: "current" as const,
  isPrimary: false,
  deletedAt,
});
const CONTACTS = [
  contact("ana", "Ana Sample", "clinician"),
  contact("elm", "Elm Street Pharmacy", "pharmacy"),
];

const fill = (
  scan: Partial<ScannedMedication>,
  posted: Record<string, string> = {},
  { before = {}, touched = {} }: { before?: ScanFill; touched?: { type?: boolean; schedule?: boolean } } = {},
) => {
  const form = new FormData();
  for (const [name, value] of Object.entries(posted)) form.set(name, value);
  return fillFromScan({
    scan: { ...NOTHING, ...scan },
    posted: form,
    before,
    touched: { type: false, schedule: false, ...touched },
    providers: CONTACTS,
    turn: Object.keys(before).length ? 2 : 1,
  });
};

describe("fillFromScan", () => {
  it("fills what's empty and leaves what the person typed", () => {
    const next = fill({ name: "Lisinopril", strength: "10 mg", refillsLeft: 0 }, { strength: "20 mg" });
    expect(next.name).toEqual({ value: "Lisinopril", scan: 1 });
    expect(next.strength).toBeUndefined();
    expect(next.refillsLeft?.value).toBe("0");
  });

  it("marks what the scan had in doubt, and directions always", () => {
    const next = fill({
      name: "Lisinopril",
      quantity: "30",
      directions: "Take 1 tablet",
      doubt: ["quantity"],
    });
    expect(next.quantity).toEqual({ value: "30", scan: 1, doubt: true });
    expect(next.directions).toEqual({ value: "Take 1 tablet", scan: 1, doubt: true });
    expect(next.name).toEqual({ value: "Lisinopril", scan: 1 });
  });

  it("puts a second label in the first one's place, and keeps what was corrected since", () => {
    const before = fill({ name: "Lisinopril", strength: "10 mg", rxNumber: "7000001" });
    const posted = { name: "Lisinopril", strength: "15 mg", rxNumber: "7000001" };
    const next = fill({ name: "Metformin", strength: "500 mg" }, posted, { before });
    expect(next.name?.value).toBe("Metformin");
    expect(next.strength).toEqual(before.strength);
    // Not left beside another medicine's name.
    expect(next.rxNumber).toEqual({ value: "", scan: 2 });
  });

  it("leaves out what is too long, never cut", () => {
    expect(fill({ directions: "take ".repeat(300) }).directions).toBeUndefined();
    expect(fill({ refillsLeft: 1000 }).refillsLeft).toBeUndefined();
  });

  it("fills a name on no list as read, its nearest offered; never beside a name the person typed", () => {
    const nameRead = { text: "LISINOPRXXX", nearest: ["Lisinopril"] };
    expect(fill({ nameRead }).name?.value).toBe("LISINOPRXXX");
    expect(fill({ nameRead }).nameRead).toEqual(nameRead);
    const typed = fill({ nameRead }, { name: "Lisinopril" });
    expect(typed.name).toBeUndefined();
    expect(typed.nameRead).toBeNull();
  });

  it("leaves the box empty for what is no name of its own, for the form to show as read", () => {
    const nameRead = { text: "SUCCINATE ER", nearest: [] };
    expect(fill({ nameRead }).name).toBeUndefined();
    expect(fill({ nameRead }).nameRead).toEqual(nameRead);
  });

  it("proposes the schedule of the directions it read, else unknown; never over the person's", () => {
    const schedule = { type: "asNeeded" as const };
    expect(fill({ directions: "TAKE 1 AS NEEDED", schedule }).schedule).toMatchObject({
      value: schedule,
      proposed: true,
    });
    expect(fill({ directions: "USE AS DIRECTED" }).schedule).toMatchObject({
      value: { type: "unknown" },
      proposed: false,
    });
    expect(fill({ schedule }, { directions: "Every other day" }).schedule).toBeUndefined();
    expect(fill({ schedule }, {}, { touched: { schedule: true } }).schedule).toBeUndefined();
  });

  it("sets the type a label or box says, unless the person chose one", () => {
    expect(fill({ type: "otc" }).type?.value).toBe("otc");
    expect(fill({ type: "otc" }, {}, { touched: { type: true } }).type).toBeUndefined();
  });

  it("a later scan that says no type takes the earlier scan's guess away, never the person's own choice", () => {
    const first = fill({ type: "otc" });
    expect(fill({ strength: "5 mg" }, {}, { before: first }).type).toBeUndefined();
    expect(fill({ type: "supplement" }, {}, { before: first }).type?.value).toBe("supplement");
    // The person chose: the fill keeps what it had, and the form its choice.
    expect(fill({ strength: "5 mg" }, {}, { before: first, touched: { type: true } }).type).toEqual(
      first.type,
    );
    // No scan says one: the fill has none, so the form starts on no type.
    expect(fill({ strength: "5 mg" }).type).toBeUndefined();
  });

  it("picks the contact there is, offers a new one, and leaves a chosen one", () => {
    const next = fill({ prescriberName: "Dr. Ana Sample, MD", pharmacyName: "Maple Example Pharmacy" });
    expect(next.prescriber?.value).toEqual({ id: "ana", newName: "" });
    expect(next.pharmacy?.value).toEqual({ id: null, newName: "Maple Example Pharmacy" });
    expect(fill({ prescriberName: "Ben Sample" }, { prescriberId: "other" }).prescriber).toBeUndefined();
  });

  it("marks a prescriber and a pharmacy the scan had in doubt, and neither when it had none", () => {
    const names = { prescriberName: "Dr. Ana Sample, MD", pharmacyName: "Maple Example Pharmacy" };
    const next = fill({ ...names, doubt: ["prescriberName", "pharmacyName"] });
    expect(next.prescriber).toEqual({ value: { id: "ana", newName: "" }, scan: 1, doubt: true });
    expect(next.pharmacy).toMatchObject({ doubt: true });
    const sure = fill({ ...names, doubt: ["rxNumber"] });
    expect(sure.prescriber).toEqual({ value: { id: "ana", newName: "" }, scan: 1 });
    expect(sure.pharmacy).toEqual({ value: { id: null, newName: "Maple Example Pharmacy" }, scan: 1 });
  });
});

it("suggests no contact of the wrong kind, a removed one, or one of two alike", () => {
  expect(suggestProvider(CONTACTS, "pharmacy", "Ana Sample").id).toBeNull();
  expect(
    suggestProvider([contact("x", "Ana Sample", "clinician", "2026-01-01")], "prescriber", "Ana Sample"),
  ).toEqual({
    id: null,
    newName: "Ana Sample",
  });
  const twins = [contact("1", "Ana Sample", "clinician"), contact("2", "Dr. Ana Sample", "clinician")];
  expect(suggestProvider(twins, "prescriber", "Ana Sample")).toEqual({ id: null, newName: "" });
});

it("no refills left is a reading: a 0 fills the form's field", () => {
  expect(readAnything({ ...NOTHING, refillsLeft: 0 })).toBe(true);
  expect(fill({ refillsLeft: 0 }).refillsLeft).toMatchObject({ value: "0" });
});

it("a contact picked for a scan's name stands over the one of that name, and a new one is new", () => {
  const all = [
    contact("one", "Maple Example Pharmacy", "pharmacy"),
    contact("two", "Maple Example Pharmacy", "pharmacy"),
  ];
  const scan = { prescriberName: null, pharmacyName: "Maple Example Pharmacy" };
  expect(scannedProvider(all, "pharmacy", scan)).toEqual({ id: null, newName: "" });
  expect(scannedProvider(all, "pharmacy", { ...scan, picked: { pharmacy: "two" } })).toEqual({
    id: "two",
    newName: "",
  });
  expect(scannedProvider(all, "pharmacy", { ...scan, picked: { pharmacy: "" } })).toEqual({
    id: null,
    newName: "Maple Example Pharmacy",
  });
});
