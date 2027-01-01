import type { EmergencyMemberRow } from "~/lib/profiles/emergencyList";
import type { EmergencyContact } from "~/lib/profiles/emergencyMatches";
import type {
  EmergencyDetailsInput,
  EmergencyMedicationInput,
  EmergencyProviderInput,
  EmergencyRecipientInput,
  EmergencySection,
} from "./emergencyPrintSheet";

import { clockText } from "@caretook/data/domain";
import { serverWords } from "@caretook/data/i18n/server";
import { describe, expect, it } from "vitest";
import { activeWords } from "~/lib/i18n/useWords";
import { allergyState } from "~/lib/medications/allergies";
import { profile } from "@caretook/data/i18n";
import { conditionState } from "~/lib/profiles/conditions";
import { EMERGENCY_SECTION_ORDER, emergencySheet } from "./emergencyPrintSheet";

const ZONE = "America/Los_Angeles";
// 10:00 on Nov 18, 2026 in Los Angeles (18:00 UTC).
const NOW = new Date("2026-11-18T18:00:00Z");

const recipient: EmergencyRecipientInput = {
  name: "Edith Example",
  preferredName: "Grandma Edie",
  dateOfBirth: "1941-03-14",
  timeZone: ZONE,
  codeStatus: "dnrPolst",
  bloodType: "O+",
  primaryLanguage: "English",
  pronouns: "she/her",
  notes: "Hard of hearing on the left.",
};

const ADDRESS = "1428 Elm Street\nSpringfield, OR 97477";

const details: EmergencyDetailsInput = {
  phones: [{ label: "Home", number: "(555) 010-2231" }],
  insurance: [
    {
      id: "i2",
      rank: "secondary",
      insurer: "Example Mutual",
      planName: "Plan G",
      memberId: "EM-1",
      groupNumber: "GRP-5",
      phone: "(555) 010-3310",
    },
    {
      id: "i1",
      rank: "primary",
      insurer: "Medicare",
      planName: null,
      memberId: "1EG4",
      groupNumber: null,
      phone: null,
    },
  ],
};

const member = (
  patch: Partial<EmergencyMemberRow> & { user_id: string; name: string },
): EmergencyMemberRow => ({
  relationship: null,
  emergency_rank: null,
  is_primary_contact: 0,
  emergency_dropped_at: null,
  share_phones: null,
  contacts: null,
  ...patch,
});

const contacts: EmergencyContact[] = [
  {
    id: "o1",
    name: "Rosa Example",
    type: "neighbor",
    specialty: null,
    phones: [{ label: "", number: "(555) 010-4410" }],
    emergencyRank: 2,
    memberUserId: null,
  },
];

const members: EmergencyMemberRow[] = [
  member({
    user_id: "u1",
    name: "Dev Member",
    relationship: "Daughter",
    emergency_rank: 1,
    share_phones: JSON.stringify([{ label: "Mobile", number: "(555) 010-1001" }]),
  }),
  member({
    user_id: "u2",
    name: "Dev Caretaker",
    emergency_rank: 3,
    is_primary_contact: 1,
    share_phones: JSON.stringify([{ label: "", number: "(555) 010-1002" }]),
  }),
  member({ user_id: "u3", name: "Dev Viewer" }),
];

let n = 0;
const med = (patch: Partial<EmergencyMedicationInput> & { name: string }): EmergencyMedicationInput => ({
  id: `m${++n}`,
  strength: null,
  dose: null,
  directions: null,
  schedule: { type: "asNeeded" },
  status: "current",
  pharmacyId: null,
  ...patch,
});

const provider = (
  patch: Partial<EmergencyProviderInput> & { id: string; name: string },
): EmergencyProviderInput => ({
  type: "clinician",
  specialty: null,
  phones: [],
  isPrimary: false,
  status: "current",
  ...patch,
});

