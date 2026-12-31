import { afterEach, expect, it, vi } from "vitest";
import { dropSheetPhoto } from "./sheetPhone";

const plugin = vi.hoisted(() => ({ drop: vi.fn<() => Promise<void>>() }));
vi.mock("@capacitor/core", () => ({ registerPlugin: () => plugin }));

afterEach(() => vi.restoreAllMocks());

it("a photo the phone couldn't forget leaves a trace; a phone with no such plugin held none", async () => {
  const warned = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  plugin.drop.mockRejectedValueOnce(Object.assign(new Error("not implemented"), { code: "UNIMPLEMENTED" }));
  await dropSheetPhoto();
  expect(warned).not.toHaveBeenCalled();
  plugin.drop.mockRejectedValueOnce(new Error("bridge"));
  await dropSheetPhoto();
  expect(warned).toHaveBeenCalledOnce();
});
