import type { FixturePage } from "./pages.fixture";
import type { ScanLine } from "./scanText";

import { describe, expect, it } from "vitest";
import { providerPhoneZSchema } from "../../db/schema/providers/provider";
import { contactsTarget, weighContacts } from "./contactsTarget";
import { SCAN_LABELS } from "./labels.fixture";
import { at, CONTACT_PAGES, MEDICATION_PAGES, OTHER_PAGES, typed } from "./pages.fixture";
import { level } from "./scanText";

const target = contactsTarget();
/** As the phone hands a still over: turned level (`textCapture.ts`). */
const rowsOf = (lines: readonly ScanLine[]) => target.readRows({ lines: level(lines), barcodes: [] });
const asRead = (lines: readonly ScanLine[]) =>
  rowsOf(lines).map(({ reading, doubt }) => ({ values: reading.values, doubt: doubt ?? null }));
const asRight = ({ rows }: FixturePage) =>
  rows.map(({ values, doubt }) => ({ values, doubt: doubt ?? null }));
const one = (...lines: string[]) => asRead(typed(...lines));

describe("contactsTarget", () => {
  it.each(CONTACT_PAGES.map((page) => [page.id, page] as const))("reads page %s", (_, page) => {
    expect(asRead(page.lines)).toEqual(asRight(page));
  });

  it.each(CONTACT_PAGES.map((page) => [page.id, page] as const))(
    "reads neither the patient nor a fax from page %s",
    (_, page) => {
      const read = JSON.stringify(rowsOf(page.lines).map(({ reading }) => reading));
      expect(read).not.toMatch(/samplewood|1948|sample lane|00123456|555-012[34]|555-019\d/i);
    },
  );

  it("gives every row the printed lines it came from", () => {
    const rows = rowsOf(CONTACT_PAGES.find(({ id }) => id === "CareTeam")!.lines);
    expect(rows[1]?.source.split("\n")).toEqual([
      "Dev Okafor, NP",
      "Cardiology",
      "Maple Example Clinic",
      "Phone: 555-555-0142",
    ]);
  });

  it.each([...OTHER_PAGES, ...MEDICATION_PAGES].map((page) => [page.id, page] as const))(
    "finds nobody sure on page %s, which is no page of contacts",
    (_, page) => {
      expect(asRead(page.lines).filter((row) => !row.doubt)).toEqual([]);
    },
  );

  it("joins a practice printed over its one person to that person, as a card prints it", () => {
    expect(one("Maple Example Clinic", "Dev Okafor, NP", "Cardiology", "Phone: 555-555-0142")).toEqual([
      {
        values: {
          name: "Dev Okafor, NP",
          kind: "clinician",
          specialty: "Cardiology",
          phone: "555-555-0142",
          placeName: "Maple Example Clinic",
        },
        doubt: null,
      },
    ]);
  });

  it("keeps a practice that heads several people as a row of its own", () => {
    const rows = one(
      "Maple Example Clinic",
      "Dev Okafor, NP",
      "Phone: 555-555-0142",
      "Mira Lark, MD",
      "Phone: 555-555-0101",
    );
    expect(rows.map(({ values }) => [values.name, values.placeName])).toEqual([
      ["Maple Example Clinic", undefined],
      ["Dev Okafor, NP", undefined],
      ["Mira Lark, MD", undefined],
    ]);
  });

  it("keeps a practice with a phone of its own as a row over its one person", () => {
    const rows = one("Maple Example Clinic", "Phone: 555-555-0111", "Dev Okafor, NP", "Phone: 555-555-0142");
    expect(rows.map(({ values }) => values.name)).toEqual(["Maple Example Clinic", "Dev Okafor, NP"]);
  });

  it("makes a draft of a row, a person unless the words say more", () => {
    expect(target.toDraft({ values: { name: "Robin Example", phone: "555-555-0150" }, unsure: [] })).toEqual({
      kind: "person",
      name: "Robin Example",
      specialty: null,
      phone: "555-555-0150",
      phoneLabel: null,
      phone2: null,
      phone2Label: null,
      email: null,
      address: null,
      placeName: null,
    });
  });
});