const medications = [
  med({
    name: "Metformin",
    strength: "500 mg",
    dose: "1 tablet",
    schedule: { type: "scheduled", slots: [{ time: "08:00" }, { time: "20:00" }] },
    pharmacyId: "ph1",
  }),
  med({ name: "Acetaminophen", strength: "500 mg", schedule: { type: "asNeeded", maxPerDay: 4 } }),
  med({ name: "Amoxicillin", status: "completed" }),
  med({ name: "Oxybutynin", status: "discontinued" }),
  med({ name: "Aspirin", deletedAt: "2026-11-01T00:00:00Z" }),
];

const providers = [
  provider({
    id: "p1",
    name: "Dr. Elena Alvarez",
    specialty: "Primary care",
    isPrimary: true,
    phones: [
      { label: "Office", number: "  " },
      { label: "Office", number: "(555) 010-2200" },
    ],
  }),
  provider({ id: "p2", name: "Westside Family Medicine", type: "practice", isPrimary: true }),
  provider({ id: "p3", name: "Dr. Samuel Patel", specialty: "Cardiology" }),
  provider({ id: "p4", name: "Dr. Gone", isPrimary: true, deletedAt: "2026-11-01T00:00:00Z" }),
  provider({ id: "p5", name: "Dr. Past", isPrimary: true, status: "past" }),
  provider({
    id: "ph1",
    name: "Cornerstone Pharmacy",
    type: "pharmacy",
    phones: [{ label: "", number: "(555) 010-4400" }],
  }),
  provider({ id: "ph2", name: "Unused Pharmacy", type: "pharmacy" }),
];

const full = (over: Partial<Parameters<typeof emergencySheet>[0]> = {}) =>
  emergencySheet({
    recipient,
    details,
    address: ADDRESS,
    members,
    contacts,
    medications,
    providers,
    allergies: allergyState(
      [
        { id: "a1", substance: "Sulfa", reaction: "rash", severity: "mild" },
        { id: "a2", substance: "Penicillin", reaction: "hives", severity: "severe" },
      ],
      null,
    ),
    conditions: conditionState(
      [
        { id: "c1", name: "Asthma", status: "active", sinceYear: null, sinceMonth: null, note: null },
        {
          id: "c2",
          name: "Hip fracture",
          status: "resolved",
          sinceYear: 2019,
          sinceMonth: 3,
          note: null,
        },
        {
          id: "c3",
          name: "Type 2 diabetes",
          status: "active",
          sinceYear: 2015,
          sinceMonth: null,
          note: "diet-controlled",
        },
      ],
      null,
    ),
    now: NOW,
    locale: "en-US",
    ...over,
  });

const section = <K extends EmergencySection["id"]>(sheet: ReturnType<typeof full>, id: K) =>
  sheet.sections.find((s): s is Extract<EmergencySection, { id: K }> => s.id === id);

const EMPTY_DETAILS: EmergencyDetailsInput = {
  phones: [],
  insurance: [],
};

