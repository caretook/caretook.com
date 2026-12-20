import { afterAll, describe, expect, it, vi } from "vitest";
import { reportDetails } from "./reportDetails";

vi.stubGlobal("document", { querySelector: () => null });
afterAll(() => vi.unstubAllGlobals());

const SYNC = {
  connected: true,
  uploading: false,
  downloading: false,
  hasSynced: true,
  stalled: false,
  uploadFailed: false,
  waiting: 2,
  notSaved: 0,
};

describe("the sync in a problem report", () => {
  it.each([
    ["ok", {}],
    ["offline", { connected: false }],
    ["failing", { stalled: true }],
    ["failing", { stalled: true, connected: false }],
  ] as const)("reads %s with %j", (state, given) => {
    expect(reportDetails({ ...SYNC, ...given }, []).sync).toEqual({ state, waiting: 2 });
  });
});
