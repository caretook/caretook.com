import type { LocalDocument } from "./documents.sync";

import { ERRORS } from "@caretook/data/errors";
import { ORPCError } from "@orpc/client";
import { beforeEach, expect, it, vi } from "vitest";
import { stillFrom } from "../scan/readStill";
import { openDocument } from "./openDocument";
import { readAgain } from "./readAgain";

const setText = vi.hoisted(() => vi.fn<() => Promise<unknown>>());
vi.mock("../core/rpc", () => ({ rpc: { documents: { setText } } }));
vi.mock("../scan/readStill", () => ({ stillFrom: vi.fn() }));
vi.mock("./openDocument", () => ({ openDocument: vi.fn() }));

const DOCUMENT = { id: "d1", name: "visit.pdf", mime: "application/pdf" } as LocalDocument;
/** The server's refusal, as the client throws it. */
const rpcError = (code: "documentService:textFull" | "documentService:notAllowed") =>
  new ORPCError("CONFLICT", {
    status: ERRORS[code].statusCode,
    message: ERRORS[code].message,
    data: { code },
  });
const again = () => readAgain(DOCUMENT, { canCapture: false, forUser: "u1" });

beforeEach(() => {
  vi.mocked(openDocument).mockResolvedValue({
    ok: true,
    url: "blob:made-up",
    file: new Blob(["%PDF"]),
  });
  vi.mocked(stillFrom).mockResolvedValue({
    text: { lines: [{ text: "Rest at home." }], barcodes: [], pages: 1, pagesRead: 1 },
    photo: false,
  });
});

it("hands the file on where the group's search is full, and says so", async () => {
  setText.mockRejectedValueOnce(rpcError("documentService:textFull"));
  const result = await again();
  expect(result).toMatchObject({ ok: true, full: expect.stringContaining("Search is full") as string });
  expect("file" in result && result.file.name).toBe("visit.pdf");
});

it("throws any other refusal", async () => {
  setText.mockRejectedValueOnce(rpcError("documentService:notAllowed"));
  await expect(again()).rejects.toThrow();
});