describe("a contact's lines", () => {
  it("takes a person for one only by a title, a credential or a role beside the name", () => {
    expect(one("Dr. Lark", "555-555-0100")).toMatchObject([
      { values: { name: "Dr. Lark", kind: "clinician" } },
    ]);
    expect(one("OKAFOR, DEV, NP", "555-555-0142")).toMatchObject([{ values: { name: "OKAFOR, DEV, NP" } }]);
    expect(one("Robin Example, Social Worker", "555-555-0150")).toMatchObject([
      { values: { name: "Robin Example", kind: "person", specialty: "Social Worker" } },
    ]);
    expect(one("Robin Example", "555-555-0150")).toEqual([]);
    expect(one("Call Dr. Lark at 555-555-0100 about the refill")).toEqual([]);
    expect(one("Anh Do", "555-555-0150")).toEqual([]);
  });

  it("reads a role said as a label, and a place a label names", () => {
    expect(one("PCP: Mira Lark, MD", "555-555-0101")).toMatchObject([
      { values: { name: "Mira Lark, MD", specialty: "PCP", phone: "555-555-0101" } },
    ]);
    expect(one("Pharmacy: Maple Example", "555-555-0111")).toMatchObject([
      { values: { name: "Maple Example", kind: "pharmacy", phone: "555-555-0111" } },
    ]);
  });

  it("never takes a town for a person, a postcode for a phone, or a heading for a place", () => {
    expect(one("Maple Example Clinic", "100 Example St", "Silver Spring, MD", "555-555-0100")).toEqual([
      {
        values: {
          kind: "practice",
          name: "Maple Example Clinic",
          address: "100 Example St\nSilver Spring, MD",
          phone: "555-555-0100",
        },
        doubt: null,
      },
    ]);
    expect(one("Maple Example Clinic", "100 Example St", "Springfield, EX 00000-5550")).toMatchObject([
      { values: { address: "100 Example St\nSpringfield, EX 00000-5550" } },
    ]);
    expect(one("Mental Health", "Urgent Care", "Lab Results", "Medical Record Number: 5550100")).toEqual([]);
  });

  it("keeps two phones with their labels, and tells a fax by the word before it", () => {
    expect(one("Dr. Lark", "P: 555-555-0100 F: 555-555-0199")).toEqual([
      { values: { kind: "clinician", name: "Dr. Lark", phone: "555-555-0100" }, doubt: null },
    ]);
    expect(one("Dr. Lark", "555-555-0100", "555-555-0105")).toEqual([
      {
        // (No word says what the second is: a printed picture of a fax machine leaves no more than this.)
        values: { kind: "clinician", name: "Dr. Lark", phone: "555-555-0100", phone2: "555-555-0105" },
        doubt: "unsure",
      },
    ]);
  });

  /** A second contact, so that the text is a page and no card. */
  const NEXT = ["Dev Okafor, NP", "555-555-0142"];

  it("doubts a third number, or a second one apart from the first, on a page of several contacts only", () => {
    const beside = ["Dr. Lark", "Office 555-555-0100", "Fax 555-555-0199", "Cell 555-555-0105"];
    const third = [...beside, "555-555-0106"];
    const apart = ["Dr. Lark", "555-555-0100", "100 Example St", "Nights: 555-555-0105", "555-555-0106"];
    const two = { phone: "555-555-0100", phone2: "555-555-0105" };
    expect(one(...beside, ...NEXT)[0]).toMatchObject({ values: two, doubt: null });
    expect(one(...third, ...NEXT)[0]).toMatchObject({ values: two, doubt: "unsure" });
    expect(rowsOf(typed(...third, ...NEXT))[0]).toMatchObject({
      reading: { unsure: ["phone2"] },
      byField: true,
    });
    expect(one(...third)).toMatchObject([{ values: two, doubt: null }]);
    const far = apart.filter((line) => !line.startsWith("Nights"));
    expect(one(...far, ...NEXT)[0]).toMatchObject({
      values: { phone: "555-555-0100", phone2: "555-555-0106" },
      doubt: "unsure",
    });
    expect(one(...far)).toMatchObject([{ values: { phone2: "555-555-0106" }, doubt: "unsure" }]);
  });

  it("gives no second number or email that follows somebody else's name", () => {
    for (const theirs of [
      ["Robin Example", "555-555-0150"],
      ["Robin Example 555-555-0150"],
      ["Daughter: Robin", "555-555-0150"],
    ])
      expect(one("Dr. Lark", "555-555-0100", ...theirs, "robin@page.example")).toEqual([
        { values: { kind: "clinician", name: "Dr. Lark", phone: "555-555-0100" }, doubt: "unsure" },
      ]);
  });

  it("keeps a card's email and second number under a title no list has, the row in doubt", () => {
    expect(
      one("Dr. Lark", "Wellness Outreach Lead", "555-555-0100", "Cell 555-555-0105", "lark@maple.example"),
    ).toMatchObject([{ values: { phone2: "555-555-0105", email: "lark@maple.example" }, doubt: "unsure" }]);
  });

  it("reads all of a card as its one person's, wherever it stands, and says where it guesses", () => {
    // The logo on two lines over the name, the address and the numbers apart from it.
    const [split] = rowsOf([
      at(0, 0, "AMBER CREST"),
      at(0, 1, "& JOINT CARE"),
      at(200, 4, "Pat Sample, RN, ZZQN"),
      at(0, 8, "40 Placeholder Bend"),
      at(400, 8, "O: 555-555-0100"),
      at(0, 9, "Third Floor"),
      at(400, 9, "C: 555-555-0105"),
      at(0, 10, "Marrow Example, EX 00001"),
    ]);
    expect(split).toMatchObject({
      reading: {
        values: {
          name: "Pat Sample, RN, ZZQN",
          placeName: "AMBER CREST & JOINT CARE",
          address: "40 Placeholder Bend\nThird Floor\nMarrow Example, EX 00001",
          phone: "555-555-0100",
          phone2: "555-555-0105",
        },
        unsure: ["placeName", "name"],
      },
      byField: true,
    });
    // The practice at the foot, under the numbers.
    expect(one("Pat Sample, RN", "555-555-0100", "Cedar Example Clinic")).toMatchObject([
      { values: { name: "Pat Sample, RN", placeName: "Cedar Example Clinic" }, doubt: null },
    ]);
    // The name in the right column, beside the logo.
    expect(
      rowsOf([
        at(0, 0, "Cedar Example"),
        at(400, 0, "Pat Sample, DO"),
        at(0, 1, "Heart Clinic"),
        at(400, 1, "Cardiology"),
        at(400, 3, "555-555-0100"),
      ]),
    ).toMatchObject([
      { reading: { values: { name: "Pat Sample, DO", specialty: "Cardiology", phone: "555-555-0100" } } },
    ]);
    // A pharmacist works at the pharmacy under their name; nobody else does.
    expect(one("Pat Sample, PharmD", "Cedar Example Pharmacy", "555-555-0100")).toMatchObject([
      { values: { placeName: "Cedar Example Pharmacy", phone: "555-555-0100" }, doubt: null },
    ]);
  });

  it("keeps a card's second number under whatever word stands before it, as printed", () => {
    const second = (...lines: string[]) => {
      const [row] = rowsOf(
        typed(
          "Maple Heart Associates",
          "Mira Lark, MD",
          "Cardiology",
          "Office: 555-555-0100",
          ...lines,
          "12 Maple Street",
          "Marrow Falls, EX 00012",
        ),
      );
      const { phone, phone2, phone2Label } = row!.reading.values;
      expect(phone).toBe("555-555-0100");
      return [phone2, phone2Label, row!.doubt];
    };
    // The practice's own kind, the contact form's words in either language, a pager: surely theirs.
    for (const label of [
      "Clinic",
      "Mostrador",
      "Noche",
      "Weekends",
      "24 hours",
      "Pager",
      "Home",
      "Back line",
    ])
      for (const line of [`${label}: 555-555-0101`, `${label} 555-555-0101`])
        expect(second(line)).toEqual(["555-555-0101", label, undefined]);
    // A word nobody listed, or another kind of place's: kept, and the row waits.
    for (const label of [
      "Voicemail",
      "Hospital",
      "Crisis line",
      "Billing office",
      "Pharmacy refill",
      "Robin",
    ])
      for (const line of [`${label}: 555-555-0101`, `${label} 555-555-0101`])
        expect(second(line)).toEqual(["555-555-0101", label, "unsure"]);
  });

  it("takes no fax for a phone, whichever side of it its word or its letter stands", () => {
    for (const line of [
      "555-555-0100 (P)  555-555-0199 (F)",
      "555-555-0100 P  555-555-0199 F",
      "(P) 555-555-0100  (F) 555-555-0199",
      "555-555-0199 (F)  555-555-0100 (P)",
      "555-555-0199 F  555-555-0100 P",
      "P 555-555-0100  F 555-555-0199",
      "P: 555-555-0100 / F: 555-555-0199",
    ]) {
      const [row] = rowsOf(typed("Dr. Mira Lark", "Cardiology", line));
      expect(row?.reading.values, line).toMatchObject({ phone: "555-555-0100" });
      expect(row?.reading.values, line).not.toHaveProperty("phone2");
      expect(row?.doubt, line).toBeUndefined();
    }
  });

  it("knows a fax by its word whatever marks and words stand with it, and is never sure of one it can't place", () => {
    const top = ["Dev Okafor, NP", "Cardiology"];
    for (const lines of [
      ["Phone 555-555-0142", "Fax - 555-555-0199"],
      ["Phone 555-555-0142", "Fax line 555-555-0199"],
      ["Phone 555-555-0142", "Fax núm. 555-555-0199"],
      ["Phone 555-555-0142", "Office Fax: 555-555-0199"],
      ["Toll-free fax: 555-555-0199", "Phone 555-555-0142"],
      ["Phone 555-555-0142", "Fax line: 555-555-0199"],
      ["Phone/Fax: 555-555-0142 / 555-555-0199"],
      ["555-555-0142", "Phone", "555-555-0199", "Fax"],
      ["Office & Fax: 555-555-0142"],
      ["Phone 555-555-0142", "555-555-0199, fax"],
      ["Phone 555-555-0142", "555-555-0199 (office fax)"],
      ["Phone 555-555-0142", "Office Fax", "555-555-0199"],
      ["Fax (main) 555-555-0199", "555-555-0142"],
      ["Fax | 555-555-0199", "Phone | 555-555-0142"],
      ["T | 555-555-0142 | F | 555-555-0199"],
      ["[T] 555-555-0142 [F] 555-555-0199"],
      ["Tel 555-555-0142/Fax 555-555-0199"],
      ["Phone & Fax 555-555-0142"],
      ["O", "555-555-0142", "F", "555-555-0199"],
    ]) {
      const [row] = rowsOf(typed(...top, ...lines));
      expect(row?.reading.values, lines.join(" / ")).toMatchObject({ phone: "555-555-0142" });
      expect(JSON.stringify(row?.reading.values), lines.join(" / ")).not.toContain("0199");
      expect(row?.doubt, lines.join(" / ")).toBeUndefined();
    }
    expect(rowsOf(typed(...top, "Office 555-555-0142 Fax same"))[0]).toMatchObject({
      reading: { values: { phone: "555-555-0142" } },
      doubt: "unsure",
    });
    // Two labels over two numbers: the fax is left out, sure or not.
    for (const [said, numbers] of [
      ["Phone / Fax", "555-555-0142 / 555-555-0199"],
      ["Phone: / Fax:", "555-555-0142 / 555-555-0199"],
      ["Phone: Fax:", "555-555-0142 555-555-0199"],
    ] as const) {
      const [row] = rowsOf(typed(...top, said, numbers));
      expect(row?.reading.values, said).toMatchObject({ phone: "555-555-0142" });
      expect(row?.reading.values, said).not.toHaveProperty("phone2");
    }
    // "Fax" under the one number there is: its own may be missing.
    expect(rowsOf(typed(...top, "555-555-0142", "Fax", "dev@maple.example"))[0]).toMatchObject({
      reading: { values: { phone: "555-555-0142" } },
    });
    // Labels side by side, over their numbers or under them.
    const numbers = (line: number) => [at(0, line, "555-555-0142"), at(300, line, "555-555-0199")];
    const labels = (line: number) => [at(0, line, "Office"), at(300, line, "Fax")];
    for (const lines of [
      [...labels(3), ...numbers(4)],
      [...numbers(3), ...labels(4)],
    ]) {
      const [row] = rowsOf([at(0, 0, top[0]!), at(0, 1, top[1]!), ...lines]);
      expect(row?.reading.values).toMatchObject({ phone: "555-555-0142", phoneLabel: "Office" });
      expect(row?.reading.values).not.toHaveProperty("phone2");
    }
  });

  it("keeps the phones of a table whatever its heading for phone and fax, and is sure of no fax", () => {
    const cells = (line: number, ...said: string[]) => said.map((text, i) => at(i * 300, line, text));
    const table = (headings: string[], ...rows: string[][]) =>
      rowsOf([
        ...cells(0, "Name", "Specialty", ...headings),
        ...rows.flatMap((numbers, i) =>
          cells(i + 1, ["Mira Lark, MD", "Dev Okafor, NP"][i]!, "Cardiology", ...numbers),
        ),
      ]);
    for (const heading of [
      "Phone/Fax Number",
      "Phone No./Fax No.",
      "Office Phone/Fax",
      "Tel./Fax No.",
      "Telephone/Facsimile",
      "Phone/Fax",
    ])
      expect(
        table([heading], ["555-555-0142"], ["555-555-0143"]).map(({ reading, doubt }) => [
          reading.values.phone,
          doubt,
        ]),
        heading,
      ).toEqual([
        ["555-555-0142", undefined],
        ["555-555-0143", undefined],
      ]);
    // A table of one person is no card: its headings are nobody's practice.
    expect(table(["Office Phone/Fax"], ["555-555-0142"])).toEqual([
      expect.objectContaining({
        reading: {
          values: {
            name: "Mira Lark, MD",
            kind: "clinician",
            specialty: "Cardiology",
            phone: "555-555-0142",
          },
          unsure: [],
        },
      }),
    ]);
    for (const [headings, numbers] of [
      [
        ["Contact Phone", "Office Fax"],
        ["555-555-0142", "555-555-0198"],
      ],
      [["Phone/Fax"], ["555-555-0142 / 555-555-0198"]],
    ] as const)
      expect(table([...headings], [...numbers])).toMatchObject([
        { reading: { values: { phone: "555-555-0142" } }, doubt: "unsure" },
      ]);
    // A fax's column under a heading no list has, or two numbers in one cell: the phone, and a row that waits.
    for (const rows of [
      table(
        ["Contact Phone", "Office Fax"],
        ["555-555-0142", "555-555-0198"],
        ["555-555-0143", "555-555-0199"],
      ),
      table(["Phone/Fax"], ["555-555-0142 / 555-555-0198"], ["555-555-0143 / 555-555-0199"]),
    ]) {
      expect(rows.map(({ reading }) => reading.values.phone)).toEqual(["555-555-0142", "555-555-0143"]);
      expect(rows.map(({ doubt }) => doubt)).toEqual(["unsure", "unsure"]);
    }
  });

  it("gives a number after a shared Tel/Fax its own label", () => {
    expect(
      rowsOf(typed("Dr. Mira Lark", "Cardiology", "Tel/Fax: 555-555-0100 Mobile: 555-555-0101")),
    ).toMatchObject([
      { reading: { values: { phone: "555-555-0100", phone2: "555-555-0101", phone2Label: "Mobile" } } },
    ]);
    // "or" says nothing of the second: it is the fax still.
    const [row] = rowsOf(typed("Dr. Mira Lark", "Cardiology", "Tel/Fax: 555-555-0100 or 555-555-0199"));
    expect(row?.reading.values).not.toHaveProperty("phone2");
  });

  it("reads two numbers with a slash right between them, and a shared Tel/Fax in any groups", () => {
    for (const [line, values] of [
      ["Tel/Fax: 555-555-0100/555-555-0199", { phone: "555-555-0100" }],
      ["Tel/Fax: 55 5555 0100 / 55 5555 0199", { phone: "55 5555 0100" }],
      ["Tel: (555) 555-0100/(555) 555-0101", { phone: "(555) 555-0100", phone2: "(555) 555-0101" }],
    ] as const) {
      const [row] = rowsOf(typed("Dr. Mira Lark", "Cardiology", line));
      expect(row).toMatchObject({ reading: { values } });
      expect(row).not.toHaveProperty("doubt");
      if (!("phone2" in values)) expect(row?.reading.values).not.toHaveProperty("phone2");
    }
    // A slash with no whole number on its other side is a date's or a fraction's still.
    const [row] = rowsOf(typed("Dr. Mira Lark", "Cardiology", "Tel: 555-555-0100/12"));
    expect(row?.reading.values.phone).not.toBe("555-555-0100");
  });

  it("gives a card's one person the phone and address that stand closer to the practice under them", () => {
    const nearPractice = [
      at(200, 2, "Dra. Pilar Muestra Ficticia"),
      at(280, 3, "Medicina Interna"),
      at(180, 6, "Clínica Arce Ejemplo"),
      at(200, 7, '"Cuidamos de los suyos"'),
      at(140, 9, "Tel/Fax: 555-555-0121 / 555-555-0122"),
      at(140, 10, "Calle Muestra 15, Oficina 3"),
      at(140, 11, "Villa Ejemplo, EX 00001"),
    ];
    expect(rowsOf(nearPractice)).toMatchObject([
      { reading: { values: { phone: "555-555-0121", placeName: "Clínica Arce Ejemplo" } } },
    ]);
    const atTheFoot = [
      at(60, 3, "Robin Placeholder, MD"),
      at(60, 4, "Neurology"),
      at(60, 7, "Appointments 555-555-0131 | Office 555-555-0132"),
      at(60, 8, "Fax 555-555-0133"),
      at(60, 13, "Maple Example Associates"),
      at(60, 14, "12 Placeholder Rd, Faketown, EX 00001"),
    ];
    expect(rowsOf(atTheFoot)).toMatchObject([
      {
        reading: {
          values: {
            phone: "555-555-0131",
            phoneLabel: "Appointments",
            phone2: "555-555-0132",
            address: "12 Placeholder Rd, Faketown, EX 00001",
            placeName: "Maple Example Associates",
          },
        },
      },
    ]);
    // Under a page's heading, or a person with a phone of their own, the place is a contact.
    expect(rowsOf([at(60, 1, "Care Team"), ...atTheFoot])).toHaveLength(2);
    expect(
      rowsOf(typed("Robin Placeholder, MD", "555-555-0131", "", "Maple Example Associates", "555-555-0140")),
    ).toHaveLength(2);
  });

  it("joins a practice's two lines in a column beside the name, and marks them", () => {
    const beside = (first: string, second: string) => [
      at(60, 3, "Robin Placeholder, MD"),
      at(60, 4, "Dermatology"),
      at(60, 7, "12 Placeholder Rd"),
      at(60, 8, "Faketown, EX 00001"),
      at(500, 2, first),
      at(500, 3, second),
    ];
    expect(rowsOf(beside("MAPLE", "SKIN CENTER"))).toMatchObject([
      { reading: { values: { placeName: "MAPLE SKIN CENTER" }, unsure: ["placeName"] }, doubt: "unsure" },
    ]);
    // Two words that may be somebody's are marked too: never half a name shown as sure.
    expect(rowsOf(beside("MAPLE RIDGE", "SKIN CENTER"))).toMatchObject([
      { reading: { unsure: ["placeName"] }, doubt: "unsure" },
    ]);
    // The end of a name may stand under it.
    for (const [first, second] of [
      ["Maple Clinic", "of Faketown"],
      ["Maple Clinic", "& Wellness"],
      ["The Maple Center", "for Kidney Care"],
      ["Maple Ridge Family", "Clinic"],
    ] as const)
      expect(rowsOf(beside(first, second))).toMatchObject([
        {
          reading: { values: { placeName: `${first} ${second}` }, unsure: ["placeName"] },
          doubt: "unsure",
        },
      ]);
    // A slogan under a whole name is no part of it.
    for (const under of ["Caring for every family", "for a better life"]) {
      const [row] = rowsOf(beside("Maple Skin Center", under));
      expect(row).toMatchObject({ reading: { values: { placeName: "Maple Skin Center" }, unsure: [] } });
      expect(row).not.toHaveProperty("doubt");
    }
    // Its letters over it are its logo.
    expect(rowsOf(beside("MSC", "Maple Skin Center"))).toMatchObject([
      { reading: { values: { placeName: "Maple Skin Center" }, unsure: [] } },
    ]);
  });

  it("gives each number on a labelled line its own word", () => {
    const card = (line: string) => rowsOf(typed("Dr. Mira Lark", "Cardiology", line));
    expect(card("Nurse line: 555-555-0100 Mobile: 555-555-0101")).toMatchObject([
      {
        reading: {
          values: {
            phone: "555-555-0100",
            phoneLabel: "Nurse line",
            phone2: "555-555-0101",
            phone2Label: "Mobile",
          },
        },
      },
    ]);
    // "Nurse" is a job's word too, and never the person's where it stands with a number.
    for (const line of [
      "Office: 555-555-0100 Nurse line: 555-555-0101",
      "Nurse 555-555-0100 | Front desk 555-555-0101",
      "555-555-0100 (Nurse) 555-555-0101 (Mobile)",
      "555-555-0100 (Pager) 555-555-0101 (Nurse line)",
      "Oficina: 555-555-0100 / Enfermera: 555-555-0101",
    ])
      expect(card(line), line).toMatchObject([
        { reading: { values: { specialty: "Cardiology", phone: "555-555-0100", phone2: "555-555-0101" } } },
      ]);
    // A word that is the first one's is never the second's.
    const [row] = card("Nurse line: 555-555-0100 (mobile) 555-555-0101");
    expect(row?.reading.values.phone2Label).not.toBe("Nurse line");
  });

  it("keeps a card waiting where a number is said again with words that may matter", () => {
    const again = (line: string) =>
      rowsOf(typed("Dr. Mira Lark", "Cardiology", "555-555-0100", `${line} 555-555-0100`));
    for (const words of [
      "Do not call",
      "Call before scheduling",
      "Emergency only",
      "Text only",
      "Robin Example",
      "No longer in use:",
      "No llame",
      "Weekends",
    ]) {
      const [row] = again(words);
      expect(row, words).toMatchObject({ reading: { values: { phone: "555-555-0100" } }, doubt: "unsure" });
      expect(row?.source, words).toContain(words);
    }
    for (const words of ["Questions? Call", "For appointments call", "Call us today at", "Citas:"])
      expect(again(words)[0], words).not.toHaveProperty("doubt");
  });

  it("ticks a card in two columns only where the person, the practice and the address each prove themselves", () => {
    const card = (title: string, ...practice: string[]) => [
      at(60, 3, "Robin Placeholder, MD"),
      at(60, 4, title),
      ...practice.map((line, i) => at(560, 3 + i, line)),
      at(560, 3 + practice.length, "12 Placeholder Rd"),
      at(560, 4 + practice.length, "Faketown, EX 00001"),
      at(60, 10, "555-555-0131"),
    ];
    const [sure] = rowsOf(card("Dermatologist", "Maple Skin Center"));
    expect(sure).toMatchObject({
      reading: { values: { specialty: "Dermatologist", placeName: "Maple Skin Center" }, unsure: [] },
    });
    expect(sure).not.toHaveProperty("doubt");
    // A second line that may be more of its name, and a practice named for nothing but its specialty.
    for (const [title, ...practice] of [
      ["Dermatóloga", "Clínica del Arce", "Valle Ejemplo"],
      ["Pediatra", "Centro Pediátrico Arce", "Ejemplo"],
      ["Neurologist", "Maple Neurology"],
      ["Physical Therapist", "Maple Physical Therapy"],
    ] as const)
      expect(rowsOf(card(title, ...practice))).toMatchObject([{ doubt: "unsure" }]);
    // In one column too.
    const [column] = rowsOf(
      typed(
        "Robin Placeholder, MD",
        "Neurology",
        "Maple Neurology",
        "12 Placeholder Rd",
        "Faketown, EX 00001",
      ),
    );
    // (Sure by the word places are named after: "Robotic Surgery" under "Surgery" has none, and is no practice.)
    expect(column).toMatchObject({
      reading: { values: { placeName: "Maple Neurology" }, unsure: [] },
    });
  });

  it("reads a card's person whose letters stand on the line under the name, and never loses one in silence", () => {
    const practice = [
      at(560, 9, "Maple Skin Center"),
      at(560, 10, "12 Placeholder Rd"),
      at(560, 11, "Faketown, EX 00001"),
      at(560, 12, "Office 555-555-0131"),
    ];
    const letters = [at(60, 3, "Robin Placeholder"), at(60, 4, "MD, FAAD"), at(60, 5, "Dermatologist")];
    expect(rowsOf([...letters, ...practice])).toMatchObject([
      {
        reading: {
          values: {
            name: "Robin Placeholder, MD, FAAD",
            specialty: "Dermatologist",
            placeName: "Maple Skin Center",
            phone: "555-555-0131",
            address: "12 Placeholder Rd\nFaketown, EX 00001",
          },
        },
      },
    ]);
    // With a title alone, the practice's row waits and shows the name.
    const [row, ...more] = rowsOf([letters[0]!, at(60, 4, "Dermatologist"), ...practice]);
    expect(more).toEqual([]);
    expect(row).toMatchObject({ reading: { values: { name: "Maple Skin Center" } }, doubt: "unsure" });
    expect(row?.source).toContain("Robin Placeholder");
  });

  it("gives a phone printed with a slash in a form that can be saved", () => {
    const [row] = rowsOf(typed("Dr. Mira Lark", "Tel: 555/555-0100"));
    expect(row?.reading.values.phone).toBe("555-555-0100");
    expect(providerPhoneZSchema.safeParse({ number: row?.reading.values.phone }).success).toBe(true);
  });

  it("gives no sure phone that can't be saved, however it is printed", () => {
    const [abroad] = rowsOf(typed("Dr. Mira Lark", "Tel: (+52) 555 555 0100"));
    expect(abroad?.reading.values.phone).toBe("+52 555 555 0100");
    // The code in brackets is the number's, never its label; with no area code after it, the row waits.
    for (const code of ["+1", "1"]) {
      const [home] = rowsOf(typed("Dr. Mira Lark", `Tel: (${code}) 555 555 0100`));
      expect(home?.reading.values).toMatchObject({ phone: `${code} 555 555 0100` });
      expect(home?.reading.values).not.toHaveProperty("phoneLabel");
    }
    expect(rowsOf(typed("Dr. Mira Lark", "Cardiology", "Tel: (+1) 555 0100"))[0]?.doubt).toBe("unsure");

    const codes = [
      "",
      "1-",
      "1 ",
      "+1 ",
      "+1.",
      "(+1) ",
      "(1) ",
      "+52 ",
      "(+52) ",
      "(+52)",
      "(52) ",
      "+52-",
      "011 52 ",
    ];
    const groups = ["(555) 555-0100", "(555)555-0100", "555.555.0100", "555/555-0100", "555 555 0100"];
    const others = [
      "5555550100",
      "555–555–0100",
      "555·555·0100",
      "[555] 555-0100",
      "01 (555) 555-0100",
      "555-0100",
    ];
    const ends = ["", " x12", ", ext. 12", " Ext 12", " #12", " extension 12"];
    const prints = [...codes.flatMap((code) => groups.map((group) => code + group)), ...others].flatMap(
      (number) => ends.map((end) => number + end),
    );
    const pages = [
      ...prints.flatMap((print) => [
        typed("Mira Lark, MD", "Cardiology", `Phone: ${print}`),
        typed("Mira Lark, MD", "Cardiology", print),
        typed("Mira Lark, MD", "Cardiology", "Office: 555-555-0142", `Cell: ${print}`),
        typed(
          "Name\tSpecialty\tPhone",
          `Mira Lark, MD\tCardiology\t${print}`,
          "Tobin Ash, DO\tNeurology\t555-555-0143",
        ),
      ]),
      ...[...CONTACT_PAGES, ...OTHER_PAGES].map(({ lines }) => lines),
    ];
    const unsaved = pages.flatMap((page) =>
      rowsOf(page).flatMap(({ doubt, reading: { values, unsure } }) =>
        (["phone", "phone2"] as const).flatMap((key) =>
          !values[key] ||
          (doubt && unsure.includes(key)) ||
          providerPhoneZSchema.safeParse({ number: values[key] }).success
            ? []
            : [values[key]],
        ),
      ),
    );
    expect(unsaved).toEqual([]);
  });

  it("ends an address at its town, the postcode before it or after, and doubts a second", () => {
    const [row] = rowsOf(
      typed(
        "Dr. Mira Lark",
        "Calle Norte 12",
        "00001 Villa Ejemplo",
        "Tel: 555-555-0100",
        "Calle Sur 34",
        "00002 Pueblo Ejemplo",
      ),
    );
    expect(row?.reading.unsure).toContain("address");
    // A street beside a number, on one line, is no label of it.
    for (const street of ["12 Maple Street", "PO Box 12"])
      expect(
        rowsOf(typed("Mira Lark, MD", "Cardiology", `${street} 555-555-0100`, "Marrow Falls, EX 00012"))[0]
          ?.reading.values,
      ).toMatchObject({ phone: "555-555-0100", address: `${street}\nMarrow Falls, EX 00012` });
  });

  it("never swallows a second person, nor is sure of a number or a name that may be another's", () => {
    const top = ["Mira Lark, MD", "Cardiology"];
    expect(
      rowsOf(typed(...top, "555-555-0142", "Rosa de Leon, MD", "555-555-0144")).map(({ reading }) => [
        reading.values.name,
        reading.values.phone,
      ]),
    ).toEqual([
      ["Mira Lark, MD", "555-555-0142"],
      ["Rosa de Leon, MD", "555-555-0144"],
    ]);
    expect(rowsOf(typed("Ana de la Cruz, MD", "Cardiology", "555-555-0142"))).toMatchObject([
      { reading: { values: { name: "Ana de la Cruz, MD", phone: "555-555-0142" } } },
    ]);
    for (const said of ["Robin", "Transport", "Billing Department", "Robin, her sister", "Meals on wheels"])
      expect(
        rowsOf(typed(...top, "Maple Clinic", "555-555-0142", said, "555-555-0143"))[0]?.doubt,
        said,
      ).toBe("unsure");
    for (const said of ["Insurance phone", "Robin's cell", "Transport office"])
      expect(rowsOf(typed(...top, "555-555-0142", `${said}: 555-555-0143`))[0]?.doubt, said).toBe("unsure");
    expect(rowsOf(typed(...top, "Crisis line 555-555-0143", "Office: 555-555-0142"))[0]).toMatchObject({
      reading: { values: { phone: "555-555-0142" } },
      doubt: "unsure",
    });
  });

  it("is never sure that a slogan in capitals, or somebody and their job, is the practice", () => {
    const rest = ["Dev Okafor, NP", "Cardiology"];
    for (const said of [
      ["Your Health Comes First"],
      ["Compassionate Heart Care"],
      ["Caring For Your Family"],
      ["QUALITY DENTAL CARE FOR ALL"],
      ["Admitting Privileges at Faketown Hospital"],
      ["Robin Example", "Practice Manager"],
    ])
      for (const lines of [
        [...said, ...rest, "555-555-0142"],
        [...rest, ...said, "555-555-0142"],
      ]) {
        const [row] = rowsOf(typed(...lines));
        const { placeName } = row!.reading.values;
        expect(!placeName || row!.reading.unsure.includes("placeName"), lines.join(" / ")).toBe(true);
      }
  });

  it("is sure of a practice in the words practices are called by", () => {
    for (const name of [
      "Lakeside Primary Care",
      "Maple Center for Women",
      "Lark Clinic at Faketown",
      "Maple Eye Care",
    ]) {
      const [row] = rowsOf(typed(name, "Mira Lark, MD", "Family Medicine", "Clinic phone 555-555-0142"));
      expect(row?.reading.values.placeName, name).toBe(name);
      expect(row?.doubt, name).toBeUndefined();
    }
    // Under a specialty it doesn't repeat too, where its name proves itself; else it may be more of what they do.
    const under = (line: string) =>
      rowsOf(typed("Mira Lark, MD", "Family Medicine", line, "555-555-0142"))[0]!;
    expect(under("Lakeside Primary Care")).toMatchObject({
      reading: { values: { specialty: "Family Medicine", placeName: "Lakeside Primary Care" }, unsure: [] },
    });
    expect(under("Better Primary Care").doubt).toBe("unsure");
  });

  it("reads a card's line that says several things between marks as those things", () => {
    const [row] = rowsOf(
      typed(
        "Dev Okafor, NP",
        "Cardiology | Maple Heart Associates",
        "12 Placeholder Rd • Faketown, EX 00001 • T 555-555-0142 • F 555-555-0199",
        "maple.example",
      ),
    );
    expect(row).toMatchObject({
      reading: {
        values: {
          specialty: "Cardiology",
          placeName: "Maple Heart Associates",
          address: "12 Placeholder Rd\nFaketown, EX 00001",
          phone: "555-555-0142",
        },
      },
    });
    expect(row?.doubt).toBeUndefined();
  });

  it("lets no instruction pass for a slogan, on a card or on a page of several", () => {
    const next = ["", "Dev Okafor, NP", "Neurology", "555-555-0105"];
    for (const said of ["Emergency only", "Call before scheduling", "Text after surgery"]) {
      const lines = ["Dr. Mira Lark", "Cardiology", "555-555-0100", said];
      expect(rowsOf(typed(...lines))[0]?.doubt, said).toBe("unsure");
      expect(rowsOf(typed(...lines, ...next))[0]?.doubt, said).toBe("unsure");
    }
  });

  it("leaves a contact with an email and nothing else in no doubt", () => {
    expect(one("Dr. Mira Lark", "mira@riverbend.example")).toMatchObject([
      { values: { email: "mira@riverbend.example" }, doubt: null },
    ]);
  });

  it("never takes someone of the patient's own, named under one contact, for a practice or a second phone", () => {
    const rows = one(
      "Mira Lark, MD",
      "Primary Care",
      "555-555-0101",
      "Jordan Example",
      "Son",
      "555-555-0105",
    );
    expect(rows).toEqual([
      {
        values: {
          kind: "clinician",
          name: "Mira Lark, MD",
          specialty: "Primary Care",
          phone: "555-555-0101",
        },
        doubt: "unsure",
      },
    ]);
  });

  it("keeps the words a number stands beside as its label, wherever they stand", () => {
    const labels = (...lines: string[]) => {
      const { doubt, values } = one("Dr. Lark", "Cardiology", ...lines)[0]!;
      return [values.phoneLabel, values.phone2Label, values.specialty, doubt];
    };
    for (const second of [
      ["Nurse line: 555-555-0105"],
      ["Nurse line 555-555-0105"],
      ["Reception: 555-555-0105"],
      ["Front desk", "555-555-0105"],
    ])
      expect(labels("Office: 555-555-0100", ...second)).toEqual([
        "Office",
        second[0]!.replace(/:?( 555.*)?$/, ""),
        "Cardiology",
        null,
      ]);
    expect(labels("555-555-0100 office 555-555-0105 (mobile)").slice(0, 2)).toEqual(["office", "mobile"]);
    expect(labels("555-555-0100 (office) 555-555-0105 (mobile)").slice(0, 2)).toEqual(["office", "mobile"]);
    // A pharmacy's own kind before its number is no label of it.
    expect(one("Lark Family Pharmacy", "Pharmacy: 555-555-0100")[0]?.values).not.toHaveProperty("phoneLabel");
    for (const fax of ["Fx 555-555-0199", "Efax: 555-555-0199", "555-555-0199 e-fax"])
      expect(one("Dr. Lark", "555-555-0100", fax)[0]).toEqual({
        values: { kind: "clinician", name: "Dr. Lark", phone: "555-555-0100" },
        doubt: null,
      });
  });

  it("takes a table's rows for contacts of their own, however few: a third number leaves its row in doubt", () => {
    const rows = rowsOf([
      at(0, 0, "Name"),
      at(300, 0, "Phone"),
      at(0, 1, "Dr. Mira Lark"),
      at(300, 1, "555-555-0100, 555-555-0105, 555-555-0106"),
      at(0, 2, "Maple Example Pharmacy"),
      at(300, 2, "555-555-0111"),
    ]);
    expect(rows.map(({ doubt }) => doubt)).toEqual(["unsure", undefined]);
  });

  it("fills an email, and no website and no address in a sentence", () => {
    const email = (...lines: string[]) => one("Dr. Lark", "Cardiology", ...lines)[0]?.values.email ?? null;
    expect(email("lark@maple.example")).toBe("lark@maple.example");
    expect(email("E: lark@maple.example")).toBe("lark@maple.example");
    expect(email("555-555-0100 | lark@maple.example | www.maple.example")).toBe("lark@maple.example");
    expect(email("www.maple.example")).toBeNull();
    expect(email("For records write to desk@maple.example")).toBeNull();
  });

  it("takes plain running words for a slogan, but not a note, and not capital words", () => {
    const doubt = (line: string) => one("Dr. Lark", "Cardiology", line, "555-555-0100")[0]?.doubt;
    for (const line of [
      "Caring for every beat",
      "Your heart, our focus",
      "Cardiology for every family",
      "Quality cardiology close to home",
    ])
      expect(one("Dr. Lark", "Cardiology", line, "555-555-0100")).toMatchObject([
        { values: { specialty: "Cardiology" }, doubt: null },
      ]);
    // A slogan that names the only specialty isn't taken for it, and a specialty in small letters still is.
    expect(one("Dr. Lark", "Trusted family medicine", "555-555-0100")[0]).toEqual({
      values: { kind: "clinician", name: "Dr. Lark", phone: "555-555-0100" },
      doubt: "unsure",
    });
    for (const line of ["Family medicine", "Breast oncology", "Memory care nurse"])
      expect(one("Dr. Lark", line, "555-555-0100")).toMatchObject([
        { values: { specialty: line }, doubt: null },
      ]);
    for (const line of ["No longer her doctor", "Moved to another town", "Robin Example", "Room 12 upstairs"])
      expect(doubt(line)).toBe("unsure");
  });

  it("keeps a specialty in capitals after the letters out of the name, on a card and on a page", () => {
    const people = ["Mira Lark, MD, PCP", "555-555-0100", "Jon Oak, DO - OBGYN", "555-555-0101"];
    expect(
      rowsOf(typed(...people)).map(({ reading: { values }, doubt }) => [
        values.name,
        values.specialty,
        doubt,
      ]),
    ).toEqual([
      ["Mira Lark, MD", "PCP", undefined],
      ["Jon Oak, DO", "OBGYN", undefined],
    ]);
    expect(one("Mira Lark, MD (ENT)", "555-555-0100")).toMatchObject([
      { values: { name: "Mira Lark, MD", specialty: "ENT" }, doubt: null },
    ]);
    // Letters no list has still belong to the name.
    expect(one("Mira Lark, MD, FXYZ", "Cardiology", "555-555-0100")[0]?.values.name).toBe(
      "Mira Lark, MD, FXYZ",
    );
  });

  it("takes no slogan and no hours that start with a number for an address", () => {
    for (const line of [
      "30 years of smiles in the valley",
      "25 Years of Caring in the Valley",
      "8 am to 5 pm on the hill",
      "2 locations in the valley",
    ])
      expect(
        one("Mira Lark, MD", "Cardiology", line, "555-555-0100")[0]?.values.address,
        line,
      ).toBeUndefined();
    for (const line of ["12 Maple Hill", "340 Fox Run", "7 Avenue of the Elms"])
      expect(one("Mira Lark, MD", "Cardiology", line, "555-555-0100")[0]?.values.address, line).toBe(line);
  });

  it("keeps a card waiting where running words may be the title, the practice or a note", () => {
    for (const line of ["Médico internista", "Ear, nose and throat", "Kidney doctor"])
      expect(one("Dr. Jon Oak", line, "555-555-0100")[0]?.doubt, line).toBe("unsure");
    expect(one("Mira Lark, MD", "Cardiology", "Maple family clinic", "555-555-0100")[0]?.doubt).toBe(
      "unsure",
    );
    for (const line of [
      "wrong number",
      "on vacation through june",
      "please leave message with daughter",
      "moving to a new building",
      // In no list: words that don't read as a slogan are shown.
      "back in october",
      "gate code is on the door",
    ])
      expect(one("Mira Lark, MD", "Cardiology", line, "555-555-0100")[0]?.doubt, line).toBe("unsure");
  });

  it("reads a specialty in several small words, and holds a card where it stands lower down", () => {
    const page = [
      "Dra. Mira Lark",
      "Ginecología y obstetricia",
      "555-555-0100",
      "Dr. Jon Oak",
      "555-555-0101",
    ];
    const [first] = rowsOf(typed(...page));
    expect(first?.reading.values.specialty).toBe("Ginecología y obstetricia");
    expect(first?.doubt).toBeUndefined();
    for (const line of ["Traumatología y ortopedia", "Foot and ankle specialist", "Primary care for adults"])
      expect(one("Dra. Mira Lark", line, "555-555-0100")).toMatchObject([
        { values: { specialty: line }, doubt: null },
      ]);
    expect(one("Dr. Mira Lark", "Dentist", "used to be my cardiologist", "555-555-0100")).toMatchObject([
      { values: { specialty: "Dentist" }, doubt: "unsure" },
    ]);
  });

  it("ticks only what its own words prove, on a card and on a page", () => {
    const office = "Office 555-555-0100";
    const waits = (key: string, ...lines: string[]) => {
      const row = rowsOf(typed(...lines)).at(-1);
      expect(row?.doubt, lines.join(" / ")).toBe("unsure");
      if (key) expect(row?.reading.unsure, lines.join(" / ")).toContain(key);
    };
    // Letters no list has may be a ward or an employer.
    waits("name", "Mira Lark, RN, ICU", "555-555-0100");
    waits("name", "Jon Oak, MD", "Neurology", "555-555-0101", "", "Mira Lark, MD, UCLA", "555-555-0100");
    waits("phone2", "Mira Lark, MD", "Cardiology", "555-555-0100", "555-555-0199", "Fax");
    waits("specialty", "Dr. Mira Lark", "Ana Pine Office Manager", office);
    waits("placeName", "Mira Lark, DDS", "General Dentistry", "Member American Dental Association", office);
    waits(
      "address",
      "Mira Lark, MD",
      "12 Oak Street, Suite 2",
      office,
      "88 Elm Avenue, Suite 5",
      "Cell 555-555-0101",
    );
    for (const line of [
      "We are out of network",
      "Our new office opens in march",
      "su consulta es los martes",
    ])
      waits("", "Dr. Mira Lark", "Dentist", line, office);
    // An email at the foot of a page of several is the last one's only where it holds their name.
    const page = ["Mira Lark, MD", "Cardiology", "555-555-0100", "Jon Oak, MD", "Neurology", "555-555-0102"];
    waits("email", ...page, "help@maple.example");
    expect(rowsOf(typed(...page, "joak@maple.example")).at(-1)?.doubt).toBeUndefined();
  });

  it("loses no address under a number whose label stands under it, on a page of several", () => {
    const rows = rowsOf(
      typed(
        ...["Mira Lark, MD", "Cardiology", "555-555-0100", "Office", "12 Oak Street", "Faketown, EX 00012"],
        ...["Jon Oak, MD", "Neurology", "555-555-0101", "Office", "40 Elm Street", "Marrow, EX 00063"],
      ),
    );
    expect(rows.map(({ reading: { values } }) => values.address)).toEqual([
      "12 Oak Street\nFaketown, EX 00012",
      "40 Elm Street\nMarrow, EX 00063",
    ]);
  });

  it("gives a number the label beside it, and marks both where a label stands between two", () => {
    const card = (label: string) =>
      rowsOf([
        at(0, 0, "Mira Lark, MD"),
        at(0, 1, "Cardiology"),
        at(0, 2, "555-555-0100"),
        at(300, 2, "Office"),
        at(0, 3, "555-555-0110"),
        at(300, 3, label),
      ])[0]?.reading.values;
    expect(card("Mobile")).toMatchObject({
      phoneLabel: "Office",
      phone2: "555-555-0110",
      phone2Label: "Mobile",
    });
    expect(card("Fax")?.phone2).toBeUndefined();
    const [row] = rowsOf(
      typed("Mira Lark, MD", "Cardiology", "555-555-0100", "Office", "555-555-0190", "Fax", "555-555-0110"),
    );
    expect(row?.reading.unsure).toEqual(expect.arrayContaining(["phone", "phone2"]));
  });

  it("marks a card's email that names someone else, and no shared one", () => {
    const email = (said: string) =>
      one("Maple Clinic", "Mira Lark, MD", "Cardiology", "555-555-0100", said)[0]?.doubt;
    expect(email("ana@maple.example")).toBe("unsure");
    for (const said of ["mlark@maple.example", "info@maple.example"]) expect(email(said), said).toBeNull();
  });

  it("takes no heading and no number of a page's own for a contact's", () => {
    const lark = ["Dr. Mira Lark", "Cardiology", "555-555-0100"];
    // The word heads the next contact, and labels nothing.
    for (const next of [
      ["Pharmacy", "Maple Drugs"],
      ["Clinic", "Lark Clinic"],
    ]) {
      const rows = rowsOf(typed(...lark, ...next, "555-555-0140"));
      expect(rows.map(({ reading: { values }, doubt }) => [values.name, values.phone, doubt])).toEqual([
        ["Dr. Mira Lark", "555-555-0100", undefined],
        [next[1], "555-555-0140", undefined],
      ]);
      expect(rows[0]?.reading.values.phoneLabel).toBeUndefined();
    }
    for (const last of [
      ["Dr. Ana Pine", "Neurology", "555-555-0150"],
      ["Maple Drugs", "555-555-0140"],
    ])
      expect(rowsOf(typed(...lark, ...last, "After hours: 555-555-0199")).at(-1)?.reading.unsure).toContain(
        "phone2",
      );
  });

  it("marks what a place apart from the person gives, and leaves one far below a contact", () => {
    const list = (top: number) =>
      rowsOf([
        at(0, 0, "Dr. Mira Lark"),
        at(0, 1, "Primary care"),
        at(0, top, "Riverbend Home Health"),
        at(0, top + 1, "555-555-0140"),
      ]);
    expect(list(3)).toMatchObject([{ reading: { unsure: ["placeName", "phone"] }, doubt: "unsure" }]);
    expect(list(6).map(({ reading: { values } }) => values.name)).toEqual([
      "Dr. Mira Lark",
      "Riverbend Home Health",
    ]);
  });

  it("is never sure which of two numbers is the fax where the labels don't take turns with them", () => {
    const card = ["Mira Lark, MD", "Cardiology", "Maple Clinic"];
    for (const lines of [
      ["555-555-0100 555-555-0199", "Phone Fax"],
      ["555-555-0199 555-555-0100", "Fax Phone"],
      ["555-555-0100", "555-555-0199", "Phone/Fax"],
      ["555-555-0100", "555-555-0101", "After hours"],
    ])
      expect(rowsOf(typed(...card, ...lines))[0]?.reading.unsure, lines.join(" / ")).toEqual(
        expect.arrayContaining(["phone", "phone2"]),
      );
    // One number for both is the phone; where the words don't say so plainly, it is marked, never lost.
    for (const [line, doubt] of [
      ["Phone or Fax: 555-555-0100", undefined],
      ["Call/Fax: 555-555-0100", undefined],
      ["Voice/Fax: 555-555-0100", "unsure"],
    ] as const) {
      const [row] = rowsOf(typed(...card, line));
      expect(row?.reading.values.phone, line).toBe("555-555-0100");
      expect(row?.doubt, line).toBe(doubt);
    }
  });

  it("holds a line whose number may be another's, whatever email, website or day stands with it", () => {
    for (const line of [
      "Robin Pine 555-555-0101 rpine@maple.example",
      "Medical Records 555-555-0101 records@maple.example",
      "Sat 9-12 at Birch Hospital 555-555-0101",
      "Medical Assistant 555-555-0101",
    ]) {
      const rows = rowsOf(typed("Mira Lark, MD", "Cardiology", "Office 555-555-0100", line));
      expect(rows, line).toHaveLength(1);
      expect(rows[0]?.doubt, line).toBe("unsure");
      expect(rows[0]?.reading.values.specialty, line).toBe("Cardiology");
    }
    expect(
      rowsOf(typed("Mira Lark, MD", "Cardiology", "Office 555-555-0100 mlark@maple.example"))[0]?.doubt,
    ).toBeUndefined();
  });

  it("marks a slogan in capitals over a town, and no street with a box at the post office", () => {
    const at = (...lines: string[]) =>
      rowsOf(typed("Mira Lark, MD", "Cardiology", ...lines, "Faketown, EX 00012", "555-555-0100"))[0]?.reading
        .unsure;
    expect(at("2 Convenient Locations")).toEqual(["address"]);
    for (const lines of [["12 Oak Street", "P.O. Box 55"], ["100 Broadway"]])
      expect(at(...lines)).toEqual([]);
  });

  it("loses nobody under a floor said in words, and trusts the one email each of them has", () => {
    const people = [
      ["Second Floor", "Owen Hartwell, MD", "Neurology", "555-555-0110"],
      ["Third Floor", "Robin Pine, NP", "Primary Care", "555-555-0120"],
    ];
    const names = rowsOf(typed("Mira Lark, MD", "Cardiology", "555-555-0100", ...people.flat())).map(
      ({ reading: { values } }) => [values.name, values.phone],
    );
    expect(names).toEqual([
      ["Mira Lark, MD", "555-555-0100"],
      ["Owen Hartwell, MD", "555-555-0110"],
      ["Robin Pine, NP", "555-555-0120"],
    ]);
    const shared = people.flatMap(([, ...lines]) => [...lines, "office@maple.example"]);
    for (const row of rowsOf(typed(...shared))) expect(row.doubt).toBeUndefined();
  });

  it("keeps the person under a practice's whole address, in one row with it", () => {
    for (const name of ["Naomi Ibarra, NP", "Naomi Ibarra, MD"])
      for (const address of [
        ["6401 Canyon Dr, Ashby Point, EX 01230"],
        ["6401 Canyon Dr", "Ashby Point, EX 01230"],
      ]) {
        const [row, ...others] = rowsOf(
          typed("Stonefield Medical Associates", ...address, name, "Cardiology", "Phone: 555-555-0101"),
        );
        expect(others).toEqual([]);
        expect(row).toMatchObject({
          reading: {
            values: {
              name,
              specialty: "Cardiology",
              placeName: "Stonefield Medical Associates",
              address: address.join("\n"),
              phone: "555-555-0101",
            },
            unsure: [],
          },
        });
        expect(row).not.toHaveProperty("doubt");
      }
  });

  it("takes the practice and its address at a card's foot, where the person's number is said over them", () => {
    const foot = ["Lindenbrook Clinic", "48 Juniper St", "Kestrel, EX 00088"];
    const read = (...lines: string[]) => rowsOf(typed("Orla Haverly, MD", "Cardiology", ...lines));
    expect(read("Office: 555-555-0100", ...foot, "ohaverly@lindenbrook.example")).toMatchObject([
      {
        reading: {
          values: {
            placeName: "Lindenbrook Clinic",
            address: "48 Juniper St\nKestrel, EX 00088",
            phone: "555-555-0100",
            email: "ohaverly@lindenbrook.example",
          },
          unsure: [],
        },
      },
    ]);
    // With a number of its own it is a contact of its own.
    expect(read("Office: 555-555-0100", ...foot, "555-555-0101")).toHaveLength(2);
  });

  it("gives each number on one line its own word, on a page of several as well", () => {
    const next = ["Greta Okonjo, NP", "Neurology", "Phone: 555-555-0103"];
    for (const [line, word] of [
      ["Phone: 555-555-0101  Refills: 555-555-0102", "Refills"],
      ["Phone: 555-555-0101 | Nurse line: 555-555-0102", "Nurse line"],
    ] as const) {
      const [row] = rowsOf(typed("Orla Haverly, MD", "Cardiology", line, ...next));
      expect(row?.reading.values, line).toMatchObject({
        specialty: "Cardiology",
        phone: "555-555-0101",
        phone2: "555-555-0102",
        phone2Label: word,
      });
      expect(row?.reading.values, line).not.toHaveProperty("phoneLabel");
    }
  });

  it("takes any word beside a fax's for a phone's, and is unsure where one number stands for both", () => {
    const read = (...lines: string[]) => rowsOf(typed("Orla Haverly, MD", "Cardiology", ...lines))[0];
    for (const label of ["Clinic/Fax", "Reception/Fax", "Nurse/Fax", "O/F", "Office - Fax"]) {
      const two = read(`${label}: 555-555-0101 / 555-555-0199`);
      expect(two?.reading.values.phone, label).toBe("555-555-0101");
      expect(JSON.stringify(two?.reading.values), label).not.toContain("0199");
      expect(read(`${label}: 555-555-0101`)?.reading.values.phone, label).toBe("555-555-0101");
    }
    expect(read("Clinic/Fax: 555-555-0101")?.doubt).toBe("unsure");
    expect(read("Tel/Fax: 555-555-0101", "555-555-0199")?.reading.unsure).toEqual(["phone2"]);
  });

  it("marks numbers whose labels stand two together", () => {
    const card = ["Mira Lark, MD", "Cardiology"];
    const [numbers, labels] = [
      ["555-555-0100", "555-555-0101"],
      ["Office", "Cell"],
    ];
    for (const lines of [
      [...labels, ...numbers],
      [...numbers, ...labels],
    ])
      expect(rowsOf(typed(...card, ...lines))[0]?.reading.unsure).toEqual(
        expect.arrayContaining(["phone", "phone2"]),
      );
  });

  it("lets a slogan pass only where every word is a slogan's", () => {
    const doubt = (line: string) => one("Mira Lark, MD", "Cardiology", line, "555-555-0100")[0]?.doubt;
    for (const line of ["Caring for every beat", "Better care for your family", "Compassion at your door"])
      expect(doubt(line), line).toBeNull();
    for (const line of [
      "dedicated line for refills",
      "best reached by pager",
      "Your visits are now at the annex",
      "please confirm your visit a day ahead",
    ])
      expect(doubt(line), line).toBe("unsure");
  });

  it("marks an email over the first name of a page of several, unless it holds the name", () => {
    const rows = rowsOf(
      typed(
        "mira@maple.example",
        "Mira Lark, MD",
        "Cardiology",
        "jon@maple.example",
        "Jon Oak, MD",
        "555-555-0101",
      ),
    );
    expect(rows[0]?.reading.unsure).toContain("email");
  });

  it("takes a post or a narrower specialty for no practice, and a practice's email for no contact", () => {
    for (const [first, second] of [
      ["Cardiology", "Assistant Professor of Cardiology"],
      ["Oncology", "Breast Oncology"],
      ["General Surgery", "Robotic Surgery"],
    ] as const)
      expect(one("Mira Lark, MD", first, second, "Office 555-555-0100")).toMatchObject([
        { values: { specialty: `${first}, ${second}` }, doubt: null },
      ]);
    expect(
      one("Maple Heart Clinic", "info@maple.example", "Mira Lark, MD", "Cardiology", "555-555-0100"),
    ).toMatchObject([
      {
        values: { name: "Mira Lark, MD", placeName: "Maple Heart Clinic", email: "info@maple.example" },
        doubt: null,
      },
    ]);
  });

  it("takes the label words left between two numbers for nobody's name", () => {
    const card = one(
      "Mira Lark, MD",
      "Cardiology",
      "Main 555-555-0100 Direct 555-555-0101",
      "mira@maple.example",
    );
    expect(card[0]?.values).toMatchObject({
      phoneLabel: "Main",
      phone2: "555-555-0101",
      phone2Label: "Direct",
      email: "mira@maple.example",
    });
  });

  it("reads a title under a clinician's name by its ending, and no name and no practice", () => {
    const said = (name: string, line: string) => {
      const values = one(name, line, "555-555-0100")[0]?.values;
      return [values?.specialty ?? null, values?.placeName ?? null];
    };
    expect(said("Lee Sample, DDS", "Cosmetic Dentistry")).toEqual(["Cosmetic Dentistry", null]);
    expect(said("Lee Sample, DDS", "Prosthodontics")).toEqual(["Prosthodontics", null]);
    expect(said("Lee Sample, DDS", "Lakeside Dentistry")).toEqual([null, "Lakeside Dentistry"]);
    for (const line of ["Lakeside Prosthodontics", "Robin Avery", "Ana Bautista", "Sam Lindquist"])
      expect(said("Lee Sample, DDS", line)).toEqual([null, null]);
  });

  it("takes the specialty said again with a name for the practice, and a kind of it for the specialty", () => {
    const said = (...lines: string[]) => {
      const values = one("Dr. Noor Example", ...lines, "555-555-0100")[0]?.values;
      return [values?.specialty ?? null, values?.placeName ?? null];
    };
    expect(said("Neurologist", "Cedar Neurology")).toEqual(["Neurologist", "Cedar Neurology"]);
    for (const [first, second] of [
      ["Cardiologist", "Interventional Cardiology"],
      ["Physical Therapist", "Certified Hand Therapist"],
      ["Orthopedics", "Spine Surgery"],
    ] as const)
      expect(said(first, second)).toEqual([`${first}, ${second}`, null]);
  });

  it("names the value a row's doubt is about, and says when the doubt is all in it", () => {
    const of = (...lines: string[]) =>
      rowsOf(typed(...lines)).map(({ reading, doubt, byField }) => [doubt, reading.unsure, byField]);
    // A specialty under a phone: the value is the doubt, and seeing to it settles the row.
    expect(of("Mira Lark, MD", "555-555-0101", "Cardiology", "Dev Okafor, NP", "555-555-0142")).toEqual([
      ["unsure", ["specialty"], true],
      [undefined, [], undefined],
    ]);
    // A line that may be another name is no value's doubt: the row's.
    expect(of("Mira Lark, MD", "Cardiology", "Robin Example", "555-555-0150")).toEqual([
      ["unsure", [], undefined],
    ]);
    // Both: the value is named, and the row stays in doubt after it.
    expect(of("Mira Lark, MD", "555-555-0101", "Cardiology", "Robin Example")).toEqual([
      ["unsure", ["specialty"], undefined],
    ]);
  });

  it.each([
    ["alone on its line", ["No longer her doctor"]],
    ["under a Notes label", ["Notes:", "No longer her doctor"]],
    ["after a Notes label", ["Notes: No longer her doctor"]],
  ])("doubts a contact for a note nobody read, %s", (_, note) => {
    const [row] = one("Dr. Mira Lark, MD", "Cardiology", "(555) 555-0142", ...note);
    expect(row?.doubt).toBe("unsure");
  });

  it("shows what stands under a line that may be another name, and doubts the row", () => {
    const [row] = one("Mira Lark, MD", "Cardiology", "Robin Example", "555-555-0150", "9 Sample Rd");
    expect(row).toEqual({
      values: {
        kind: "clinician",
        name: "Mira Lark, MD",
        specialty: "Cardiology",
        phone: "555-555-0150",
        address: "9 Sample Rd",
      },
      doubt: "unsure",
    });
  });

  it("shows a specialty that stands under a phone, in doubt: it may head the next contact", () => {
    expect(one("Mira Lark, MD", "555-555-0101", "Cardiology", "Dev Okafor, NP", "555-555-0142")).toEqual([
      {
        values: { kind: "clinician", name: "Mira Lark, MD", phone: "555-555-0101", specialty: "Cardiology" },
        doubt: "unsure",
      },
      { values: { kind: "clinician", name: "Dev Okafor, NP", phone: "555-555-0142" }, doubt: null },
    ]);
  });

  it("joins a role and a specialty that stand one under the other, and leaves out what a portal adds", () => {
    expect(
      one(
        "Mira Lark, MD",
        "Primary Care Provider",
        "Family Medicine",
        "Maple Example Clinic",
        "555-555-0101",
        "Send a message",
        "Mon-Fri 9am-5pm",
        "www.maple.example",
      ),
    ).toEqual([
      {
        values: {
          kind: "clinician",
          name: "Mira Lark, MD",
          specialty: "Primary Care Provider, Family Medicine",
          placeName: "Maple Example Clinic",
          phone: "555-555-0101",
        },
        doubt: null,
      },
    ]);
  });

  it("takes no fax for the phone: a number under the word alone, or after it on a line with the phone", () => {
    const phones = (...lines: string[]) => one(...lines).map(({ values }) => values.phone ?? null);
    expect(phones("Mira Lark, MD", "Fax:", "555-555-0199")).toEqual([null]);
    expect(phones("Mira Lark, MD", "Fax", "(555) 555-0199", "Phone", "555-555-0101")).toEqual([
      "555-555-0101",
    ]);
    expect(phones("Mira Lark, MD", "Cardiology", "Tel: 555-555-0101 Fax: 555-555-0199")).toEqual([
      "555-555-0101",
    ]);
    expect(phones("Mira Lark, MD", "Fax: 555-555-0199 Tel: 555-555-0101")).toEqual(["555-555-0101"]);
    expect(phones("Mira Lark, MD", "555-555-0101 - fax 555-555-0199")).toEqual(["555-555-0101"]);
    expect(phones("Mira Lark, MD", "555-555-0199 (fax) 555-555-0101")).toEqual(["555-555-0101"]);
  });

  it("tells a fax by the word after it too, and a role from a place by its words", () => {
    expect(one("Dr. Lark", "555-555-0100 (office)", "555-555-0199 (fax)")).toEqual([
      {
        values: { kind: "clinician", name: "Dr. Lark", phone: "555-555-0100", phoneLabel: "office" },
        doubt: null,
      },
    ]);
    expect(one("Robin Example - Home Health Aide - 555-555-0150")).toEqual([
      {
        values: {
          kind: "person",
          name: "Robin Example",
          specialty: "Home Health Aide",
          phone: "555-555-0150",
        },
        doubt: null,
      },
    ]);
  });

  it("doubts a person with two places, and keeps their phone with them", () => {
    expect(one("Mira Lark, MD", "Maple Example Clinic", "Cedar Example Hospital", "555-555-0101")).toEqual([
      {
        values: {
          kind: "clinician",
          name: "Mira Lark, MD",
          placeName: "Maple Example Clinic",
          phone: "555-555-0101",
        },
        doubt: "unsure",
      },
    ]);
  });

  it("makes a place of its own of one that follows a person's phone", () => {
    expect(one("Mira Lark, MD", "555-555-0101", "Cedar Example Clinic", "555-555-0122")).toEqual([
      { values: { kind: "clinician", name: "Mira Lark, MD", phone: "555-555-0101" }, doubt: null },
      { values: { kind: "practice", name: "Cedar Example Clinic", phone: "555-555-0122" }, doubt: null },
    ]);
  });
});

