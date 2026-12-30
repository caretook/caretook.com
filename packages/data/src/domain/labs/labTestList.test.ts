import { describe, expect, it } from "vitest";
import { LAB_VALUE_LIMITS } from "../../db/schema/timeline/labValues";
import { LAB_TESTS } from "./labTestList";
import { foldLabName, labUnitsOf } from "./labTestLookup";

const every = LAB_TESTS.map((test) => ({
  test,
  names: [test.name, ...(test.es ? [test.es] : []), ...test.others],
  bare: [...(test.bare ?? []), ...(test.bareEs ?? [])],
}));

describe("the list of lab tests", () => {
  it("gives a name to one test only, however it is spaced; a urine test's bare names aside", () => {
    const whose = new Map<string, string>();
    const twice = every.flatMap(({ test, names }) =>
      names.filter((name) => {
        const key = foldLabName(name).replaceAll(" ", "");
        const other = whose.get(key);
        whose.set(key, test.name);
        return !key || (other !== undefined && other !== test.name);
      }),
    );
    expect(twice).toEqual([]);
  });

  it("gives a bare name to one urine test only, and never one that is the test's own already", () => {
    const bare = every.flatMap(({ bare }) => bare.map(foldLabName));
    expect(bare.length).toBe(new Set(bare).size);
    const own = every.filter(({ names, bare }) =>
      bare.some((name) => names.map(foldLabName).includes(foldLabName(name))),
    );
    expect(own.map(({ test }) => test.name)).toEqual([]);
  });

  it("says of every urine test with bare names which listed blood test has them too", () => {
    const listed = new Set(LAB_TESTS.map(({ name }) => name));
    const unsaid = every.filter(({ test, bare }) => bare.length > 0 !== listed.has(test.blood ?? ""));
    expect(unsaid.map(({ test }) => test.name)).toEqual([]);
  });

  it("keeps apart only a test's own names, each in one group, and never the name it goes by", () => {
    const unfit = every.filter(({ test, names }) => {
      const apart = (test.apart ?? []).flat();
      const folded = apart.map(foldLabName);
      return (
        !apart.every((name) => names.includes(name)) ||
        new Set(folded).size !== folded.length ||
        folded.includes(foldLabName(test.name))
      );
    });
    expect(unfit.map(({ test }) => test.name)).toEqual([]);
  });

  it("holds only what a result can: names and units within the saved limits, none blank or given twice", () => {
    const unfit = every.filter(({ test, names, bare }) => {
      const units = [
        ...(test.unit === null || test.unit === "words" ? [] : [test.unit]),
        ...(test.units ?? []),
      ];
      return (
        [...names, ...bare].some((name) => name !== name.trim() || name.length > LAB_VALUE_LIMITS.name) ||
        units.some((unit) => !unit || unit !== unit.trim() || unit.length > LAB_VALUE_LIMITS.unit) ||
        (test.unit === null && units.length > 0) ||
        // `labUnitsOf` drops a unit said twice: with all it can hold, it holds every one.
        labUnitsOf(test).length !== Math.min(units.length, 3)
      );
    });
    expect(unfit.map(({ test }) => test.name)).toEqual([]);
  });
});