describe("emergencySheet", () => {
  it("puts every section in order", () => {
    expect(full().sections.map((s) => s.id)).toEqual(EMERGENCY_SECTION_ORDER);
    expect(EMERGENCY_SECTION_ORDER).toEqual([
      "basics",
      "note",
      "contact",
      "insurance",
      "emergency",
      "medications",
      "allergies",
      "conditions",
      "careTeam",
    ]);
  });

  it("names the recipient, with the birthday, the age and the day printed in the recipient's zone", () => {
    expect(full().recipient).toEqual({
      name: "Edith Example (Grandma Edie)",
      born: "March 14, 1941",
      age: "Age 85",
    });
    expect(full().printedOn).toBe("Nov 18, 2026");
  });

  it("counts the age and the date on the recipient's day, not the device's", () => {
    // 07:30 UTC on Mar 14, 2027 is still Mar 13 in Los Angeles, already Mar 14 in Tokyo.
    const now = new Date("2027-03-14T07:30:00Z");
    const at = (timeZone: string) =>
      emergencySheet({
        recipient: { ...recipient, timeZone },
        details: EMPTY_DETAILS,
        address: null,
        members: [],
        medications: [],
        providers: [],
        now,
        locale: "en-US",
      });
    expect(at(ZONE).recipient.age).toBe("Age 85");
    expect(at(ZONE).printedOn).toBe("Mar 13, 2027");
    expect(at("Asia/Tokyo").recipient.age).toBe("Age 86");
    expect(at("Asia/Tokyo").printedOn).toBe("Mar 14, 2027");
  });

  it("shows the basics with code status first, and the note", () => {
    const sheet = full();
    expect(section(sheet, "basics")?.lines.map((l) => [l.label, l.value])).toEqual([
      ["Code status", "DNR/POLST"],
      ["Blood type", "O+"],
      ["Primary language", "English"],
      ["Pronouns", "she/her"],
    ]);
    expect(section(sheet, "note")?.text).toBe("Hard of hearing on the left.");
  });

  it("lists the address and phones, and insurance by rank", () => {
    const sheet = full();
    expect(section(sheet, "contact")).toMatchObject({
      address: ADDRESS,
      phones: [{ label: "Home", number: "(555) 010-2231" }],
    });
    expect(section(sheet, "insurance")?.plans).toEqual([
      { id: "i1", rank: "Primary", title: "Medicare", memberId: "1EG4", groupNumber: null, phone: null },
      {
        id: "i2",
        rank: "Secondary",
        title: "Example Mutual · Plan G",
        memberId: "EM-1",
        groupNumber: "GRP-5",
        phone: "(555) 010-3310",
      },
    ]);
  });

  it("lists emergency contacts in the one order across members and saved people, the primary marked, and no one again in the care team", () => {
    const contacts = section(full(), "emergency")!.contacts;
    expect(contacts.map((c) => [c.position, c.name, c.isPrimary])).toEqual([
      [1, "Dev Member", false],
      [2, "Rosa Example", false],
      [3, "Dev Caretaker", true],
    ]);
    expect(contacts[0]).toMatchObject({
      relationship: "Daughter",
      phones: [{ label: "Mobile", number: "(555) 010-1001" }],
    });
    expect(contacts[1]!.phones).toEqual([{ label: null, number: "(555) 010-4410" }]);
    expect(contacts[1]!.relationship).toBe("Neighbor");
    const rosa = { id: "o1", type: "neighbor" as const, name: "Rosa Example", phones: [], isPrimary: true };
    const team = (id: string) =>
      section(full({ providers: [{ ...rosa, id, status: "current" }] }), "careTeam")?.providers.map(
        (p) => p.id,
      );
    expect(team("o1")).toBeUndefined();
    expect(team("o2")).toEqual(["o2"]);
    // Not on the list: a member with no place.
    expect(contacts.map((c) => c.name)).not.toContain("Dev Viewer");
  });

  it("keeps in the care team someone with a place but no phone, whom the list leaves out, and drops one listed as the member they are", () => {
    const [rosa] = contacts;
    const patel = provider({ id: "o1", name: "Dr. Patel", isPrimary: true });
    const team = (input: Parameters<typeof full>[0]) =>
      section(full({ providers: [patel], ...input }), "careTeam")?.providers.map((p) => p.id);
    expect(team({ contacts: [{ ...rosa!, phones: [] }] })).toEqual(["o1"]);
    const linked = JSON.stringify([{ id: "o1", name: "Dr. Patel", type: "clinician" }]);
    const [first, ...rest] = members;
    expect(team({ contacts: [], members: [{ ...first!, contacts: linked }, ...rest] })).toBeUndefined();
  });

  it("lists current medications only, by name, with dose and schedule", () => {
    expect(section(full(), "medications")?.medications.map((m) => [m.title, m.howTaken])).toEqual([
      ["Acetaminophen 500 mg", "As needed, up to 4 in 24 hours"],
      [
        "Metformin 500 mg",
        `1 tablet · ${clockText("08:00", activeWords())} and ${clockText("20:00", activeWords())}`,
      ],
    ]);
  });

  it("names the passes a schedule uses, as the medication screens do", () => {
    const passes = [
      { id: "pe", name: "Evening", time: "20:00", sortOrder: 2 },
      { id: "pm", name: "Morning", time: "08:00", sortOrder: 1 },
    ];
    const metformin = med({
      name: "Metformin",
      strength: "500 mg",
      dose: "1 tablet",
      schedule: { type: "scheduled", slots: [{ passId: "pe" }, { passId: "pm", amount: "2 tablets" }] },
    });
    const sheet = emergencySheet({
      recipient,
      details,
      address: ADDRESS,
      members,
      medications: [metformin],
      providers,
      passes,
      now: NOW,
    });
    expect(section(sheet, "medications")?.medications.map((m) => m.howTaken)).toEqual([
      "1 tablet · Morning (2 tablets) and Evening",
    ]);
  });

  it("lists the active conditions, most recent first, after the allergies; past ones stay off", () => {
    expect(section(full(), "conditions")).toEqual({
      id: "conditions",
      title: "Conditions",
      conditions: [
        { id: "c3", text: "Type 2 diabetes (since 2015; diet-controlled)" },
        { id: "c1", text: "Asthma" },
      ],
      empty: null,
    });
  });

  it("says No known conditions when recorded, and leaves the section out when not recorded, absent or all past", () => {
    const sheet = (conditions?: ReturnType<typeof conditionState> | null) =>
      emergencySheet({
        recipient,
        details,
        address: ADDRESS,
        members,
        medications,
        providers,
        conditions,
        now: NOW,
      });
    expect(section(sheet(conditionState([], "2026-11-01 10:00:00")), "conditions")).toMatchObject({
      conditions: [],
      empty: "No known conditions",
    });
    expect(section(sheet(conditionState([], null)), "conditions")).toBeUndefined();
    expect(section(sheet(), "conditions")).toBeUndefined();
    expect(section(sheet(null), "conditions")).toBeUndefined();
    const past = conditionState(
      [{ id: "c2", name: "Hip fracture", status: "resolved", sinceYear: 2019, sinceMonth: 3, note: null }],
      null,
    );
    expect(section(sheet(past), "conditions")).toBeUndefined();
  });

  it("lists the allergies on file most severe first, says when there are none, and leaves them out without a recipient", () => {
    expect(section(full(), "allergies")).toMatchObject({
      allergies: [
        { id: "a2", text: "Penicillin (hives, severe)", severe: true },
        { id: "a1", text: "Sulfa (rash, mild)", severe: false },
      ],
      empty: null,
    });
    const sheet = (allergies?: ReturnType<typeof allergyState> | null) =>
      emergencySheet({
        recipient,
        details,
        address: ADDRESS,
        members,
        medications,
        providers,
        allergies,
        now: NOW,
      });
    expect(section(sheet(allergyState([], "2026-11-01 10:00:00")), "allergies")).toMatchObject({
      allergies: [],
      empty: "No known allergies",
    });
    expect(section(sheet(allergyState([], null)), "allergies")).toMatchObject({
      allergies: [],
      empty: "Allergies not recorded",
    });
    expect(section(sheet(), "allergies")).toBeUndefined();
    expect(section(sheet(null), "allergies")).toBeUndefined();
  });

  it("lists the primary providers and the pharmacy current medications are filled at, with a phone each", () => {
    expect(section(full(), "careTeam")?.providers).toEqual([
      {
        id: "p1",
        name: "Dr. Elena Alvarez",
        role: "Primary care",
        phone: { label: "Office", number: "(555) 010-2200" },
      },
      { id: "p2", name: "Westside Family Medicine", role: "Practice", phone: null },
      {
        id: "ph1",
        name: "Cornerstone Pharmacy",
        role: "Pharmacy",
        phone: { label: null, number: "(555) 010-4400" },
      },
    ]);
  });

  it("prefers a primary pharmacy over the medications' pharmacies", () => {
    const sheet = emergencySheet({
      recipient,
      details,
      address: ADDRESS,
      members,
      medications,
      providers: [
        ...providers,
        provider({ id: "ph3", name: "Main Street Pharmacy", type: "pharmacy", isPrimary: true }),
      ],
      now: NOW,
    });
    expect(section(sheet, "careTeam")?.providers.map((p) => p.name)).toEqual([
      "Dr. Elena Alvarez",
      "Westside Family Medicine",
      "Main Street Pharmacy",
    ]);
  });

  it("prints the given address over the phones, and no contact section without an address or phones", () => {
    const base = { recipient, members: [], medications: [], providers: [], now: NOW };
    const only = emergencySheet({ ...base, details: EMPTY_DETAILS, address: "Springfield, OR" });
    expect(section(only, "contact")).toMatchObject({ address: "Springfield, OR", phones: [] });
    const none = emergencySheet({ ...base, details: EMPTY_DETAILS, address: null });
    expect(section(none, "contact")).toBeUndefined();
  });

  it("leaves out every empty section, so a half-filled profile prints clean", () => {
    const sheet = emergencySheet({
      recipient: {
        ...recipient,
        preferredName: null,
        dateOfBirth: null,
        codeStatus: null,
        bloodType: null,
        primaryLanguage: " ",
        pronouns: null,
        notes: "  ",
      },
      details: EMPTY_DETAILS,
      address: null,
      members: [member({ user_id: "u3", name: "Dev Viewer" })],
      medications: [med({ name: "Amoxicillin", status: "completed" })],
      providers: [provider({ id: "p3", name: "Dr. Samuel Patel" })],
      now: NOW,
    });
    expect(sheet.sections).toEqual([]);
    expect(sheet.recipient).toEqual({ name: "Edith Example", born: null, age: null });
  });

  it("keeps only the sections that have something: a note and one medication", () => {
    const sheet = emergencySheet({
      recipient: { ...recipient, codeStatus: null, bloodType: null, primaryLanguage: null, pronouns: null },
      details: EMPTY_DETAILS,
      address: null,
      members: [],
      medications: [med({ name: "Lisinopril", strength: "10 mg" })],
      providers: [],
      now: NOW,
    });
    expect(sheet.sections.map((s) => s.id)).toEqual(["note", "medications"]);
  });

  it("says what a liquid's amount is in", () => {
    const ingredients = { per: "5 mL", lines: [{ strength: "250 mg" }] };
    const sheet = full({ medications: [med({ name: "Amoxicillin", ingredients })] });
    expect(section(sheet, "medications")?.medications.map((m) => m.title)).toEqual([
      "Amoxicillin 250 mg/5 mL",
    ]);
  });
});