describe("weighContacts", () => {
  it.each(CONTACT_PAGES.map((page) => [page.id, page] as const))("weighs page %s as contacts", (_, page) => {
    expect(weighContacts(rowsOf(page.lines))).toBeGreaterThan(0);
  });
  it("reads two cards side by side as two contacts, each with its own phone", () => {
    const cards = [
      at(0, 0, "Ines Sample, DO"),
      at(400, 0, "Robin Placeholder, PA-C"),
      at(0, 1, "555-555-0102"),
      at(400, 1, "555-555-0103"),
    ];
    expect(rowsOf(cards).map(({ reading: { values } }) => [values.name, values.phone])).toEqual([
      ["Ines Sample, DO", "555-555-0102"],
      ["Robin Placeholder, PA-C", "555-555-0103"],
    ]);
  });

  it("makes a pharmacy right under a person a contact of its own, and a clinic where they work", () => {
    const names = (...lines: string[]) =>
      rowsOf(typed(...lines)).map(({ reading: { values } }) => [values.name, values.placeName, values.phone]);
    expect(names("Mira Lark, MD", "Cedar Example Pharmacy", "555-555-0177")).toEqual([
      ["Mira Lark, MD", undefined, undefined],
      ["Cedar Example Pharmacy", undefined, "555-555-0177"],
    ]);
    expect(names("Mira Lark, MD", "Cedar Example Clinic", "555-555-0177")).toEqual([
      ["Mira Lark, MD", "Cedar Example Clinic", "555-555-0177"],
    ]);
  });

  it("takes the Spanish word after a name for a credential", () => {
    expect(one("Ana Ejemplo, Médica", "555-555-0101")).toEqual([
      { values: { kind: "clinician", name: "Ana Ejemplo, Médica", phone: "555-555-0101" }, doubt: null },
    ]);
  });

  it("weighs a name alone as nothing, and one with an email as a contact", () => {
    expect(weighContacts(rowsOf(typed("Dr. Lark")))).toBe(0);
    expect(weighContacts(rowsOf(typed("Dr. Lark", "lark@maple.example")))).toBe(1);
  });
  it.each(SCAN_LABELS.map((label) => [label.id, label] as const))(
    "weighs label %s as less than a label's own reading would",
    (_, label) => expect(weighContacts(rowsOf(label.lines))).toBeLessThanOrEqual(2),
  );
});

