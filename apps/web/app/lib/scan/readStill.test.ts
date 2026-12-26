import type { StillText } from "~/lib/native/textCapture";
import type { WebPdf } from "./webPdf";

import { beforeEach, expect, it, vi } from "vitest";
import { OWN_TEXT_WAIT_MS, rowsOf, stillFrom } from "./readStill";

const own = vi.fn<(file: Blob) => Promise<WebPdf>>();
const phone = vi.fn<(file: Blob) => Promise<{ text: StillText } | { failed: true }>>();
const picture = vi.fn<(file: Blob) => Promise<{ text: StillText } | { failed: true }>>();

vi.mock("./webPdf", () => ({ readWebPdf: (file: Blob) => own(file) }));
vi.mock("~/lib/native/textCapture", () => ({
  readPdf: (file: Blob) => phone(file),
  readPicture: (file: Blob) => picture(file),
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
  picture.mockReset();
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

it("a phone that scans reads a PDF's own text first, and asks its own reader nothing", async () => {
  own.mockResolvedValue({ text: text("Sodium"), bare: 0 });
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

it("a PDF with a page of pictures among its typed ones is the phone's to read: no page is dropped", async () => {
  own.mockResolvedValue({ text: text("Cover"), bare: 1 });
  phone.mockResolvedValue({ text: text("Every page") });
  expect(await stillFrom(pdf, true)).toEqual({ text: text("Every page"), photo: false });
  expect(console.warn).toHaveBeenCalledWith(expect.any(String), "picturePages");
});

it("a photo never goes to the PDF's reader", async () => {
  picture.mockResolvedValue({ text: text("Magnesium") });
  const photo = new Blob(["made up"], { type: "image/jpeg" });
  expect(await stillFrom(photo, true)).toEqual({ text: text("Magnesium"), photo: true });
  expect(own).not.toHaveBeenCalled();
  expect(phone).not.toHaveBeenCalled();
});

// Last: it loads the module anew, with no chunk to be had.
it("a reader that can't be had leaves the file to the phone's reader, and says why", async () => {
  // The chunk's import fails: offline before its first use.
  vi.resetModules();
  vi.doMock("./webPdf", () => {
    throw new Error("made up: no chunk");
  });
  try {
    const fresh = await import("./readStill");
    phone.mockResolvedValue({ text: text("Calcium") });
    expect(await fresh.stillFrom(pdf, true)).toEqual({ text: text("Calcium"), photo: false });
    expect(console.warn).toHaveBeenCalledWith(expect.any(String), "noReader");
    expect(await fresh.stillFrom(pdf, false)).toEqual({ kind: "noReader" });
  } finally {
    vi.doUnmock("./webPdf");
    vi.resetModules();
  }
});

it("asks for what a text only names when the page's rules read no row of their own, a line they offer or not", () => {
  type Target = Parameters<typeof rowsOf>[0];
  const made = (name: string, doubt?: "missed") =>
    ({ reading: { values: { name }, unsure: [] }, source: name, ...(doubt && { doubt }) }) as ReturnType<
      Target["readRows"]
    >[number];
  const target = (rows: string[], offered: string[], named: string[]) =>
    ({
      readRows: () => [...rows.map((name) => made(name)), ...offered.map((name) => made(name, "missed"))],
      readMentions: () => named.map((name) => made(name)),
    }) as unknown as Target;
  const names = (from: Target) =>
    rowsOf(from, { lines: [], barcodes: [] }).map((row) => row.reading.values.name);
  // Only a line offered as a row: what the text names is still asked for, all of it.
  expect(names(target([], ["Aspirin"], ["Lisinopril", "Metformin", "Aspirin"]))).toEqual([
    "Lisinopril",
    "Metformin",
    "Aspirin",
  ]);
  // An offered line that none of them came from is offered still, after them.
  expect(names(target([], ["the white one 25 mg", "Aspirin"], ["Lisinopril", "Aspirin"]))).toEqual([
    "Lisinopril",
    "Aspirin",
    "the white one 25 mg",
  ]);
  // Nothing named either: the offered line stays.
  expect(names(target([], ["Aspirin"], []))).toEqual(["Aspirin"]);
});
