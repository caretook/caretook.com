import type { PaperField, ScanRow } from "@caretook/data/domain";
import type { Translation } from "@caretook/data/i18n";
import type { PaperMedication } from "./paperRows";

import { describe, expect, it } from "vitest";
import { loadTranslations, scan } from "@caretook/data/i18n";
import { LANGUAGES } from "@caretook/data/language";
import { checkRows, contactRowsOf, HOSPITAL_TAGS } from "./paperCheck";

describe("the hospital's tag", () => {
  it.each(LANGUAGES)("is what the catalog calls it: %s", async (language) => {
    const catalogs = [...(await loadTranslations(language, "app")), scan];
    const own = catalogs.find((one): one is Translation<typeof scan> => one.ns === scan.ns);
    expect(HOSPITAL_TAGS[language]).toBe(own!.text.paper.tag);
  });
});

describe("a medicine the paper changes that matches none of the group's", () => {
  const row = (values: Partial<Record<PaperField, string>>): ScanRow<PaperField> => ({
    reading: { values, unsure: [] },
    source: Object.values(values).join(" "),
  });
  const change = row({ part: "home", said: "change", name: "Metoprolol", strength: "50 mg" });
  const fresh = row({ part: "home", said: "new", name: "Lisinopril", strength: "10 mg" });
  const given = row({ part: "given", name: "Metoprolol", first: "2026-12-19T09:00" });
  const typed: PaperMedication = {
    id: "theirs",
    name: "Metoprolol 25 mg",
    status: "current",
    strength: null,
    directions: null,
    schedule: { type: "unknown" },
    dose: null,
  };

  it.each([
    ["none like it", []],
    ["one typed another way", [typed]],
  ] as const)("waits for a look, and so do its hospital doses: %s", (_, medications) => {
    const doubts = checkRows([change, fresh, given], medications).map(({ doubt }) => doubt);
    expect(doubts).toEqual(["unsure", undefined, "unsure"]);
  });
});

describe("a contact a paper names", () => {
  const work = (placeName: string) =>
    contactRowsOf({
      named: [
        {
          reading: {
            values: { name: "Dr. Ada Sample", kind: "clinician", placeName },
            unsure: ["placeName"],
          },
          source: placeName,
          doubt: "unsure",
          byField: true,
        },
      ],
      read: { title: "Discharge Instructions", stay: {}, rows: [], finds: [] },
    })[0];

  it("works at no place that is only the paper's title", () => {
    expect(work("DISCHARGE INSTRUCTIONS")).toMatchObject({ reading: { unsure: [] } });
    expect(work("DISCHARGE INSTRUCTIONS")).not.toHaveProperty("doubt");
    expect(work("Example Heart Clinic")).toMatchObject({
      doubt: "unsure",
      reading: { unsure: ["placeName"] },
    });
  });
});