describe("a contact's phone is never lost in silence", () => {
  type Told = {
    name?: string;
    phone: string | null;
    phone2: string | null;
    doubt: string | null;
    source: string[];
  };
  const told = (lines: readonly ScanLine[]): Told[] =>
    rowsOf(lines).map(({ reading: { values }, doubt, source }) => ({
      name: values.name,
      phone: values.phone ?? null,
      phone2: values.phone2 ?? null,
      doubt: doubt ?? null,
      source: source.split("\n"),
    }));
  const pasted = (...lines: string[]) => told(typed(...lines));
  /** The same lines as a photo gives them: a tab parts two cells, an empty line is a space on the page. */
  const boxed = (...lines: string[]) =>
    told(lines.flatMap((line, y) => (line ? line.split("\t").map((cell, x) => at(x * 300, y, cell)) : [])));
  const both = (...lines: string[]) => [pasted(...lines), boxed(...lines)];

  /** Every number printed in these lines but a fax and the patient's own, which these made-up pages end in 012x and 019x. */
  const printed = (lines: readonly ScanLine[]) =>
    lines
      .flatMap(({ text }) => text.match(/\(?\d{3}\)?[ -]\d{3}-\d{4}/g) ?? [])
      .filter((number) => !/555-012[34]|555-019\d/.test(number));
  const digits = (text: string) => text.replace(/\D/g, "");
  /** The numbers no row took as its phone and no waiting row shows beside it. */
  const lost = (lines: readonly ScanLine[]) => {
    const rows = told(lines);
    return printed(lines).filter(
      (number) =>
        !rows.some(
          (row) =>
            [row.phone, row.phone2].some((phone) => phone && digits(phone).startsWith(digits(number))) ||
            (row.doubt !== null && row.source.some((line) => line.includes(number))),
        ),
    );
  };

  it.each(CONTACT_PAGES.map((page) => [page.id, page] as const))(
    "leaves no phone of page %s without a row that took it or waits with it",
    (_, page) => {
      expect(printed(page.lines).length).toBeGreaterThan(0);
      expect(lost(page.lines)).toEqual([]);
    },
  );

  it("gives the number under a phone's label, alone on its line, to the contact above", () => {
    for (const label of ["Phone:", "Phone", "Office", "Tel:", "Phone number:"])
      for (const rows of both("Dr. Mira Lark, MD", "Cardiology", label, "(555) 555-0142"))
        expect(rows).toMatchObject([{ name: "Dr. Mira Lark, MD", phone: "(555) 555-0142", doubt: null }]);
    for (const rows of both("Dr. Mira Lark, MD\tCardiology", "Phone:\t(555) 555-0142"))
      expect(rows).toMatchObject([{ phone: "(555) 555-0142", doubt: null }]);
  });

  it("shows the label a number stood under among the row's printed lines", () => {
    expect(pasted("Dr. Mira Lark, MD", "Cardiology", "Phone:", "(555) 555-0142")[0]?.source).toEqual([
      "Dr. Mira Lark, MD",
      "Cardiology",
      "Phone:",
      "(555) 555-0142",
    ]);
  });

  it("gives the patient's number under its label to nobody, over a contact or under one", () => {
    const over = rowsOf(
      typed(
        "Patient: AVERY SAMPLEWOOD",
        "Phone:",
        "(555) 555-0123",
        "Dr. Mira Lark, MD",
        "Cardiology",
        "(555) 555-0142",
      ),
    );
    expect(JSON.stringify(over)).not.toMatch(/0123/);
    expect(over).toMatchObject([{ reading: { values: { phone: "(555) 555-0142" } } }]);
    expect(over[0]?.doubt).toBeUndefined();
    const under = rowsOf(
      typed(
        "Dr. Mira Lark, MD",
        "Cardiology",
        "(555) 555-0142",
        "Patient: AVERY SAMPLEWOOD",
        "Phone:",
        "(555) 555-0123",
      ),
    );
    expect(JSON.stringify(under)).not.toMatch(/0123/);
    expect(under).toMatchObject([{ reading: { values: { phone: "(555) 555-0142" }, unsure: [] } }]);
    expect(under[0]?.doubt).toBeUndefined();
  });

  it("gives a number a kind of place labels to the place of that kind", () => {
    for (const rows of both("Lark Family Pharmacy", "12 Sample Rd", "Pharmacy: (555) 555-0142"))
      expect(rows).toMatchObject([{ name: "Lark Family Pharmacy", phone: "(555) 555-0142", doubt: null }]);
    for (const rows of both("Lark Family Pharmacy", "12 Sample Rd", "Pharmacy:", "(555) 555-0142"))
      expect(rows).toMatchObject([{ phone: "(555) 555-0142", doubt: null }]);
    for (const rows of both("Lark Family Clinic", "Clinic: (555) 555-0142"))
      expect(rows).toMatchObject([{ phone: "(555) 555-0142", doubt: null }]);
  });

  it("gives a pharmacy's number to no clinician above it, who waits with the line shown", () => {
    for (const lines of [
      ["Dr. Mira Lark, MD", "Cardiology", "Pharmacy: (555) 555-0142"],
      ["Dr. Mira Lark, MD", "Cardiology", "Pharmacy:", "(555) 555-0142"],
      ["Dr. Mira Lark, MD", "Cardiology", "Pharmacy", "(555) 555-0142"],
      ["Dr. Mira Lark, MD\tCardiology", "Pharmacy:\t(555) 555-0142"],
    ])
      for (const rows of both(...lines)) {
        expect(rows).toMatchObject([{ name: "Dr. Mira Lark, MD", phone: null, doubt: "unsure" }]);
        expect(rows[0]?.source.join(" ")).toContain("(555) 555-0142");
      }
    // Their own number stays theirs, whichever comes first.
    for (const lines of [
      ["Dr. Mira Lark, MD", "Phone: (555) 555-0101", "Pharmacy: (555) 555-0142"],
      ["Dr. Mira Lark, MD", "Pharmacy: (555) 555-0142", "Phone: (555) 555-0101"],
    ])
      for (const rows of both(...lines))
        expect(rows).toMatchObject([{ phone: "(555) 555-0101", doubt: "unsure" }]);
  });

  it("takes a number for no place's name and no specialty, whatever its label", () => {
    for (const label of ["Clinic", "Department", "Location"]) {
      const [row] = rowsOf(typed("Dr. Mira Lark, MD", "Cardiology", `${label}: (555) 555-0142`));
      expect(row?.reading.values).not.toHaveProperty("placeName");
      expect(row?.reading.values.specialty).toBe("Cardiology");
      expect(row?.doubt).toBe("unsure");
    }
  });

  it("fills the phone from a number under a label it doesn't know, and the row waits", () => {
    for (const lines of [
      ["Dr. Mira Lark, MD", "Cardiology", "To schedule: (555) 555-0142"],
      ["Dr. Mira Lark, MD", "Cardiology", "Contact information:", "(555) 555-0142"],
    ])
      for (const rows of both(...lines))
        expect(rows).toMatchObject([{ phone: "(555) 555-0142", doubt: "unsure" }]);
    // Their own number, further down, is the one kept.
    expect(pasted("Dr. Mira Lark, MD", "To schedule: (555) 555-0142", "Phone: (555) 555-0101")).toMatchObject(
      [{ phone: "(555) 555-0101", doubt: "unsure" }],
    );
  });

  it("leaves the first contact waiting with a number that stands over it", () => {
    for (const top of ["(555) 555-0142", "Phone: (555) 555-0142", "Main line (555) 555-0142"])
      for (const rows of both(top, "Dr. Mira Lark, MD", "Cardiology", "", "Dev Okafor, NP", "Neurology")) {
        expect(rows).toMatchObject([
          { name: "Dr. Mira Lark, MD", phone: null, doubt: "unsure" },
          { name: "Dev Okafor, NP", phone: null, doubt: null },
        ]);
        expect(rows[0]?.source).toContain(top);
      }
  });

  it("leaves the contact above waiting with a number that stands apart from every contact", () => {
    // A space over the line, on a photo: it is no wrapped line of the contact above.
    const apart = boxed(
      "Dr. Mira Lark, MD",
      "Cardiology",
      "(555) 555-0101",
      "",
      "",
      "Pharmacy: (555) 555-0142",
      "",
      "",
      "Dev Okafor, NP",
      "Neurology",
      "(555) 555-0143",
    );
    expect(apart).toMatchObject([
      { name: "Dr. Mira Lark, MD", phone: "(555) 555-0101", doubt: "unsure" },
      { name: "Dev Okafor, NP", phone: "(555) 555-0143", doubt: null },
    ]);
    expect(apart[0]?.source).toContain("Pharmacy: (555) 555-0142");
    // The same number printed again at the page's foot is somebody's already: nobody waits for it.
    expect(
      boxed("Dr. Mira Lark, MD", "Cardiology", "(555) 555-0101", "", "", "Questions? Call (555) 555-0101."),
    ).toMatchObject([{ phone: "(555) 555-0101", doubt: null }]);
  });

  it("fills the phone of a contact with none from a phone's line that stands apart under it, in doubt", () => {
    for (const line of ["Phone: (555) 555-0142", "(555) 555-0142"]) {
      const rows = rowsOf([
        at(0, 0, "Dr. Mira Lark, MD"),
        at(0, 1, "Cardiology"),
        at(0, 4, line),
        at(0, 7, "Dev Okafor, NP"),
        at(0, 8, "Neurology"),
        at(0, 9, "(555) 555-0143"),
      ]);
      expect(rows).toMatchObject([
        { reading: { values: { phone: "(555) 555-0142" }, unsure: ["phone"] }, doubt: "unsure" },
        { reading: { values: { phone: "(555) 555-0143" }, unsure: [] } },
      ]);
      expect(rows[0]?.source.split("\n")).toContain(line);
      expect(rows[1]?.doubt).toBeUndefined();
    }
  });

  it("keeps a second number under one contact out of nobody's sight, and a fax out of everybody's", () => {
    for (const rows of both("Dr. Mira Lark, MD", "Cardiology", "(555) 555-0142", "(555) 555-0101")) {
      expect(rows).toMatchObject([{ phone: "(555) 555-0142", phone2: "(555) 555-0101", doubt: "unsure" }]);
      expect(rows[0]?.source).toContain("(555) 555-0101");
    }
    for (const rows of both("Dr. Mira Lark, MD", "Phone: (555) 555-0142", "", "", "Fax: (555) 555-0199"))
      expect(rows).toMatchObject([{ phone: "(555) 555-0142", doubt: null }]);
    for (const rows of both("Fax:", "(555) 555-0199", "Dr. Mira Lark, MD", "Phone: (555) 555-0142"))
      expect(rows).toMatchObject([{ phone: "(555) 555-0142", doubt: null }]);
  });
});

