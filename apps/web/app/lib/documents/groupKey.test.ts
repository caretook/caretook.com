import { beforeEach, describe, expect, it, vi } from "vitest";

// The group key is asked of the server once per group, and sign-out (or a
// different user opening the device's copy) forgets it. The API is a stand-in.

const api = vi.hoisted(() => ({ groupKey: vi.fn() }));
vi.mock("../core/rpc", () => ({ rpc: { documents: api } }));

const { forgetGroupKeys, groupKeyFor } = await import("./groupKey");
const { forgetUserData } = await import("../auth/forgetUserData");

const GROUP = "g1";
// "AQID": the bytes 1, 2, 3 in base64url; a fictional key.
const KEY = "AQID";

beforeEach(() => {
  forgetGroupKeys();
  api.groupKey.mockReset();
  api.groupKey.mockResolvedValue({ key: KEY });
});

describe("groupKeyFor", () => {
  it("asks the server once for two calls with the same group", async () => {
    const [a, b] = await Promise.all([groupKeyFor(GROUP), groupKeyFor(GROUP)]);
    await groupKeyFor(GROUP);
    expect(api.groupKey).toHaveBeenCalledTimes(1);
    expect([...a]).toEqual([1, 2, 3]);
    expect(b).toBe(a);
  });

  it("asks again after forgetGroupKeys", async () => {
    await groupKeyFor(GROUP);
    forgetGroupKeys();
    await groupKeyFor(GROUP);
    expect(api.groupKey).toHaveBeenCalledTimes(2);
  });

  it("asks again after forgetUserData", async () => {
    await groupKeyFor(GROUP);
    void forgetUserData();
    await groupKeyFor(GROUP);
    expect(api.groupKey).toHaveBeenCalledTimes(2);
  });

  it("keeps a key asked after a forget when the earlier ask fails", async () => {
    let refuse!: (error: Error) => void;
    api.groupKey.mockReturnValueOnce(new Promise((_, reject) => (refuse = reject)));
    const first = groupKeyFor(GROUP);
    forgetGroupKeys();
    await groupKeyFor(GROUP);
    refuse(new Error("offline"));
    await expect(first).rejects.toThrow();
    await groupKeyFor(GROUP);
    expect(api.groupKey).toHaveBeenCalledTimes(2);
  });
});
