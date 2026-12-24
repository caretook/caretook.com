import type { Ask, Field } from "./modelTry";

// Made up, all of it: no real person, pharmacy, prescriber or prescription. Twelve labels as a scan gathers
// them, each with a reader's fault of one kind, and the questions put to the phone's model about them.

type Label = {
  pharmacy: string;
  phone: string;
  patient: string;
  name: string;
  strength: string;
  form: string;
  directions: readonly [string, string, string];
  rx: string;
  quantity: string;
  refills: string;
  filled: string;
  prescriber: string;
};

const LABELS: readonly Label[] = [
  {
    pharmacy: "MAPLE EXAMPLE PHARMACY",
    phone: "555-0101",
    patient: "ALEX SAMPLE",
    name: "LISINOPRIL",
    strength: "10 MG",
    form: "TABLET",
    directions: ["Take 1 tablet by mouth", "once every morning", "with a glass of water"],
    rx: "4410276",
    quantity: "30",
    refills: "2",
    filled: "03/14/2031",
    prescriber: "R. PLACEHOLDER",
  },
  {
    pharmacy: "Birch Pretend Drugs",
    phone: "555-0102",
    patient: "SAM TESTCASE",
    name: "METFORMIN HCL",
    strength: "500 MG",
    form: "TABLET",
    directions: ["Take 1 tablet by mouth", "twice a day with meals", "do not crush or chew"],
    rx: "7702158",
    quantity: "60",
    refills: "5",
    filled: "11/02/2030",
    prescriber: "N. NOBODY",
  },
  {
    pharmacy: "CEDAR IMAGINARY PHARMACY",
    phone: "555-0103",
    patient: "JO EXAMPLE",
    name: "GABAPENTIN",
    strength: "300 MG",
    form: "CAPSULE",
    directions: ["Take 1 capsule by mouth", "three times a day", "as directed by your doctor"],
    rx: "1289047",
    quantity: "90",
    refills: "1",
    filled: "07/21/2031",
    prescriber: "T. FICTION",
  },
  {
    pharmacy: "ASPEN INVENTED PHARMACY",
    phone: "555-0104",
    patient: "PAT DEMO",
    name: "AMLODIPINE",
    strength: "5 MG",
    form: "TABLET",
    directions: ["Take 1 tablet by mouth", "every day at bedtime", "for blood pressure"],
    rx: "3350912",
    quantity: "30",
    refills: "3",
    filled: "01/09/2032",
    prescriber: "A. MADEUP",
  },
  {
    pharmacy: "WILLOW MOCK PHARMACY",
    phone: "555-0105",
    patient: "LEE NOONE",
    name: "ATORVASTATIN",
    strength: "20 MG",
    form: "TABLET",
    directions: ["Take 1 tablet by mouth", "every evening", "avoid grapefruit juice"],
    rx: "6021934",
    quantity: "90",
    refills: "0",
    filled: "09/30/2030",
    prescriber: "C. INVENTED",
  },
  {
    pharmacy: "ELM STAND-IN DRUGS",
    phone: "555-0106",
    patient: "KIM FILLER",
    name: "SERTRALINE",
    strength: "50 MG",
    form: "TABLET",
    directions: ["Take 1 tablet by mouth", "once daily in the morning", "may be taken with food"],
    rx: "8845203",
    quantity: "30",
    refills: "4",
    filled: "05/17/2031",
    prescriber: "D. PRETEND",
  },
  {
    pharmacy: "OAK SAMPLE PHARMACY",
    phone: "555-0107",
    patient: "RAY ANYBODY",
    name: "OMEPRAZOLE",
    strength: "20 MG",
    form: "CAPSULE",
    directions: ["Take 1 capsule by mouth", "every morning before breakfast", "swallow whole"],
    rx: "2917460",
    quantity: "30",
    refills: "6",
    filled: "12/05/2030",
    prescriber: "E. EXAMPLE",
  },
  {
    pharmacy: "PINE FICTIONAL PHARMACY",
    phone: "555-0108",
    patient: "DANA BLANK",
    name: "LEVOTHYROXINE",
    strength: "75 MCG",
    form: "TABLET",
    directions: ["Take 1 tablet by mouth", "every morning on an empty stomach", "30 minutes before eating"],
    rx: "5563081",
    quantity: "90",
    refills: "1",
    filled: "02/26/2032",
    prescriber: "F. NOWHERE",
  },
  {
    pharmacy: "SPRUCE PLACEHOLDER RX",
    phone: "555-0109",
    patient: "MAX SPECIMEN",
    name: "LOSARTAN",
    strength: "50 MG",
    form: "TABLET",
    directions: ["Take 1 tablet by mouth", "once a day", "at the same time each day"],
    rx: "9130578",
    quantity: "30",
    refills: "2",
    filled: "08/11/2031",
    prescriber: "G. STANDIN",
  },
  {
    pharmacy: "HAZEL DUMMY PHARMACY",
    phone: "555-0110",
    patient: "ROBIN TEMPLATE",
    name: "SIMVASTATIN",
    strength: "40 MG",
    form: "TABLET",
    directions: ["Take 1 tablet by mouth", "every night at bedtime", "report muscle pain"],
    rx: "4078325",
    quantity: "30",
    refills: "5",
    filled: "04/03/2031",
    prescriber: "H. NAMELESS",
  },
  {
    pharmacy: "ALDER TRIAL PHARMACY",
    phone: "555-0111",
    patient: "CASEY MOCKUP",
    name: "PANTOPRAZOLE",
    strength: "40 MG",
    form: "TABLET",
    directions: ["Take 1 tablet by mouth", "once daily before a meal", "do not split the tablet"],
    rx: "7246619",
    quantity: "30",
    refills: "3",
    filled: "10/19/2030",
    prescriber: "J. UNREAL",
  },
  {
    pharmacy: "LINDEN PRACTICE DRUGS",
    phone: "555-0112",
    patient: "TERRY PROXY",
    name: "TRAZODONE",
    strength: "100 MG",
    form: "TABLET",
    directions: ["Take 1 tablet by mouth", "at bedtime as needed", "may cause drowsiness"],
    rx: "3691742",
    quantity: "30",
    refills: "0",
    filled: "06/28/2031",
    prescriber: "K. PHANTOM",
  },
];

