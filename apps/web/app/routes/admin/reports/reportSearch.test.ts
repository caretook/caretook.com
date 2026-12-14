import { describe, expect, it } from "vitest";
import { parseReportsSearch, reportsSearch } from "./reportSearch";

describe("reports search", () => {
  it("defaults to New's first page, whatever the address says that isn't a status or page", () => {
    expect(parseReportsSearch("")).toEqual({ status: "new", page: 1 });
    expect(parseReportsSearch("?status=open&page=0")).toEqual({ status: "new", page: 1 });
    expect(parseReportsSearch("?page=2.5")).toEqual({ status: "new", page: 1 });
  });

  it("round-trips a status and page, leaving the defaults out of the address", () => {
    expect(reportsSearch("new")).toBe("");
    expect(reportsSearch("looking", 3)).toBe("?status=looking&page=3");
    expect(parseReportsSearch(reportsSearch("done", 2))).toEqual({ status: "done", page: 2 });
  });
});
