import type { ScanText } from "@caretook/data/domain";

import { drugNames, whatIsIt } from "@caretook/data/domain";
import { describe, expect, it } from "vitest";
import { medicationReaders } from "~/lib/medications/medicationReaders";
import { ofDevice } from "./devicePhoto";

const { label, list } = medicationReaders({
  names: drugNames(["Lisinopril", "Metoprolol", "Hydrocortisone", "Lidocaine", "Bystolic", "Iron"]),
  passes: [],
  labelWords: {} as Parameters<typeof medicationReaders>[0]["labelWords"],
});
const photo = (...rows: string[]) => {
  const lines: ScanText["lines"] = rows.map((text, i) => ({
    id: `r${i}`,
    text,
    box: { x: 10, y: 20 * i, width: 10 * text.length, height: 16 },
  }));
  return { text: { lines, barcodes: [], pages: 1, pagesRead: 1 }, photo: true };
};
const isDevice = (...rows: string[]) => ofDevice(photo(...rows), [label, list]);

describe("a photo's words, read by the app's own medicine readers", () => {
  it("are a label's where its medicine's name is printed run together with the next word (B-4080)", () => {
    // Few words, so only the name read in them says it is no screen.
    expect(isDevice("LISINOPRIL TABLETS", "10 MG")).toBe(false);
    expect(isDevice("LISINOPRILTABLETS", "10 MG")).toBe(false);
    expect(isDevice("LISINOPRILTABLETS USP", "10 MG")).toBe(false);
    expect(isDevice("LISINOPRILTABLETAS", "10 MG")).toBe(false);
    expect(isDevice("METOPROLOLTARTRATE", "25 MG")).toBe(false);
    expect(isDevice("HYDROCORTISONECREAM", "1%")).toBe(false);
    expect(isDevice("LIDOCAINEPATCH", "5%")).toBe(false);
    expect(whatIsIt(photo("LISINOPRILTABLETS", "10 MG").text, [label, list])).toEqual([label]);
  });

  it("are a device's where they name no medicine, or are a cuff's", () => {
    expect(isDevice("TABLETS", "24")).toBe(true);
    expect(isDevice("SYSTOLIC mmHg", "DIASTOLIC mmHg", "PULSE")).toBe(true);
  });
});
