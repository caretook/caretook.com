import type { ConditionChangeDetails } from "../db/schema/profiles/conditionChange";

import { describe, expect, it } from "vitest";
import { CONDITION_CHANGES, CONDITION_TRACKED_FIELDS } from "../db/schema/profiles/conditionChange";
import { conditionChangeText, conditionSinceWords } from "../db/schema/profiles/conditionChangeText";
import { serverText } from "./server";
import { ENGLISH, wordsOf } from "./words";

const SPANISH = wordsOf(serverText("es", { throwOnMissing: true }), "es");

/** What a builder writes: in English unless told, the same when told, and in Spanish. */
const both = <T>(write: (words?: typeof ENGLISH) => T) => {
  expect(write(ENGLISH)).toEqual(write());
  return [write(), write(SPANISH)];
};

const change = (details: Partial<ConditionChangeDetails>, words?: typeof ENGLISH) =>
  conditionChangeText({ conditionId: "c", conditionName: "Asthma", change: "changed", ...details }, words);
const lines = (details: Partial<ConditionChangeDetails>) => both((w) => change(details, w).lines);

describe("a condition's change, in English and Spanish", () => {
  it("names what happened to it", () => {
    expect(CONDITION_CHANGES.map((c) => both((w) => change({ change: c }, w).heading))).toEqual([
      ["Added Asthma", "Se agregó Asthma"],
      ["Changed Asthma", "Se cambió Asthma"],
      ["Resolved Asthma", "Se resolvió Asthma"],
      ["Reactivated Asthma", "Se reactivó Asthma"],
    ]);
  });

  it("dates it by a year, a month, or nothing", () => {
    const since = (...date: [number | null, (number | null)?]) =>
      both((w) => conditionSinceWords(date[0], date[1], w));
    expect(since(null, 3)).toEqual([null, null]);
    expect(since(2015)).toEqual(["2015", "2015"]);
    expect(since(2021, 1)).toEqual(["January 2021", "enero de 2021"]);
    expect(since(2021, 12)).toEqual(["December 2021", "diciembre de 2021"]);
    expect(since(2021, 13)).toEqual(["2021", "2021"]);
  });

  it("an add lists what was set: nothing, one thing, two and all of it", () => {
    const added = (after: ConditionChangeDetails["after"]) => lines({ change: "added", after });
    expect(added(undefined)).toEqual([[], []]);
    expect(added({ status: "active", note: " ", diagnosedBy: " ", managedBy: [] })).toEqual([[], []]);
    expect(added({ sinceYear: 2015 })).toEqual([["Since 2015"], ["Desde 2015"]]);
    expect(added({ status: "resolved", sinceYear: 2019, sinceMonth: 3 })).toEqual([
      ["Resolved · Since March 2019"],
      ["Resuelta · Desde marzo de 2019"],
    ]);
    expect(
      added({
        status: "resolved",
        sinceYear: 2015,
        endYear: 2023,
        endMonth: 6,
        note: "Inhaler",
        diagnosedBy: "Dr. Lee",
        managedBy: ["Dr. Lee"],
      }),
    ).toEqual([
      ["Resolved · Since 2015 · Ended June 2023 · Inhaler · Diagnosed by Dr. Lee · Managed by Dr. Lee"],
      [
        "Resuelta · Desde 2015 · Terminó: junio de 2023 · Inhaler · Diagnóstico de Dr. Lee · A cargo de Dr. Lee",
      ],
    ]);
  });

  it("is managed by one, two and many", () => {
    const managed = (...managedBy: string[]) => lines({ change: "added", after: { managedBy } });
    expect(managed("Dr. Lee")).toEqual([["Managed by Dr. Lee"], ["A cargo de Dr. Lee"]]);
    expect(managed("Ann", "Bo")).toEqual([["Managed by Ann, Bo"], ["A cargo de Ann, Bo"]]);
    expect(managed("Ann", "Bo", "Cy")).toEqual([["Managed by Ann, Bo, Cy"], ["A cargo de Ann, Bo, Cy"]]);
  });

  it("an edit is before → after, each field with its own word for nothing", () => {
    expect(lines({})).toEqual([[], []]);
    expect(
      lines({
        fields: [...CONDITION_TRACKED_FIELDS],
        after: {
          name: "COPD",
          sinceYear: 2021,
          sinceMonth: 3,
          endYear: 2023,
          note: "Inhaler",
          diagnosedBy: "Dr. Lee",
          managedBy: ["Ann", "Bo"],
        },
      }),
    ).toEqual([
      [
        "Name: none → COPD",
        "Since: none → March 2021",
        "Ended: none → 2023",
        "Note: none → Inhaler",
        "Diagnosed by: none → Dr. Lee",
        "Managed by: none → Ann, Bo",
      ],
      [
        "Nombre: ninguno → COPD",
        "Desde: sin fecha → marzo de 2021",
        "Terminó: sin fecha → 2023",
        "Nota: ninguna → Inhaler",
        "Diagnóstico de: nadie → Dr. Lee",
        "A cargo de: nadie → Ann, Bo",
      ],
    ]);
  });

  it("keeps what a person wrote, braces and all", () => {
    const wrote = "{{name}} $t(none.note)";
    expect(change({ conditionName: wrote }, SPANISH).heading).toBe(`Se cambió ${wrote}`);
    expect(change({ change: "added", after: { diagnosedBy: wrote } }, SPANISH).lines).toEqual([
      `Diagnóstico de ${wrote}`,
    ]);
    expect(change({ fields: ["note"], after: { note: wrote } }, SPANISH).lines).toEqual([
      `Nota: ninguna → ${wrote}`,
    ]);
  });
});