describe("a place's name over a person", () => {
  const under = (...extra: string[]) =>
    rowsOf(
      [
        "Dr. Ben Test",
        "Neurology",
        "555-010-0199",
        "Maple Family Clinic",
        ...extra,
        "Dr. Ana Sample",
        "Cardiology",
        "Phone: 555-010-0142",
      ].map((text, line) => at(0, line, text)),
    ).find(({ reading }) => reading.values.name?.includes("Ana"));

  it("is that person's place, with no doubt, where the name stands alone", () => {
    expect(under()).toMatchObject({ reading: { values: { placeName: "Maple Family Clinic" } } });
    expect(under()?.doubt).toBeUndefined();
  });

  it.each(["do not call", "No longer sees her"])(
    "leaves the person for a look where a line nobody took stands under the place (%s)",
    (line) => {
      const row = under(line);
      expect(row?.doubt).toBe("unsure");
      expect(row?.byField).toBeUndefined();
      expect(row?.source.split("\n")).toContain(line);
    },
  );

  it.each(["do not call", "no longer here"])(
    "leaves the person for a look where such a line stands beside the place's name, on its row (%s)",
    (line) => {
      const row = rowsOf([
        at(0, 0, "Dr. Ben Test"),
        at(0, 1, "Neurology"),
        at(0, 2, "555-010-0199"),
        at(0, 3, "Maple Family Clinic"),
        at(40, 3, line),
        at(0, 4, "Dr. Ana Sample"),
        at(0, 5, "Cardiology"),
        at(0, 6, "Phone: 555-010-0142"),
      ]).find(({ reading }) => reading.values.name?.includes("Ana"));
      expect(row?.doubt).toBe("unsure");
      expect(row?.byField).toBeUndefined();
    },
  );

  it("keeps a place's fax, knowingly set aside, from holding the person under it", () => {
    const row = rowsOf(
      ["Maple Family Clinic", "Fax: 555-010-0177", "Dr. Ana Sample", "Cardiology", "Phone: 555-010-0142"].map(
        (text, line) => at(0, line, text),
      ),
    ).find(({ reading }) => reading.values.name?.includes("Ana"));
    expect(row?.doubt).toBeUndefined();
  });
});