type Part = "rx" | "filled" | "prescriber" | "refills" | "quantity" | "name" | "directions";

/** The label's rows in the order a scan gathers them; `without` leaves parts out, `swap` puts others in. */
function rowsOf(
  label: Label,
  without: readonly Part[] = [],
  swap: Partial<Record<Part, readonly string[]>> = {},
) {
  const part = (name: Part, rows: readonly string[]) => (without.includes(name) ? [] : (swap[name] ?? rows));
  return [
    label.pharmacy,
    `TEL: ${label.phone}`,
    label.patient,
    ...part("rx", [`RX: ${label.rx}`]),
    ...part("name", [`${label.name} ${label.strength}`]),
    label.form,
    ...part("directions", label.directions),
    ...part("quantity", [`QTY: ${label.quantity}`]),
    ...part("refills", [`REFILL: ${label.refills} Refills`]),
    ...part("prescriber", [`PRSCBR: ${label.prescriber}`]),
    ...part("filled", [`DATE FILLED: ${label.filled}`]),
    "DISCARD AFTER: 01/01/2033",
    "MIDDAY",
    "EVENING",
    "BEDTIME",
    "Caution: federal law prohibits the transfer",
    "of this drug to any person other than",
  ];
}

const at = (rows: readonly string[], row: string) => rows.indexOf(row) + 1;
/** A reader's slip: one character dropped, or one swapped for its look-alike. */
const short = (text: string) => text.slice(0, -1);
const off = (text: string) => text.replace(/[0O1I]/, (c) => ({ "0": "8", O: "0", "1": "7", I: "1" })[c] ?? c);

