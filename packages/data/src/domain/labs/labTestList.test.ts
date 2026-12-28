import { describe, expect, it } from "vitest";
import { LAB_VALUE_LIMITS } from "../../db/schema/timeline/labValues";
import { LAB_TESTS } from "./labTestList";
import { foldLabName, labUnitsOf } from "./labTestLookup";

const every = LAB_TESTS.map((test) => ({
  test,
  names: [test.name, ...(test.es ? [test.es] : []), ...test.others],
}));

describe("the list of lab tests", () => {
  it("gives a name to one test only, however it is spaced", () => {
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

  it("holds only what a result can: names and units within the saved limits, none blank or given twice", () => {
    const unfit = every.filter(({ test, names }) => {
      const units = [
        ...(test.unit === null || test.unit === "words" ? [] : [test.unit]),
        ...(test.units ?? []),
      ];
      return (
        names.some((name) => name !== name.trim() || name.length > LAB_VALUE_LIMITS.name) ||
        units.some((unit) => !unit || unit !== unit.trim() || unit.length > LAB_VALUE_LIMITS.unit) ||
        (test.unit === null && units.length > 0) ||
        // `labUnitsOf` drops a unit said twice: with all it can hold, it holds every one.
        labUnitsOf(test).length !== Math.min(units.length, 3)
      );
    });
    expect(unfit.map(({ test }) => test.name)).toEqual([]);
  });
});
