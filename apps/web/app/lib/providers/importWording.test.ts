import type { ImportResult } from "./providerImport";

import { describe, expect, it } from "vitest";
import { fromGroupHeading, importButtonLabel, importSummary, notesStayIn } from "./importWording";

const added = (id: string, ...places: ImportResult["places"]): ImportResult => ({
  sourceId: `s-${id}`,
  status: "added",
  id,
  places,
});
const here = (id: string): ImportResult => ({ ...added(id), status: "alreadyHere" });
const copied = (id: string) => ({ id, status: "copied" as const });

describe("import wording", () => {
  it("names the group and the count", () => {
    expect(fromGroupHeading("Lou Lindqvist")).toBe("From Lou Lindqvist");
    expect(notesStayIn("Lou Lindqvist")).toBe("Contact notes stay in Lou Lindqvist.");
    expect(importButtonLabel(3)).toBe("Import 3");
  });

  it("summarises what was added and skipped", () => {
    expect(importSummary([added("a")])).toBe("Imported 1 contact.");
    expect(importSummary([added("a"), added("b"), here("c")])).toBe(
      "Imported 2 contacts. 1 was already here.",
    );
    expect(importSummary([here("a"), here("b")])).toBe("Nothing imported: 2 were already here.");
    expect(importSummary([])).toBe("Nothing imported.");
  });

  it("counts the places copied along with their people once each, and not when it was chosen too", () => {
    expect(importSummary([added("a", copied("p")), added("b", copied("p"))])).toBe(
      "Imported 2 contacts and 1 place.",
    );
    expect(importSummary([added("a", copied("p"), copied("q"))])).toBe("Imported 1 contact and 2 places.");
    expect(importSummary([added("a", copied("p")), added("p")])).toBe("Imported 2 contacts.");
    expect(importSummary([added("a", { id: "p", status: "reused" })])).toBe("Imported 1 contact.");
  });
});
