import { describe, expect, it } from "vitest";
import { startedEntryTime } from "./startedEntry";

const ZONE = "America/Los_Angeles";
// 9:30 am on 10 June 2027 in Los Angeles.
const ADDED = "2027-06-10T16:30:00.000Z";

describe("startedEntryTime", () => {
  it("follows a set start day, before or after the add day, at its start in the recipient's zone", () => {
    expect(startedEntryTime({ status: "current", startedOn: "2027-06-01" }, ADDED, ZONE)).toBe(
      "2027-06-01T07:00:00.000Z",
    );
    expect(startedEntryTime({ status: "current", startedOn: "2027-06-14" }, ADDED, ZONE)).toBe(
      "2027-06-14T07:00:00.000Z",
    );
  });

  it("keeps the add's time on the add day or with no start day", () => {
    expect(startedEntryTime({ status: "current", startedOn: "2027-06-10" }, ADDED, ZONE)).toBe(ADDED);
    expect(startedEntryTime({ status: "current", startedOn: null }, ADDED, ZONE)).toBe(ADDED);
  });

  it("falls back to a stopped one's earlier stop day, never a later one", () => {
    expect(startedEntryTime({ status: "completed", stoppedOn: "2027-06-02" }, ADDED, ZONE)).toBe(
      "2027-06-02T07:00:00.000Z",
    );
    expect(startedEntryTime({ status: "completed", stoppedOn: "2027-06-12" }, ADDED, ZONE)).toBe(ADDED);
  });
});
