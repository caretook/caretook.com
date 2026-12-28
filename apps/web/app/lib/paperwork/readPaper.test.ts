import type { Still, StillRefusal } from "../scan/readStill";

import { beforeEach, expect, it, vi } from "vitest";
import { stillFrom } from "../scan/readStill";
import { stillOnce } from "./readPaper";

vi.mock("../scan/readStill", () => ({ stillFrom: vi.fn() }));
const reads = vi.mocked(stillFrom);
const page: Still = {
  text: { lines: [{ text: "Rest." }], barcodes: [], pages: 1, pagesRead: 1 },
  photo: false,
};
const noReader: StillRefusal = { kind: "noReader" };

beforeEach(() => reads.mockReset());

it("reads one file once", async () => {
  reads.mockResolvedValue(page);
  const file = new Blob(["a"]);
  expect(await Promise.all([stillOnce(file, false), stillOnce(file, false)])).toEqual([page, page]);
  await stillOnce(file, false);
  expect(reads).toHaveBeenCalledTimes(1);
});

it("tries a refused or failed one anew", async () => {
  const file = new Blob(["a"]);
  reads.mockResolvedValueOnce(noReader).mockRejectedValueOnce(new Error("lost")).mockResolvedValueOnce(page);
  expect(await stillOnce(file, false)).toEqual(noReader);
  await expect(stillOnce(file, false)).rejects.toThrow("lost");
  expect(await stillOnce(file, false)).toEqual(page);
});