describe("emergencySheet in Spanish", () => {
  const words = serverWords("es");
  const sheet = (conditions: ReturnType<typeof conditionState>, allergies: ReturnType<typeof allergyState>) =>
    emergencySheet({
      recipient,
      details,
      address: ADDRESS,
      members,
      medications,
      providers,
      conditions,
      allergies,
      now: NOW,
      words,
    });

  it("writes the code status, the titles and the care team in Spanish", () => {
    const es = sheet(conditionState([], "2026-11-01 10:00:00"), allergyState([], null));
    expect(section(es, "basics")?.lines[0]).toMatchObject({
      id: "codeStatus",
      value: "No reanimar (DNR/POLST)",
    });
    expect(section(es, "careTeam")?.providers.map((p) => p.role)).toEqual([
      "Primary care",
      "Consultorio",
      "Farmacia",
    ]);
    expect(section(es, "insurance")?.plans[0]?.rank).toBe("Principal");
    expect(es.sections.map((s) => s.title)).not.toContain("Conditions");
  });

  it("keeps 'no known' and 'not recorded' as two different lines, for conditions and allergies", () => {
    const none = sheet(conditionState([], "2026-11-01 10:00:00"), allergyState([], "2026-11-01 10:00:00"));
    const unrecorded = sheet(conditionState([], null), allergyState([], null));
    expect(section(none, "conditions")?.empty).toBe("Sin afecciones conocidas");
    expect(section(none, "allergies")?.empty).toBe("Sin alergias conocidas");
    expect(section(unrecorded, "conditions")).toBeUndefined();
    expect(section(unrecorded, "allergies")?.empty).toBe("Alergias sin registrar");
    expect(section(none, "allergies")?.empty).not.toBe(section(unrecorded, "allergies")?.empty);
    expect(words.of(profile)("conditions.none")).not.toBe(words.of(profile)("conditions.notRecorded"));
  });
});