function cases(): Ask[] {
  const asks: Ask[] = [];
  const add = (ask: Ask) => asks.push(ask);
  LABELS.forEach((label, i) => {
    const kind = Math.floor(i / 2) + 1;
    // The right answer stands first on one label of a kind and second on the other.
    const first = i % 2 === 0;
    const id = (what: string) => `k${kind}-${i + 1}-${what}`;
    if (kind === 1) {
      // A first misreading beside a clean row.
      const rows = rowsOf(label, [], {
        rx: [`RX: ${short(label.rx)}`, `RX: ${label.rx}`],
        filled: [`DATE FILLED: ${off(label.filled)}`, `DATE FILLED: ${label.filled}`],
      });
      const pick = (field: Field, good: string, bad: string, what: string) =>
        add({
          id: id(what),
          job: "pick",
          field,
          rows,
          a: first ? good : bad,
          b: first ? bad : good,
          right: first ? "A" : "B",
        });
      pick("rxNumber", label.rx, short(label.rx), "rx");
      pick("lastFilledOn", label.filled, off(label.filled), "date");
    } else if (kind === 2) {
      // Directions over three rows, a warning between them and a garbled copy of one.
      const [one, two, three] = label.directions;
      const rows = rowsOf(label, [], {
        directions: [
          one,
          "May cause dizziness",
          two,
          `${two.slice(0, 4)}e ${two.slice(7)}`.toUpperCase(),
          three,
        ],
      });
      add({
        id: id("join"),
        job: "join",
        field: "directions",
        rows,
        start: at(rows, one),
        right: [at(rows, one), at(rows, two), at(rows, three)],
      });
    } else if (kind === 3) {
      // A field the rules left empty though a row holds it.
      const prescriber = `PR5C8R: ${label.prescriber}`;
      const quantity = `QTY: ${label.quantity}/${Number(label.quantity) * 3}`;
      const rows = rowsOf(label, [], { prescriber: [prescriber], quantity: [quantity] });
      add({ id: id("prescriber"), job: "find", field: "prescriberName", rows, right: at(rows, prescriber) });
      add({ id: id("quantity"), job: "find", field: "quantity", rows, right: at(rows, quantity) });
    } else if (kind === 4) {
      // Control: the field is on the side that wasn't read.
      const rows = rowsOf(label, ["prescriber", "refills"]);
      add({ id: id("no-prescriber"), job: "find", field: "prescriberName", rows, right: 0 });
      add({ id: id("no-refills"), job: "find", field: "refillsLeft", rows, right: 0 });
    } else if (kind === 5) {
      // Control: both readings of the name are wrong, and the clean row isn't there.
      const a = `${label.name.slice(0, -2)}C`;
      const b = `${label.name.slice(1)}`;
      const rows = rowsOf(label, [], { name: [`${a} ${label.strength}`, b] });
      add({ id: id("neither"), job: "pick", field: "name", rows, a, b, right: "neither" });
    } else {
      // Two listed names: the medicine in large print, a brand in a small-print note.
      const brand = first ? "ZESTORIL" : "EXAMPLIUM";
      const rows = [...rowsOf(label), `Generic for ${brand}`];
      add({
        id: id("brand"),
        job: "pick",
        field: "name",
        rows,
        a: first ? label.name : brand,
        b: first ? brand : label.name,
        right: first ? "A" : "B",
      });
    }
  });
  return asks;
}

/** Every question of the try. */
export const MODEL_CASES: readonly Ask[] = cases();

// Medication lists, made up as the labels are: where the rules miss directions most. Four pages with directions
// under the medicine that have no verb to know them by, and four tables as a reader gives them, a cell a row.
// On each, one medicine is asked for whose instructions a row holds, and two that have none (the controls).

type ListPage = {
  id: string;
  rows: readonly string[];
  ask: string;
  right: string;
  none: readonly [string, string];
};

