import type { ScanLine } from "./scanText";

import { typed } from "./pages.fixture";

/** What is right on a made-up business card: the person's row. Every name, number and place is invented. */
export type Card = {
  id: string;
  lines: ScanLine[];
  right: { name: string; specialty: string; phone: string; address: string; placeName: string };
  /** The rows a card gives: one, but where it is a place's own card with a person on it. */
  rows: number;
};

const card = (id: string, right: Card["right"], lines: string[], rows = 1): Card => ({
  id,
  lines: typed(...lines),
  right,
  rows,
});

/**
 * Made-up business cards as the phone reads them, top to bottom: a person, a practice above or under them, two
 * phones and a fax, an address on one to three lines, a slogan. The care team rules are scored on them
 * (`cards.test.ts`): a point for each of the person's five fields, one lost for each row too many.
 */
export const CARDS: readonly Card[] = [
  card(
    "PracticeFirst",
    {
      name: "Dev Okafor, NP",
      specialty: "Cardiology",
      phone: "(555) 555-0142",
      address: "12 Placeholder Rd, Suite 300\nFaketown, EX 00001",
      placeName: "Maple Heart Associates",
    },
    [
      "Maple Heart Associates",
      "Dev Okafor, NP",
      "Cardiology",
      "12 Placeholder Rd, Suite 300",
      "Faketown, EX 00001",
      "Office (555) 555-0142",
      "Cell (555) 555-0143",
      "Fax (555) 555-0197",
      "Caring for every beat",
    ],
  ),
  card(
    "PersonFirst",
    {
      name: "Mira Lark, MD",
      specialty: "Family Medicine",
      phone: "555-555-0101",
      address: "400 Sample Ave\nFaketown, EX 00002",
      placeName: "Riverbend Example Clinic",
    },
    [
      "Mira Lark, MD",
      "Family Medicine",
      "Riverbend Example Clinic",
      "400 Sample Ave",
      "Faketown, EX 00002",
      "Tel: 555-555-0101",
      "Fax: 555-555-0191",
      "mira.lark@riverbend.example",
      "www.riverbend.example",
    ],
  ),
  card(
    "PracticeAndSlogan",
    {
      name: "Ines Sample, OD",
      specialty: "Optometrist",
      phone: "555.555.0110",
      address: "77 Madeup Blvd\nSuite 2\nFaketown, EX 00003",
      placeName: "EXAMPLE EYE CENTER",
    },
    [
      "EXAMPLE EYE CENTER",
      "Your vision, our focus",
      "Ines Sample, OD",
      "Optometrist",
      "77 Madeup Blvd",
      "Suite 2",
      "Faketown, EX 00003",
      "P 555.555.0110  F 555.555.0190",
    ],
  ),
  card(
    "PhonesWithWordsAfter",
    {
      name: "Robin Placeholder, PT, DPT",
      specialty: "Physical Therapist",
      phone: "(555) 555-0120",
      address: "9 Fictional Way, Faketown, EX 00004",
      placeName: "Lakeside Example Rehab",
    },
    [
      "Robin Placeholder, PT, DPT",
      "Physical Therapist",
      "Lakeside Example Rehab",
      "9 Fictional Way, Faketown, EX 00004",
      "(555) 555-0120 office",
      "(555) 555-0121 mobile",
      "(555) 555-0192 fax",
    ],
  ),
  card(
    "SpecialtyThenPractice",
    {
      name: "Dr. Noor Example",
      specialty: "Neurology",
      phone: "555-555-0130",
      address: "2100 Sample Pkwy\nBuilding B\nFaketown, EX 00005",
      placeName: "Lakeside Example Neurology",
    },
    [
      "Dr. Noor Example",
      "Neurology",
      "Lakeside Example Neurology",
      "Movement disorders and memory care",
      "2100 Sample Pkwy",
      "Building B",
      "Faketown, EX 00005",
      "Phone 555-555-0130",
      "After hours 555-555-0131",
      "Fax 555-555-0193",
    ],
  ),
  card(
    "PharmacyWithPharmacist",
    {
      name: "Pat Sample, PharmD",
      specialty: "Pharmacist",
      phone: "(555) 555-0111",
      address: "15 Placeholder Rd\nFaketown, EX 00001",
      placeName: "Maple Example Pharmacy",
    },
    [
      "Maple Example Pharmacy",
      "Open 7 days a week",
      "15 Placeholder Rd",
      "Faketown, EX 00001",
      "Phone: (555) 555-0111",
      "Fax: (555) 555-0194",
      "Pat Sample, PharmD",
      "Pharmacist",
    ],
    2,
  ),
  card(
    "DirectAndMain",
    {
      name: "Sam Fictional, LCSW",
      specialty: "Clinical Social Worker",
      phone: "555-555-0150",
      address: "PO Box 12\nFaketown, EX 00006",
      placeName: "Example County Senior Services",
    },
    [
      "Sam Fictional, LCSW",
      "Clinical Social Worker",
      "Example County Senior Services",
      "PO Box 12",
      "Faketown, EX 00006",
      "Direct: 555-555-0150",
      "Main: 555-555-0151",
      "Fax: 555-555-0195",
      "sam@seniors.example",
    ],
  ),
  card(
    "Spanish",
    {
      name: "Dra. Ana Ejemplo",
      specialty: "Cardiología",
      phone: "(555) 555-0160",
      address: "Calle Muestra 12\nCiudad Falsa, EX 00007",
      placeName: "Clínica Ejemplo del Valle",
    },
    [
      "Clínica Ejemplo del Valle",
      "Dra. Ana Ejemplo",
      "Cardiología",
      "Calle Muestra 12",
      "Ciudad Falsa, EX 00007",
      "Tel. (555) 555-0160",
      "Cel. (555) 555-0162",
      "Fax (555) 555-0196",
      "Cuidamos su corazón",
    ],
  ),
  card(
    "TwoPhonesOnALine",
    {
      name: "Jo Madeup, RN, BSN",
      specialty: "Nurse Care Manager",
      phone: "555-555-0170",
      address: "400 Sample Ave, Ste 10\nFaketown, EX 00002",
      placeName: "Riverbend Example Home Health",
    },
    [
      "Jo Madeup, RN, BSN",
      "Nurse Care Manager",
      "Riverbend Example Home Health",
      "Compassion at your door",
      "400 Sample Ave, Ste 10",
      "Faketown, EX 00002",
      "O: 555-555-0170 | C: 555-555-0171",
      "F: 555-555-0198",
    ],
  ),
  card(
    "DentalPracticeFirst",
    {
      name: "Lee Sample, DDS",
      specialty: "General Dentistry",
      phone: "555-555-0180",
      address: "88 Fictional Way\nFaketown, EX 00004",
      placeName: "EXAMPLE DENTAL GROUP",
    },
    [
      "EXAMPLE DENTAL GROUP",
      "Lee Sample, DDS",
      "General Dentistry",
      "88 Fictional Way",
      "Faketown, EX 00004",
      "555-555-0180",
      "555-555-0199 (fax)",
      "Smile brighter",
    ],
  ),
];
