import type { ScanText } from "@caretook/data/domain";

import { drugNames } from "@caretook/data/domain";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { listedNames, nameLists } from "~/lib/medications/drugNames";
import { MEDICATION_NAMES } from "~/lib/medications/medicationNameList";
import { medicationReaders } from "~/lib/medications/medicationReaders";
import { ofDevice } from "./devicePhoto";

// As the app has them: its short list alone, and both lists once the long one is here.
const LISTS = {
  short: drugNames(MEDICATION_NAMES),
  long: nameLists(
    listedNames(readFileSync(new URL("../medications/data/drugNames.txt", import.meta.url), "utf8")),
  ).names,
};
const readersOf = (names: typeof LISTS.short) => {
  const { label, list } = medicationReaders({
    names,
    passes: [],
    labelWords: {} as Parameters<typeof medicationReaders>[0]["labelWords"],
  });
  return [label, list] as const;
};
const photo = (...rows: string[]) => {
  const lines: ScanText["lines"] = rows.map((text, i) => ({
    id: `r${i}`,
    text,
    box: { x: 10, y: 20 * i, width: 10 * text.length, height: 16 },
  }));
  return { text: { lines, barcodes: [], pages: 1, pagesRead: 1 }, photo: true };
};

describe.each(Object.entries(LISTS))("a photo's words, read with the app's %s list", (_, names) => {
  const readers = readersOf(names);
  const isDevice = (...rows: string[]) => ofDevice(photo(...rows), readers);

  // Few words, so only the name read in them says it is no screen.
  it.each([
    ["LISINOPRILTABLETS", "10 MG"],
    ["LISINOPRILTABLETS USP", "10 MG"],
    ["LISINOPRILTABLETS BP", "10 MG"],
    ["LISINOPRILTABLETAS", "10 MG"],
    ["METOPROLOLTARTRATE", "25 MG"],
    ["METOPROLOLTARTRATETABLETS", "25 MG"],
    ["METOPROLOL TARTRATETABLETS USP", "25 MG"],
    ["POTASSIUMCHLORIDE", "10 MEQ"],
    ["METFORMINHCL USP", "500 MG"],
    ["METFORMIN HCLTABLETS USP", "500 MG"],
    ["FOLIC ACIDTABLETS", "1 MG"],
    ["IBUPROFENSOFTGELS", "200 MG"],
    ["HYDROCORTISONECREAM", "1%"],
    ["LIDOCAINEPATCH", "5%"],
  ])("are a label's where the medicine's name is printed run together: %s (B-4080)", (...rows) => {
    expect(isDevice(...rows)).toBe(false);
  });

  it("are a device's where they name no medicine, or are a cuff's", () => {
    expect(isDevice("TABLETS", "24")).toBe(true);
    expect(isDevice("SYSTOLIC mmHg", "DIASTOLIC mmHg", "PULSE")).toBe(true);
  });
});