describe("a number nobody took", () => {
  it("holds its row as a whole though the row's own doubt is in one value", () => {
    const rows = rowsOf(
      ["Dr. Ana Sample", "555-010-0142", "Cardiology", "Notes: call 555-010-0177"].map((text, line) =>
        at(0, line, text),
      ),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.doubt).toBe("unsure");
    expect(rows[0]?.byField).toBeUndefined();
  });
});

describe("a value that only looks sure", () => {
  const H = ["Mira Lark, MD", "Cardiology"];
  const P = "555-201-0100";
  const F = "555-201-0199";
  const C = "555-201-0177";

  it.each([
    ["labels with colons, then the numbers", typed(...H, "Phone:", "Fax:", "Cell:", P, F, C)],
    ["two labels, then two numbers", typed(...H, "Phone:", "Fax:", P, F)],
    ["a second number with no word", typed(...H, `Office ${P}`, F)],
    ["the word at the end of the line before", typed(...H, `Tel: ${P}, Fax`, `${F}, Cell ${C}`)],
    ["the fax's word first of two", typed(...H, `Fax/Phone: ${F}`, P)],
    ["words after the number", typed(...H, `Phone: ${P}`, `${F} is our fax`)],
    ["the fax's letter first of two", typed(...H, `F/P: ${F} / ${P}`)],
    [
      "a list under a heading of faxes",
      typed("Referral Fax Numbers", `Mira Lark, MD ${F}`, `Paul Vale, MD ${F}`),
    ],
    [
      "a fax's column first, under a heading no list has",
      typed(
        "Name\tSpecialty\tNight Fax\tNight Phone",
        `Mira Lark, MD\tCardiology\t${F}\t${P}`,
        `Paul Vale, MD\tNeurology\t${F}\t${C}`,
      ),
    ],
    [
      "labels half a line off their numbers",
      [
        at(20, 0, H[0]!),
        at(20, 1, H[1]!),
        ...[P, F, C].map((number, i) => at(20, 3 + i, number)),
        ...["Office", "Fax", "Cell"].map((label, i) => at(200, 3.5 + i, label)),
      ],
    ],
  ])("never shows a fax as surely a phone: %s", (_, lines) => {
    for (const { reading, doubt } of rowsOf(lines)) {
      const { phone, phone2 } = reading.values;
      if (phone === F) expect(reading.unsure).toContain("phone");
      if (phone2 === F) expect(reading.unsure).toContain("phone2");
      if (phone === F || phone2 === F) expect(doubt).toBe("unsure");
    }
  });

  it.each([
    ["a mark between each label and its number", typed(...H, `p | ${P}   f | ${F}`)],
    ["a mark between each number and its label", typed(...H, `${P} • p   ${F} • f`)],
    ["each word after its number, a mark between the two", typed(...H, `${P} office | ${F} fax`)],
    ["a picture of a fax machine", typed(...H, P, `📠 ${F}`)],
    [
      "labels in one column and numbers in the next, the letters under the name",
      [
        at(20, 0, "Mira Lark"),
        at(20, 1, "MD, FACC"),
        at(20, 2, "Cardiology"),
        at(20, 4, "Phone:"),
        at(130, 4, P),
        at(20, 5, "Fax:"),
        at(130, 5, F),
      ],
    ],
  ])("leaves the fax out and the phone sure: %s", (_, lines) => {
    const rows = rowsOf(lines);
    expect(rows).toMatchObject([{ reading: { values: { phone: P } } }]);
    expect(rows[0]?.doubt).toBeUndefined();
    expect(JSON.stringify(rows[0]?.reading)).not.toContain(F);
  });

  it("takes a practice called by its specialty for where they work, where no title stands", () => {
    expect(one("Mira Lark, MD", "Lakeside Family Medicine", P)).toMatchObject([
      { values: { placeName: "Lakeside Family Medicine" }, doubt: null },
    ]);
    const [guessed] = rowsOf(typed("Mira Lark, MD", "Kestner Pediatrics", P));
    expect(guessed?.reading).toMatchObject({
      values: { placeName: "Kestner Pediatrics" },
      unsure: ["placeName"],
    });
    for (const specialty of [
      "Radiation Oncology",
      "Plastic Surgery",
      "Colon and Rectal Surgery",
      "Speech-Language Pathology",
      "Ginecología y Obstetricia",
      "Women's Health",
    ])
      expect(one("Mira Lark, MD", specialty, P)).toMatchObject([{ values: { specialty }, doubt: null }]);
  });

  it("asks about a place that may be an insurer's, a promise, or somebody's job", () => {
    const home = ["12 Oak Street", "Marrow Falls, EX 00012", `Phone: ${P}`];
    for (const lines of [
      [...H, ...home, "Blue Shield Health Partners"],
      [...H, ...home, "Lakeside Imaging Center"],
      [...H, "Quality Dental Care", ...home],
      [...H, "Medical Assistant: Robin", ...home],
      [...H, "Formerly Lark Heart Clinic", ...home],
    ])
      expect(one(...lines)[0]?.doubt).toBe("unsure");
    // (Called as the card's own email is, it is theirs.)
    expect(one(...H, ...home, "mira@marrowheart.example", "Marrow Heart Clinic")).toMatchObject([
      { values: { placeName: "Marrow Heart Clinic" }, doubt: null },
    ]);
  });

  it("keeps what somebody does where the numbers follow on its line", () => {
    for (const line of [`Cardiology P: ${P} F: ${F}`, `Cardiology Phone/Fax: ${P}`])
      expect(one("Mira Lark, MD", line)).toMatchObject([
        { values: { specialty: "Cardiology", phone: P }, doubt: null },
      ]);
    expect(
      one(`Mira Lark, MD Cardiology ........ ${P}`, `Paul Vale, MD, Neurology P ${C} F ${F}`),
    ).toMatchObject([
      { values: { name: "Mira Lark, MD", specialty: "Cardiology", phone: P }, doubt: null },
      { values: { name: "Paul Vale, MD", specialty: "Neurology", phone: C }, doubt: null },
    ]);
    expect(one(`Robin Vale, RDH | Dental Hygienist | ${P}`)).toMatchObject([
      { values: { specialty: "Dental Hygienist" }, doubt: null },
    ]);
  });

  it("asks about a practice on a list that a title no list has could be, and about a job or a membership", () => {
    const next = ["Paul Vale, MD", "Neurology", C];
    const [first] = rowsOf(
      typed("Mira Lark, PA-C", "Physician Assistant", "Kestner Orthopedics", P, ...next),
    );
    expect(first?.reading).toMatchObject({
      values: { specialty: "Physician Assistant", placeName: "Kestner Orthopedics" },
      unsure: ["placeName"],
    });
    expect(one("Mira Lark, DDS", "Practice Owner", P)[0]?.values.placeName).toBeUndefined();
    for (const line of [
      "American Dental Association",
      "Medical Arts Building",
      "Woman Owned Dental Practice",
    ])
      expect(one(...H, line, P)[0]?.doubt).toBe("unsure");
  });

  it("asks whose a number is that stands over the names, or once under them all", () => {
    const over = rowsOf(typed(P, "Mira Lark, MD", "Cardiology", C, "Paul Vale, MD", "Neurology"));
    expect(over[0]?.reading.unsure).toContain("phone");
    const under = rowsOf(
      typed("Mira Lark, MD - Cardiology", "Paul Vale, MD - Neurology", `Appointments: ${P}`),
    );
    expect(under[1]?.reading).toMatchObject({ values: { phone: P }, unsure: ["phone"] });
  });

  it("asks about two addresses on one line", () => {
    const [row] = rowsOf(
      typed(...H, "12 Oak Street, Dunmore, OH 45012 • 90 Elm Avenue, Kestrel, OH 45013", `Phone: ${P}`),
    );
    expect(row?.reading.unsure).toContain("address");
  });

  it.each([
    ["two spaces", "Tel (555)  555-0100   Fax (555)  555-0199", "(555) 555-0100"],
    ["spaces in the brackets", "Phone ( 555 ) 555-0100 Fax ( 555 ) 555-0199", "(555) 555-0100"],
    ["one bracket", "555) 555-0100", "(555) 555-0100"],
    ["a slash between spaces", "Tel. 555 / 555-0100   Fax 555 / 555-0199", "555-555-0100"],
    ["dots in the middle", "555•555•0100", "555.555.0100"],
    ["a letter's dot", "P.555-555-0100  F.555-555-0199", "555-555-0100"],
    ["an extension right after its x", "555-555-0100 x204", "555-555-0100 x204"],
  ])("reads a whole number with its area code apart: %s", (_, line, phone) => {
    const [row, ...more] = one(...H, line);
    expect(more).toEqual([]);
    expect(row).toMatchObject({ values: { phone }, doubt: null });
    expect(row?.values.phone2).toBeUndefined();
  });

  it("lets go of a fax that says whose it is, and keeps a number's own label that is a job", () => {
    for (const fax of [`Referral Fax: ${F}`, "Medical Records Fax: (555) 555-0199"])
      expect(one(...H, `Tel ${P}`, fax)).toMatchObject([{ values: { phone: P }, doubt: null }]);
    expect(one(...H, `Office: ${P}`, `Case manager: ${C}`)).toMatchObject([
      { values: { phone: P, phone2: C, phone2Label: "Case manager" }, doubt: null },
    ]);
  });

  it("takes no unit's number for an area code, and no digits it can't place for a label", () => {
    expect(one(...H, "Suite 555 / 555-0100")[0]).toMatchObject({
      values: { phone: "555-0100" },
      doubt: "unsure",
    });
    expect(one(...H, "555, 555-0100")[0]?.doubt).toBe("unsure");
    expect(one(...H, `F 24/7 ${F}`)[0]?.values.phone).toBeUndefined();
  });

  it("asks about somebody else's job, and about a number that is a licence's or somebody else's", () => {
    for (const job of [
      "Pat Sample, Office Manager",
      "PAT SAMPLE, RECEPTIONIST",
      "Pat Sample Surgery Scheduler",
    ])
      expect(rowsOf(typed("Mira Lark, MD", job, P))[0]?.reading.unsure).toContain("specialty");
    for (const line of ["Lic. #555-0133", `Crisis Lifeline ${C}`, `Secretary Pat Sample ${C}`])
      expect(rowsOf(typed(...H, line, `Phone ${P}`))[0]?.reading.unsure).toContain("phone");
  });

  it.each([
    "Lane Vale, R.Ph.",
    "Lane Vale, L.Ac.",
    "Lane Vale, N.D.",
    "Lane Vale, LSW",
    "Lane Vale, M.A., CCC-SLP",
    "Lane Vale, DDS, MS",
    'Robin "Rob" Vale, MD',
    "Robin (Rob) Vale, MD",
  ])("knows a person by letters with dots, letters beside letters, and a nickname: %s", (name) => {
    expect(one(name, "Whitcomb Hospital", P)).toMatchObject([
      { values: { name, placeName: "Whitcomb Hospital", phone: P }, doubt: null },
    ]);
  });

  it("reads a job that starts with its word, and a street with a number for a name", () => {
    expect(one("Lane Vale, LSW", "Director of Admissions", P)).toMatchObject([
      { values: { specialty: "Director of Admissions" }, doubt: null },
    ]);
    expect(one(...H, "1200 5th Avenue", "Faketown, EX 00012", P)).toMatchObject([
      { values: { address: "1200 5th Avenue\nFaketown, EX 00012" }, doubt: null },
    ]);
    expect(one(...H, "Example Medical Plaza", P)[0]?.doubt).toBe("unsure");
  });

  it("gives what somebody does to the name under it, on a list that prints it there", () => {
    const list = ["Cardiology", "Mira Lark, MD", "Maple Heart Clinic", P, "Neurology", "Paul Vale, MD", C];
    expect(one("Care Team", ...list, "Case Manager", "Ana Vale, RN", "555-555-0103")).toMatchObject([
      { values: { name: "Mira Lark, MD", specialty: "Cardiology", phone: P }, doubt: null },
      { values: { name: "Paul Vale, MD", specialty: "Neurology", phone: C }, doubt: null },
      { values: { name: "Ana Vale, RN", specialty: "Case Manager" }, doubt: null },
    ]);
    // (With nothing between them, the first may head the page.)
    for (const row of rowsOf(typed("Cardiology", "Mira Lark, MD", "Neurology", "Paul Vale, MD")))
      expect(row.reading.unsure).toEqual(["specialty"]);
  });

  it.each([
    "Comprehensive Dental Care",
    "Pain-Free Dental Care",
    "State-Of-The-Art Dental Care",
    "Dental Implants & Veneers",
    "Medical & Surgical Eye Care",
    "Accepting New Dental Patients",
    "Medicare & Medical Accepted",
    "American Board of Dental Sleep Medicine",
  ])("asks about what a practice offers, where its name may stand: %s", (line) => {
    const [row] = rowsOf(typed("Mira Lark, DDS", "General Dentistry", line, P));
    expect(row?.reading.unsure).toContain("placeName");
  });

  it("still knows a practice by a name of its own before what it offers", () => {
    for (const placeName of ["Bright Harbor Dental Care", "Pacific Dental Care", "Lakeside Hospital"])
      expect(one("Mira Lark, DDS", "General Dentistry", placeName, P)).toMatchObject([
        { values: { placeName }, doubt: null },
      ]);
  });

  it("reads a practice, what is done there and the name under them as one contact", () => {
    expect(one("Lakeside Medical Group", "Internal Medicine & Pediatrics", "Mira Lark, MD", P)).toMatchObject(
      [
        {
          values: {
            name: "Mira Lark, MD",
            specialty: "Internal Medicine & Pediatrics",
            placeName: "Lakeside Medical Group",
          },
          doubt: null,
        },
      ],
    );
    expect(one("Lakeside Hospice", "& Palliative Care", "Mira Lark, MD", P)).toMatchObject([
      { values: { name: "Mira Lark, MD", placeName: "Lakeside Hospice & Palliative Care" } },
    ]);
  });

  it("tells the office's lines for patients, and its jobs, from the patient's own", () => {
    expect(one(...H, `Patient Appointments: ${P}`, `Fax: ${F}`)).toMatchObject([
      { values: { phone: P, phoneLabel: "Patient Appointments" }, doubt: null },
    ]);
    expect(one("Mira Lark, RN", "Patient Care Coordinator", P)).toMatchObject([
      { values: { specialty: "Patient Care Coordinator", phone: P }, doubt: null },
    ]);
    expect(one("Patient Jane Example", `Patient Phone ${C}`, ...H, P)).toMatchObject([
      { values: { name: "Mira Lark, MD", phone: P }, doubt: null },
    ]);
  });

  it("takes a number's own label for no specialty and no practice", () => {
    for (const label of ["Surgery Scheduling", "Hospice Office", "Pharmacist Line"]) {
      const [row] = rowsOf(typed(...H, `${label} ${P}`));
      expect(row?.reading).toMatchObject({
        values: { specialty: "Cardiology", phone: P, phoneLabel: label },
      });
      expect(row?.reading.values.placeName).toBeUndefined();
      expect(row?.reading.unsure).toEqual(["phone"]);
    }
    const list = rowsOf(typed(...H, P, "Paul Vale, MD", "Family Medicine", "Nurse Advice Line", C));
    expect(list[1]).toMatchObject({ reading: { values: { specialty: "Family Medicine" } }, doubt: "unsure" });
  });

  it("leaves a certificate out where the specialty is said", () => {
    for (const line of [
      "Diplomate, American Board of Internal Medicine",
      "Board Certified in Internal Medicine",
    ])
      expect(one(...H, line, P)).toMatchObject([{ values: { specialty: "Cardiology" }, doubt: null }]);
  });

  it("reads a name, its letters and a job with nothing between them", () => {
    expect(one("Mira Lark RN Case Manager", P)).toMatchObject([
      { values: { name: "Mira Lark RN", specialty: "Case Manager", phone: P }, doubt: null },
    ]);
  });

  it("keeps further letters with the name, before a dash and a job", () => {
    expect(one("Ruth Vale RN CWOCN - Wound Care Nurse", P)).toMatchObject([
      { values: { name: "Ruth Vale RN CWOCN", specialty: "Wound Care Nurse" } },
    ]);
  });

  it("reads a table that starts with what they do, and one whose Office is a number", () => {
    const rows = [`Cardiologist\tMira Lark, MD\t${P}`, `Pediatric Dentistry\tPaul Vale, DDS\t${C}`];
    for (const lines of [rows, ["Role\tName\tPhone", ...rows]])
      expect(one(...lines)).toMatchObject([
        { values: { name: "Mira Lark, MD", specialty: "Cardiologist", phone: P }, doubt: null },
        { values: { name: "Paul Vale, DDS", specialty: "Pediatric Dentistry", phone: C }, doubt: null },
      ]);
    expect(one("Name\tOffice\tFax", `Mira Lark, MD\t${P}\t${F}`, `Paul Vale, MD\t${C}\t${F}`)).toMatchObject([
      { values: { phone: P }, doubt: null },
      { values: { phone: C }, doubt: null },
    ]);
  });

  it("takes no postcode, date or hours under a phone's label for a number", () => {
    const office = "Office: 12 Oak St, Faketown, EX 00012-1201";
    const address = "12 Oak St, Faketown, EX 00012-1201";
    for (const lines of [
      [office, `Phone: ${P}`],
      [`Direct: ${P}`, office],
      [office, P],
    ])
      expect(one(...H, ...lines)).toMatchObject([{ values: { phone: P, address }, doubt: null }]);
    expect(one(...H, office)[0]?.values.phone).toBeUndefined();
    expect(one(...H, "12 Oak St", "Faketown, EX 00012-1201", `Fax: ${F}`)[0]?.values.phone).toBeUndefined();
    for (const line of ["Office: 830 - 1700 M-F", "Appointments: 01-12-2027"])
      expect(one(...H, line, `Phone: ${P}`)[0]?.values).toMatchObject({ phone: P });
  });

  it("asks about a second number whose only word is an E, a fax's F read wrong", () => {
    for (const lines of [[`P: ${P}`, `E: ${F}`], [`T: ${P} E: ${F}`], [P, `No. ${F}`]])
      expect(rowsOf(typed(...H, ...lines))[0]?.reading.unsure).toContain("phone2");
  });

  it.each([
    ["Mira Lark, DDS, Inc.", "General Dentistry"],
    ["MIRA LARK, DDS, MS", "ORTHODONTICS"],
    ["MIRA LARK, MD, FACOG", "OBSTETRICS & GYNECOLOGY"],
    ["Mira Lark, M.D.", "Médico Internista"],
  ])("keeps the letters with the name, and no title in it: %s", (name, specialty) => {
    expect(one(name, specialty, P)).toMatchObject([{ values: { name, specialty, phone: P }, doubt: null }]);
  });

  it("reads a practice in capitals over three lines", () => {
    expect(
      one("LAKESIDE", "ORTHOPEDIC", "ASSOCIATES", "Mira Lark, MD", "Internal Medicine", P),
    ).toMatchObject([
      { values: { name: "Mira Lark, MD", placeName: "LAKESIDE ORTHOPEDIC ASSOCIATES" }, doubt: null },
    ]);
  });

  it("reads a Spanish title after a comma, letters in brackets, and pronouns", () => {
    expect(one("Mira Lark, M.D., Médico Internista", P)).toMatchObject([
      { values: { name: "Mira Lark, M.D.", specialty: "Médico Internista" }, doubt: null },
    ]);
    expect(one("Mira Lark, MSW (LCSW)", P)[0]?.values.name).toBe("Mira Lark, MSW (LCSW)");
    expect(one("Mira Lark, MD (she/her)", "Cardiology", P)).toMatchObject([
      { values: { name: "Mira Lark, MD", specialty: "Cardiology" }, doubt: null },
    ]);
  });

  it("keeps a hospital's switchboard on its doctor's card", () => {
    const [row, ...more] = rowsOf(typed(...H, "Lark Heart Clinic", `Hospital Main ${C}`, `Direct ${P}`));
    expect(more).toEqual([]);
    expect(row?.reading).toMatchObject({
      values: { phone: P, phone2: C, phone2Label: "Hospital Main" },
      unsure: ["phone2"],
    });
  });

  it.each([
    "Individual, Couple & Group Therapy",
    "Individual, Family and Group Counseling",
    "PRACTICE LIMITED TO ENDODONTICS",
    "Breast Imaging",
    "Work Injury Rehabilitation",
    "Attending Physician, St. Brendan's Hospital",
  ])("asks about what somebody does where the practice may stand: %s", (line) => {
    expect(rowsOf(typed("Mira Lark, LCSW", line, P))[0]?.reading.unsure).toContain("placeName");
  });

  it("takes no town and no practice for opening hours", () => {
    expect(one(...H, "12 Oak Street", "Marietta, Georgia 30060", P)).toMatchObject([
      { values: { address: "12 Oak Street\nMarietta, Georgia 30060" }, doubt: null },
    ]);
    expect(one(...H, "Open Door Health Center", P)).toMatchObject([
      { values: { placeName: "Open Door Health Center" }, doubt: null },
    ]);
    expect(one("Sun Valley Medical Center, Suite 200", ...H, P)).toMatchObject([
      { values: { placeName: "Sun Valley Medical Center, Suite 200" }, doubt: null },
    ]);
    for (const hours of ["Mon-Fri 8:00-5:00", "Open Mon to Thu 8-5", "Closed Wednesdays", "Sat 9 am - 12 pm"])
      expect(one(...H, hours, P)[0]?.doubt).toBeNull();
    for (const note of ["Closed permanently May 2026", "Monday June 1 we move to 90 Elm Avenue"])
      expect(one(...H, note, P)[0]?.doubt).toBe("unsure");
  });

  it("waits where an email was printed and none could be read", () => {
    expect(one(...H, P, "mira lark@larkheart.example")[0]?.doubt).toBe("unsure");
  });

  it("reads a table's column of practices as part of each row", () => {
    const row = (line: number, ...cells: string[]) =>
      cells.map((text, i) => at([0, 270, 530, 830][i]!, line, text));
    expect(
      asRead([
        ...row(0, "Provider", "Specialty", "Location", "Phone"),
        ...row(2, "Mira Lark, MD", "Cardiology", "Lark Heart Clinic", P),
        ...row(4, "Paul Vale, MD", "Neurology", "Vale Neuro Center", C),
      ]),
    ).toMatchObject([
      { values: { name: "Mira Lark, MD", placeName: "Lark Heart Clinic", phone: P }, doubt: null },
      { values: { name: "Paul Vale, MD", placeName: "Vale Neuro Center", phone: C }, doubt: null },
    ]);
    // (With no headings, four cells a row say the same.)
    expect(
      one(
        `Mira Lark, MD\tCardiology\tLark Heart Clinic\t${P}`,
        `Paul Vale, MD\tNeurology\tVale Neuro Center\t${C}`,
      ),
    ).toMatchObject([
      { values: { placeName: "Lark Heart Clinic", phone: P }, doubt: null },
      { values: { placeName: "Vale Neuro Center", phone: C }, doubt: null },
    ]);
  });

  it("reads a table that starts with what they do and says where they work, with no number and no heading", () => {
    const rows = [
      "PCP\tMira Lark, MD\tMaple Example Clinic",
      "Cardiologist\tPaul Vale, NP\tVale Heart Center",
    ];
    for (const lines of [rows, ["Role on team\tWho\tWhere", ...rows]])
      expect(one(...lines)).toMatchObject([
        {
          values: { name: "Mira Lark, MD", specialty: "PCP", placeName: "Maple Example Clinic" },
          doubt: null,
        },
        {
          values: { name: "Paul Vale, NP", specialty: "Cardiologist", placeName: "Vale Heart Center" },
          doubt: null,
        },
      ]);
  });

  it("loses no one beside a role no list has, where its column's heading says it is one", () => {
    for (const name of ["Paul Vale, NP", "Paul Vale"])
      expect(
        one(
          "Role\tName\tClinic\tPhone",
          `PCP\tMira Lark, MD\tMaple Example Clinic\t${P}`,
          `Heart doctor\t${name}\tVale Heart Center\t${C}`,
        ),
      ).toMatchObject([
        { values: { name: "Mira Lark, MD", phone: P }, doubt: null },
        {
          values: { name, specialty: "Heart doctor", placeName: "Vale Heart Center", phone: C },
          doubt: null,
        },
      ]);
  });

  it.each([
    "Laser Dentistry",
    "Emergency Dental Service",
    "White Fillings & Dental Crowns",
    "Digital Imaging",
    "Dental Care With A Gentle Touch",
    "Dental Excellence Since 1985",
    "Better Health Starts Here",
    "Post-Surgical Rehab",
    "Hands On Rehab",
    "Private Duty Home Care",
    "Licensed & Bonded Home Care",
    "Egresada Del Hospital Arce",
    "Men's Sexual Health",
    "Delta Dental Premier",
    "Dove Shopping Center",
    "On-Site Lab & Imaging",
  ])("asks about a practice whose name nothing proves: %s", (line) => {
    for (const lines of [
      ["Mira Lark, MD", "Cardiology", line, P],
      ["Mira Lark, MD", "Cardiology", P, line],
    ])
      expect(one(...lines)[0]?.doubt).toBe("unsure");
  });

  it.each([
    "Maple Dentistry",
    "Westfield Pediatrics",
    "Three Rivers Heart & Vascular",
    "Kestner Family Medicine",
    "Kestner Cancer Center",
    "Digestive Health Specialists",
    "The Neurology Center",
    "Women's Care of Cedar County",
  ])("is sure of a practice with a name of its own, or a kind only a practice has: %s", (line) => {
    expect(one("Mira Lark, MD", "Cardiology", line, P)).toMatchObject([
      { values: { placeName: line, phone: P }, doubt: null },
    ]);
  });

  it("is sure of a practice its own card names again: the town, the website, the person", () => {
    for (const more of [["12 Oak Street", "Kestner, EX 00012"], ["www.kestnerdental.example"]])
      expect(one("Mira Lark, DDS", "General Dentistry", "Kestner Dental", P, ...more)[0]?.doubt).toBeNull();
    expect(one("Mira Kestner, DDS", "General Dentistry", "Kestner Dental", P)[0]?.doubt).toBeNull();
    expect(one("Mira Lark, DDS", "General Dentistry", "Kestner Dental", P)[0]?.doubt).toBe("unsure");
  });

  it("keeps another country's code with its number, and asks about digits that may be one", () => {
    for (const number of ["+52 555 555 0100", "+52 1 555 555 0100", "+34 555 555 010", "01 (555) 555-0100"])
      for (const label of ["", "Tel. ", "Cel: "])
        expect(one("Dra. Ana Pino", "Pediatra", `${label}${number}`)).toMatchObject([
          { values: { phone: number }, doubt: null },
        ]);
    for (const line of ["Tel. 52 555 555 0100", "Tel: 555 555-010"])
      expect(one("Dra. Ana Pino", "Pediatra", line)[0]?.doubt).toBe("unsure");
  });

  it("marks every number where two addresses stand on one card", () => {
    const [row] = rowsOf(
      typed(...H, "12 Oak St", "Cedar Bluff, EX 00012", P, "40 Elm Ave", "Dove Bend, EX 00013", C),
    );
    expect(row?.reading.unsure).toEqual(expect.arrayContaining(["address", "phone", "phone2"]));
  });

  it("asks about a post joined in front of what they do, and about where joined behind it", () => {
    for (const lines of [
      ["Medical Director", "Family Medicine"],
      ["Social Worker", "Department of Social Work"],
    ])
      expect(rowsOf(typed("Mira Lark, MD", ...lines, P))[0]?.reading.unsure).toContain("specialty");
  });

  it("asks about a second number under a nurse where the doctor over them has none", () => {
    const nurse = ["Robin Example, RN", "Nurse Navigator", `Office: ${P}`, `Scheduling: ${C}`];
    const next = ["Ana Pine, LCSW", "Social Worker", F];
    const rows = rowsOf(typed("Mira Lark, MD", "Medical Oncologist", ...nurse, ...next));
    expect(rows[1]?.reading).toMatchObject({ values: { phone: P, phone2: C }, unsure: ["phone2"] });
    const [, sure] = rowsOf(typed("Mira Lark, MD", "Oncology", "555-555-0104", ...nurse, ...next));
    expect(sure?.reading.unsure).toEqual([]);
  });

  it("reads a pharmacy with its shop's number, and streets said in words or by a county's grid", () => {
    expect(one(...H, P, "Walden Pharmacy #1042", C)).toMatchObject([
      { values: { name: "Mira Lark, MD", phone: P } },
      { values: { name: "Walden Pharmacy #1042", phone: C }, doubt: null },
    ]);
    for (const street of ["One Medical Plaza, Suite 410", "N48W16866 Lisbon Road", "600 N Main"])
      expect(one(...H, street, "Marrow Falls, EX 00012", P)).toMatchObject([
        { values: { address: `${street}\nMarrow Falls, EX 00012` }, doubt: null },
      ]);
  });

  it("lets a card's usual asides pass", () => {
    for (const aside of [
      "Board Certified",
      "Se habla español",
      "New Patients Welcome",
      "Hours by appointment",
    ])
      expect(one(...H, P, aside)[0]?.doubt).toBeNull();
  });

  it("takes every number a fax's word goes on over for a fax's", () => {
    for (const more of [", ", " or ", " & ", "/", " - "]) {
      const [row] = one(...H, `Phone ${P}`, `Fax ${F}${more}${C}`);
      expect(row?.values).not.toHaveProperty("phone2");
      expect(row?.doubt).toBeNull();
    }
    // (With only room between them, it may be a phone's own column.)
    expect(one(...H, `Fax ${F}  ${P}`)).toMatchObject([{ values: { phone: P }, doubt: "unsure" }]);
  });

  it("asks about a number under somebody else's name or job", () => {
    for (const label of ["Nurse Pam", "Surgery Scheduler"])
      expect(rowsOf(typed(...H, `Phone: ${P}`, `${label}: ${C}`))[0]?.reading.unsure).toContain("phone2");
    expect(one("Lark Home Health", "Nurse Eve Stone", P)[0]?.values).not.toHaveProperty("specialty");
  });

  it("makes no contact of a certificate, a firm's name, a building or a neighbourhood", () => {
    const home = ["47 Larch St", "Belfry, OH 45077"];
    expect(one("Lark Heart Clinic", ...H, ...home, P, "Board Certified, Cardiology")).toMatchObject([
      { values: { placeName: "Lark Heart Clinic", phone: P }, doubt: null },
    ]);
    expect(one(...H, P, "Tidewater Heart, PA", ...home)).toMatchObject([
      { values: { name: "Mira Lark, MD", placeName: "Tidewater Heart, PA", phone: P } },
    ]);
    expect(one(...H, P, "Mira Lark, MD, PA", ...home)).toMatchObject([
      { values: { name: "Mira Lark, MD", phone: P, address: home.join("\n") }, doubt: null },
    ]);
    for (const address of [
      ["47 Larch St", "Medical Arts Building", "Belfry, OH 45077"],
      ["Calle Alerce #47", "Col. Centro, C.P. 45077", "Belfry, Jalisco"],
      ["Calle Alerce #47", "Col. Centro", "45077 Belfry, Jal."],
      ["Suite 6", "47 Larch St", "Belfry, OH 45077"],
    ])
      expect(one(...H, ...address, P)).toMatchObject([
        { values: { address: address.join("\n"), phone: P }, doubt: null },
      ]);
    expect(one(...H, "25000 patients and counting", ...home, P)[0]?.values.address).toBe(home.join("\n"));
  });

  it.each([
    "Ohio Academy of Family Physicians",
    "Lakeside Hospital Privileges",
    "Falls Prevention Program",
    "Above Riverside Dental",
    "Silver Sneakers Physical Therapy",
    "Advanced Cardiology",
  ])("asks about a line that is no practice's: %s", (line) => {
    expect(one(...H, line, P)[0]?.doubt).toBe("unsure");
  });

  it.each([
    "J.P. Morrow, MD",
    "Thomas J. Finch, Jr., MD",
    "Dr. Nora Vance, Jr.",
    "Nora Vance, LCSW-C",
    "Nora Vance, MBChB",
  ])("reads a name with initials, a Jr. or a state's letters: %s", (name) => {
    expect(one(name, "Cardiology", P)).toMatchObject([{ values: { name, phone: P }, doubt: null }]);
  });

  it("reads a medical assistant, whose letters are a degree's too", () => {
    expect(one("Nora Vance, MA", "Medical Assistant", P)).toMatchObject([
      { values: { name: "Nora Vance, MA", specialty: "Medical Assistant", phone: P }, doubt: null },
    ]);
  });

  it("keeps a person called Heart, and a desk's number", () => {
    expect(one("Robin Heart, MD", "Cardiology", P)).toMatchObject([
      { values: { name: "Robin Heart, MD", phone: P }, doubt: null },
    ]);
    expect(one(...H, `Phone: ${P}`, `Nurse Advice: ${C}`)).toMatchObject([
      { values: { phone: P, phone2: C, phone2Label: "Nurse Advice" }, doubt: null },
    ]);
  });

  it("says a department once", () => {
    expect(one(...H, "Department of Cardiology", "Lark Hospital", P)).toMatchObject([
      { values: { specialty: "Cardiology", placeName: "Lark Hospital" }, doubt: null },
    ]);
  });

  it("ticks a contact only where every line and number of theirs is known for what it is", () => {
    // On a list as on a card, a line nobody took holds the tick of the contact it stands under.
    const list = rowsOf(
      typed(...H, `Phone: ${P}`, "Qvist Farrow Blent", "Tobin Ash, DO", "Neurology", `Phone: ${C}`),
    );
    expect(list.map(({ doubt }) => doubt ?? null)).toEqual(["unsure", null]);
    for (const line of [
      `Cardiology: Dr. Mira Lark ${P}`,
      `Cardiology: Dr. Mira Lark 1-${P}`,
      `Mira Lark, MD, Cardiology P ${P} F ${F}`,
      `Mira Lark, MD (Lark Heart Clinic) ${P}`,
      `Pharmacy: Maple Drugs ${P}`,
    ])
      expect(
        rowsOf(typed("Care Team", line, `Neurology: Tobin Ash, DO ${C}`)).map(({ doubt }) => doubt),
      ).toEqual([undefined, undefined]);
    // Only a contact's one number may stand without a word.
    expect(one(...H, P)[0]?.doubt).toBeNull();
    expect(rowsOf(typed(...H, P, `Cell: ${C}`))[0]?.reading.unsure).toContain("phone");
    expect(one(...H, `Office: ${P}`, `Cell: ${C}`)[0]?.doubt).toBeNull();
    expect(one(...H, "Office", P, "Cell", C)[0]?.doubt).toBeNull();
  });

  it("ticks no one of several people beside one address", () => {
    const beside = (left: string[], right: string[]) =>
      rowsOf(
        left.flatMap((text, i) => [
          at(30, 2 + i * 1.2, text),
          ...(right[i] ? [at(380, 2 + i * 1.2, right[i])] : []),
        ]),
      );
    const address = ["47 Larch St", "Belfry, OH 45077", P];
    for (const left of [
      ["Lark Senior Health", "Mireille Church, MD", "Suzette Marlow, FNP", "Geriatrics"],
      ["Mireille Church, MD", "Suzette Marlow, FNP", "Geriatrics"],
    ])
      expect(beside(left, address).filter(({ doubt }) => !doubt)).toEqual([]);
  });

  it("takes no sentence about a building for a line of the address", () => {
    for (const line of ["Moving to Hayes Tower", "Free parking at Hayes Plaza", "Visit our new campus"]) {
      const [row] = one(...H, line, "47 Larch St", "Belfry, OH 45077", P);
      expect(row?.values.address).toBe("47 Larch St\nBelfry, OH 45077");
    }
  });

  it("leaves the way there out of an address, and asks about it", () => {
    const home = ["47 Larch St", "Belfry, OH 45077"] as const;
    for (const line of [
      "Third door past the Plaza",
      "THIRD DOOR PAST THE PLAZA",
      "2 doors past Main Street",
      "Two blocks from Main Street",
      "1 block north of Oak Ave",
      "Enter through lobby, OK",
      "2nd Floor, Building rear",
      "Col. Toque El Timbre",
      "Left of the tower",
      "Red brick building",
      "Building behind",
      "Local calls",
      "Col. frente al parque",
      "Third door past Plaza, OH",
    ])
      for (const lines of [
        [home[0], line, home[1]],
        [line, ...home],
        [home[0], "Suite 4", line, home[1]],
      ]) {
        const [row] = rowsOf(typed(...H, ...lines, P));
        expect(row?.reading.values.address, line).toBe(lines.filter((one) => one !== line).join("\n"));
        expect(row?.doubt, line).toBe("unsure");
        if (lines[0] === home[0]) expect(row?.reading.unsure, line).toContain("address");
      }
    const beside = `${home[0]}, third door past the Plaza`;
    expect(rowsOf(typed(...H, beside, home[1], P))[0]).toMatchObject({
      reading: { values: { address: `${beside}\n${home[1]}` }, unsure: ["address"] },
      doubt: "unsure",
    });
  });

  it("asks about directions a place's address holds, or a label gives, or that were a page's only address", () => {
    const place = one(
      "Maple Heart Clinic",
      "47 Larch St",
      "2 blocks west of Main Street",
      "Belfry, OH 45077",
      P,
    );
    expect(place).toMatchObject([{ values: { address: "47 Larch St\nBelfry, OH 45077" }, doubt: "unsure" }]);
    expect(one(...H, "Address: Red brick building", "Belfry, OH 45077", P)[0]?.doubt).toBe("unsure");
    const page = one(...H, "Two doors past Oak Street", "Paul Vale, MD, Neurology", "Maple Heart Clinic");
    expect(page.map(({ doubt }) => doubt)).toEqual(["unsure", "unsure"]);
  });

  it("keeps a line that proves itself between a street and its town", () => {
    for (const line of [
      "Suite 300",
      "Unit B-2",
      "Floor two",
      "Building North",
      "Suite III",
      "University Medical Building",
      "Second Floor",
      "Lakeside Medical Plaza",
      "PO Box 12",
    ])
      expect(one(...H, "47 Larch St", line, "Belfry, OH 45077", P)).toMatchObject([
        { values: { address: `47 Larch St\n${line}\nBelfry, OH 45077` }, doubt: null },
      ]);
  });

  it("keeps what may be a building's own name in the address, and asks about it", () => {
    for (const line of ["Hayes Tower", "SMITH BUILDING", "Example Medical Plaza", "Suite ABC"])
      expect(rowsOf(typed(...H, "47 Larch St", line, "Belfry, OH 45077", P))).toMatchObject([
        {
          reading: { values: { address: `47 Larch St\n${line}\nBelfry, OH 45077` }, unsure: ["address"] },
          doubt: "unsure",
        },
      ]);
  });

  it("keeps Washington, DC with no postcode, and asks about it", () => {
    for (const town of ["Washington, DC", "WASHINGTON, DC", "Washington, D.C."])
      for (const street of [["12 Placeholder St NW"], ["12 Placeholder St NW", "Suite 4"]])
        expect(rowsOf(typed(...H, "Maple Heart Clinic", ...street, town, P))).toMatchObject([
          {
            reading: {
              values: { placeName: "Maple Heart Clinic", address: [...street, town].join("\n") },
              unsure: ["address"],
            },
            doubt: "unsure",
          },
        ]);
    // (Under no street, the letters are a chiropractor's.)
    expect(one("Lark Sample, DC", "Chiropractor", P)).toMatchObject([
      { values: { name: "Lark Sample, DC" }, doubt: null },
    ]);
  });

  it("asks about a shared mailbox at a domain nothing on the card names", () => {
    const marked = (email: string) => rowsOf(typed("Lark Heart Clinic", ...H, P, email))[0]?.reading.unsure;
    expect(marked("info@larkheart.example")).toEqual([]);
    expect(marked("info@cardprinthouse.example")).toEqual(["email"]);
    expect(marked("larks.assistant@larkheart.example")).toEqual(["email"]);
  });

  it("asks about a digit before a number of seven", () => {
    expect(one(...H, "Tel 5 555-0188")[0]?.doubt).toBe("unsure");
  });

  it("takes a town in Pennsylvania or Maryland for no person", () => {
    for (const town of ["Troy Hill, PA 15999", "Easton Bay, MD 21699"])
      expect(one("Lark Heart Clinic", ...H, "61 Larch Rd", town, P)[0]).toMatchObject({
        values: { address: `61 Larch Rd\n${town}` },
        doubt: null,
      });
  });

  it("ticks a plain card printed as a photo shows it: one person, their practice, one address, one number", () => {
    const card = (...lines: string[]) =>
      rowsOf(lines.map((text, i) => at(200 - text.length * 5, 1 + i * 1.3 + (i > 1 ? 1 : 0), text)));
    const plain = [...H, "Lark Heart Clinic", "47 Larch St", "Belfry, OH 45077"];
    for (const number of [P, `Phone: ${P}`, `Tel. ${P}`]) {
      const [row, ...more] = card(...plain, number);
      expect(more).toEqual([]);
      expect(row?.reading).toMatchObject({
        values: { placeName: "Lark Heart Clinic", phone: P, address: "47 Larch St\nBelfry, OH 45077" },
        unsure: [],
      });
      expect(row?.doubt).toBeUndefined();
    }
    // With a second number, one may be the person's own and one the practice's.
    expect(card(...plain, `Phone: ${P}`, `Phone: ${C}`)[0]?.doubt).toBe("unsure");
  });

  it("knows an email that holds half of a double name for theirs", () => {
    const lines = ["Lark Family Practice", "Imogen Crabtree-Solano, DO", "Family Medicine", P];
    expect(one(...lines, "icrabtree@lark.example")[0]?.doubt).toBeNull();
    expect(one(...lines, "ana@lark.example")[0]?.doubt).toBe("unsure");
  });
});
