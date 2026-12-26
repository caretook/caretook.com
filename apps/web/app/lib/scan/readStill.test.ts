import type { StillText } from "~/lib/native/textCapture";
import type { WebPdf } from "./webPdf";

import { beforeEach, expect, it, vi } from "vitest";
import { OWN_TEXT_WAIT_MS, stillFrom } from "./readStill";

const own = vi.fn<(file: Blob) => Promise<WebPdf>>();
const phone = vi.fn<(file: Blob) => Promise<{ text: StillText } | { failed: true }>>();

vi.mock("./webPdf", () => ({ readWebPdf: (file: Blob) => own(file) }));
vi.mock("~/lib/native/textCapture", () => ({
  readPdf: (file: Blob) => phone(file),
  readPicture: () => Promise.resolve({ failed: true }),
  readPictureLines: () => Promise.resolve(null),
}));
vi.mock("~/lib/documents/documentFile", () => ({
  prepareFile: async (file: Blob) => ({ bytes: new Uint8Array(await file.arrayBuffer()), mime: file.type }),
}));

const text = (word: string): StillText => ({
  lines: [{ text: word, box: { x: 0, y: 0, width: 40, height: 9 }, page: 0 }],
  barcodes: [],
  pages: 1,
  pagesRead: 1,
});
const pdf = new Blob(["%PDF-1.4 made up"], { type: "application/pdf" });

beforeEach(() => {
  // The chunk's loader counts on the window.
  vi.stubGlobal("window", {});
  own.mockReset();
  phone.mockReset();
});

it("a phone that scans reads a PDF's own text first, and asks its own reader nothing", async () => {
  own.mockResolvedValue({ text: text("Sodium") });
  expect(await stillFrom(pdf, true)).toEqual({ text: text("Sodium"), photo: false });
  expect(phone).not.toHaveBeenCalled();
});

it.each([
  ["has no text of its own", () => Promise.resolve<WebPdf>({ failed: "picture" })],
  ["can't be opened there", () => Promise.resolve<WebPdf>({ failed: "unreadable" })],
  ["breaks that reader", () => Promise.reject(new Error("made up"))],
])("a PDF that %s is read by the phone's reader", async (_why, answer) => {
  own.mockImplementation(answer);
  phone.mockResolvedValue({ text: text("Potassium") });
  expect(await stillFrom(pdf, true)).toEqual({ text: text("Potassium"), photo: false });
});

it("a PDF neither can read is unreadable", async () => {
  own.mockResolvedValue({ failed: "unreadable" });
  phone.mockResolvedValue({ failed: true });
  expect(await stillFrom(pdf, true)).toEqual({ kind: "unreadable" });
});

it("where nothing scans, a PDF with no text of its own is said to be pictures, and the phone's reader isn't asked", async () => {
  own.mockResolvedValue({ failed: "picture" });
  expect(await stillFrom(pdf, false)).toEqual({ kind: "picturePdf" });
  expect(phone).not.toHaveBeenCalled();
});

it("a reader that never answers doesn't hold the scan: the phone's reader takes the file", async () => {
  vi.useFakeTimers();
  try {
    own.mockReturnValue(new Promise(() => {}));
    phone.mockResolvedValue({ text: text("Chloride") });
    const still = stillFrom(pdf, true);
    await vi.advanceTimersByTimeAsync(OWN_TEXT_WAIT_MS);
    expect(await still).toEqual({ text: text("Chloride"), photo: false });
  } finally {
    vi.useRealTimers();
  }
});
