import { beforeEach, expect, test, vi } from "vitest";
import { addEntryFile } from "./addEntryFile";
import { keepPdfs, pdfSaid } from "./keepPdf";

vi.mock("./addEntryFile", () => ({ addEntryFile: vi.fn() }));

const files = ["one.pdf", "two.pdf"].map((name) => new File(["%PDF"], name));
const db = { userId: "u1" } as Parameters<typeof keepPdfs>[0];
const keep = () => keepPdfs(db, { groupId: "g1", entryId: "e1", files });

beforeEach(() => vi.spyOn(console, "error").mockImplementation(() => undefined));

test("with one of two kept, the line says how many are in Files, not that none could be", async () => {
  vi.mocked(addEntryFile)
    .mockResolvedValueOnce({ ok: true, id: "f1" } as Awaited<ReturnType<typeof addEntryFile>>)
    .mockRejectedValueOnce(new Error("storage full"));
  const kept = await keep();
  expect(kept?.kept).toBe(false);
  expect(pdfSaid(kept).join()).toMatch(/1\D+2/);
});

test("with none kept, it says so as for one", async () => {
  vi.mocked(addEntryFile).mockRejectedValue(new Error("storage full"));
  expect(pdfSaid(await keep())).toEqual(pdfSaid({ kept: false }));
});