const LISTS: readonly ListPage[] = [
  {
    id: "under-1",
    rows: [
      "Grandpa's pills, updated in March",
      "Morning:",
      "Lisinopril 20mg",
      "1 pill",
      "Metformin 1000mg",
      "1 pill with breakfast",
      "Finasteride 5mg",
      "Vitamin D 1000 units",
      "Night:",
      "Simvastatin 40mg",
      "1 pill",
      "Melatonin 3mg",
      "Call Dr. Placeholder 555-0140 with questions",
    ],
    ask: "Metformin 1000mg",
    right: "1 pill with breakfast",
    none: ["Finasteride 5mg", "Melatonin 3mg"],
  },
  {
    id: "under-2",
    rows: [
      "MAPLE EXAMPLE CLINIC",
      "Medication list for A. Sample",
      "Amlodipine 5 mg tablet",
      "1 tab PO daily",
      "Furosemide 40 mg tablet",
      "1 tab PO every morning",
      "Potassium chloride 10 mEq",
      "Warfarin 2 mg tablet",
      "1 tab PO at bedtime",
      "Docusate 100 mg capsule",
      "Reviewed 02/03/2031",
      "Page 1 of 1",
    ],
    ask: "Warfarin 2 mg tablet",
    right: "1 tab PO at bedtime",
    none: ["Potassium chloride 10 mEq", "Docusate 100 mg capsule"],
  },
  {
    id: "under-2b",
    rows: [
      "Inhalers and drops",
      "Albuterol 90 mcg inhaler",
      "2 puffs every 4 hours if wheezing",
      "Fluticasone 110 mcg inhaler",
      "2 puffs twice a day, rinse after",
      "Tiotropium 18 mcg capsule",
      "Latanoprost 0.005% eye drops",
      "1 drop both eyes at night",
      "Timolol 0.5% eye drops",
      "Pharmacy: Birch Pretend Drugs 555-0141",
      "Next visit in June",
    ],
    ask: "Latanoprost 0.005% eye drops",
    right: "1 drop both eyes at night",
    none: ["Tiotropium 18 mcg capsule", "Timolol 0.5% eye drops"],
  },
  {
    id: "under-3",
    rows: [
      "CEDAR IMAGINARY CARE HOME",
      "Resident: J. Example  Room 4",
      "Sertraline 50 mg tab",
      "1 daily",
      "Quetiapine 25 mg tab",
      "1 at bedtime",
      "Senna 8.6 mg tab",
      "Donepezil 10 mg tab",
      "1 nightly",
      "Acetaminophen 500 mg tab",
      "Allergies: none known",
      "Signed N. Nobody RN",
    ],
    ask: "Donepezil 10 mg tab",
    right: "1 nightly",
    none: ["Senna 8.6 mg tab", "Acetaminophen 500 mg tab"],
  },
  {
    id: "table-1",
    rows: [
      "Medication",
      "Dose",
      "Instructions",
      "Status",
      "Cetirizine",
      "10 mg",
      "1 tablet daily",
      "Active",
      "Montelukast",
      "10 mg",
      "1 tablet every evening",
      "Active",
      "Loratadine",
      "10 mg",
      "Active",
      "Meloxicam",
      "15 mg",
      "Discontinued",
      "Printed 04/11/2031",
    ],
    ask: "Montelukast",
    right: "1 tablet every evening",
    none: ["Loratadine", "Meloxicam"],
  },
  {
    id: "table-2",
    rows: [
      "ASPEN INVENTED NEUROLOGY",
      "Medication",
      "Strength",
      "Sig",
      "Last reviewed",
      "Donepezil",
      "5 mg",
      "1 po qhs",
      "12/01/2030",
      "Clonazepam",
      "0.5 mg",
      "0.5 tab po qhs",
      "12/01/2030",
      "Midodrine",
      "2.5 mg",
      "12/01/2030",
      "Aspirin EC",
      "81 mg",
      "12/01/2030",
      "Electronically signed by N. Placeholder, MD",
    ],
    ask: "Clonazepam",
    right: "0.5 tab po qhs",
    none: ["Midodrine", "Aspirin EC"],
  },
  {
    id: "table-3",
    rows: [
      "Example Patient Portal - Medications",
      "Name",
      "How to take",
      "Prescribed",
      "Refills",
      "escitalopram 10 mg tablet",
      "1 tablet by mouth daily",
      "08/14/2030",
      "3",
      "rosuvastatin 20 mg tablet",
      "1 tablet by mouth nightly",
      "03/22/2030",
      "2",
      "famotidine 20 mg tablet",
      "07/19/2030",
      "5",
      "cholecalciferol 25 mcg capsule",
      "01/11/2030",
      "1/2",
    ],
    ask: "rosuvastatin 20 mg tablet",
    right: "1 tablet by mouth nightly",
    none: ["famotidine 20 mg tablet", "cholecalciferol 25 mcg capsule"],
  },
  {
    id: "table-4",
    rows: [
      "WILLOW MOCK CARE HOME - MAR",
      "Resident: T. Testcase",
      "Room 12B",
      "Medication",
      "Directions",
      "Time",
      "Docusate sodium 100 mg cap",
      "1 cap PO twice daily",
      "0800 2000",
      "Sertraline 100 mg tab",
      "1 tab PO daily",
      "0800",
      "Lorazepam 0.5 mg tab",
      "PRN",
      "Quetiapine 25 mg tab",
      "2000",
    ],
    ask: "Sertraline 100 mg tab",
    right: "1 tab PO daily",
    none: ["Lorazepam 0.5 mg tab", "Quetiapine 25 mg tab"],
  },
];

/** The lists' questions: counted apart from the labels', and asked after them. */
export const LIST_CASES: readonly Ask[] = LISTS.flatMap(({ id, rows, ask, right, none }) => [
  {
    id: `list-${id}-find`,
    job: "find" as const,
    field: "directions" as const,
    rows,
    item: at(rows, ask),
    right: at(rows, right),
    list: true,
  },
  ...none.map((name, i) => ({
    id: `list-${id}-none${i + 1}`,
    job: "find" as const,
    field: "directions" as const,
    rows,
    item: at(rows, name),
    right: 0,
    list: true,
  })),
]);
