import type { ScanText } from "@caretook/data/domain";

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { listedNames, nameLists } from "~/lib/medications/drugNames";
import { medicationReaders } from "~/lib/medications/medicationReaders";
import { ofDevice } from "./devicePhoto";

// The names as the app has them: before the long list is here, and with it.
const LISTS = {
  first: nameLists([]).names,
  long: nameLists(
    listedNames(readFileSync(new URL("../medications/data/drugNames.txt", import.meta.url), "utf8")),
  ).names,
};
const photo = (...rows: string[]) => {
  const lines: ScanText["lines"] = rows.map((text, i) => ({
    id: `r${i}`,
    text,
    box: { x: 10, y: 20 * i, width: 10 * text.length, height: 16 },
  }));
  return { text: { lines, barcodes: [], pages: 1, pagesRead: 1 }, photo: true };
};

describe.each(Object.entries(LISTS))("a photo's few words, with the app's %s list of names", (_, names) => {
  const { label, list } = medicationReaders({
    names,
    passes: [],
    labelWords: {} as Parameters<typeof medicationReaders>[0]["labelWords"],
  });
  const isDevice = (...rows: string[]) => ofDevice(photo(...rows), [label, list]);

  it.each([
    ["LISINOPRIL TABLETS", "10 MG"],
    ["SENNA TABLETS", "8.6 MG"],
    ["LISINOPRILTABLETS", "10 MG"],
    ["DRUG: LISINOPRILTABLETS USP", "10 MG"],
    ["METOPROLOLTARTRATE", "25 MG"],
    ["METFORMIN HCLTAB USP", "500 MG"],
    ["POTASSIUMCHLORIDE", "10 MEQ"],
    ["MAGNESIUMOXIDETABLETS", "400 MG"],
    ["FOLIC ACIDTABS", "1 MG"],
    ["VITAMIN D3TABLETS", "1000 IU"],
    ["LISINOPRIL-HYDROCHLOROTHIAZIDETABLETS", "20-12.5 MG"],
    ["IBUPROFENLIQUIGELS", "200 MG"],
    ["IBUPROFEN CAPLETS", "200 MG"],
    // A short name, right before a form or a salt (B-4762).
    ["SENNATABLETS", "8.6 MG"],
    ["ADVILTABLETS", "200 MG"],
    ["ADVILCAPLETS", "200 MG"],
    ["ADVILLIQUIGELS", "200 MG"],
    // The medicine itself, not a battery.
    ["LITHIUM", "CARBONATECAPS", "300 MG"],
    // A label prints a device's weaker words too.
    ["LISINOPRILTABLETS", "DO NOT STOP"],
  ])("are a medicine's where they hold a listed name, however joined: %s (B-4080)", (...rows) => {
    expect(isDevice(...rows)).toBe(false);
  });

  it.each([
    ["TABLETS", "24"],
    ["LITHIUM BATTERY", "98.6"],
    ["BLOOD GLUCOSE", "126 mg/dL"],
    ["OXYGEN", "97"],
    ["SYSTOLIC mmHg", "DIASTOLIC mmHg", "PULSE"],
    // A bottle beside the cuff.
    ["SYSTOLIC", "118", "LISINOPRILTABLETS"],
    ["LITHIUM", "BATTERY", "98.6"],
    ["3V LITHIUM-", "ION", "98.6"],
    // A name under six letters stands in many a word: only one right before a form or a salt counts.
    ["ENVIRONMENT", "72"],
    ["IRONING", "72"],
  ])("are a device's where they hold none, or a word only a device prints: %s", (...rows) => {
    expect(isDevice(...rows)).toBe(true);
  });
});
