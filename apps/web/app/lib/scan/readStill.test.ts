import type { PdfRange, StillText } from "~/lib/native/textCapture";
import type { ScanLine, ScanText } from "@caretook/data/domain";
import type { Still } from "./readStill";
import type { OneReader, ScreenReader } from "./scanFound";
import type { WebPdf } from "./webPdf";

import { beforeEach, expect, it, vi } from "vitest";
import { forOne, OWN_TEXT_WAIT_MS, pagesOf, readingsOf, readStill, stillFrom } from "./readStill";
import { rowsOf } from "./rowsOf";

const own =
  vi.fn<
    (
      file: Blob,
      stop?: AbortSignal,
      onPicture?: (pages: number[]) => void,
      range?: PdfRange,
    ) => Promise<WebPdf>
  >();
const phone =
  vi.fn<
    (
      file: Blob,
      fast?: boolean,
      pictures?: readonly number[],
      range?: PdfRange,
    ) => Promise<{ text: StillText } | { failed: true }>
  >();
type Again = (first: readonly ScanLine[]) => Promise<readonly ScanLine[] | null>;
const picture =
  vi.fn<(file: Blob, fast?: boolean, again?: Again) => Promise<{ text: StillText } | { failed: true }>>();
const bands = vi.fn<() => Promise<ScanLine[] | null>>();

vi.mock("./webPdf", () => ({ readWebPdf: (...asked: Parameters<typeof own>) => own(...asked) }));
vi.mock("~/lib/native/textCapture", () => ({
  readPdf: (...asked: Parameters<typeof phone>) => phone(...asked),
  readPicture: (...asked: Parameters<typeof picture>) => picture(...asked),
  readPictureLines: () => Promise.resolve(null),
}));
vi.mock("./pageStrips", () => ({ readBands: () => bands() }));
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
  bands.mockReset();
  bands.mockResolvedValue(null);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

it("a phone that scans reads a PDF's own text first, and asks its own reader nothing", async () => {
  own.mockResolvedValue({ text: text("Sodium"), pictures: [] });
  expect(await stillFrom(pdf, true)).toEqual({ text: text("Sodium"), photo: false });
  expect(phone).not.toHaveBeenCalled();
});

it.each([
  ["has no text of its own", () => Promise.resolve<WebPdf>({ failed: "picture", pictures: [] })],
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
  own.mockResolvedValue({ failed: "picture", pictures: [0] });
  expect(await stillFrom(pdf, false)).toEqual({ kind: "picturePdf" });
  expect(phone).not.toHaveBeenCalled();
});

it("where nothing scans, a photo is said to be no PDF, and no reader is asked", async () => {
  expect(await stillFrom(new Blob(["made up"], { type: "image/jpeg" }), false)).toEqual({ kind: "notPdf" });
  expect(own).not.toHaveBeenCalled();
  expect(picture).not.toHaveBeenCalled();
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

it("a scan too slow to open is given to the phone with the pages to draw", async () => {
  vi.useFakeTimers();
  try {
    own.mockImplementation((_file, _stop, onPicture) => {
      onPicture?.([0, 1, 2]);
      return new Promise(() => {});
    });
    phone.mockResolvedValue({ text: text("Chloride") });
    const still = stillFrom(pdf, true);
    await vi.advanceTimersByTimeAsync(OWN_TEXT_WAIT_MS);
    await still;
    expect(phone).toHaveBeenCalledExactlyOnceWith(expect.any(Blob), false, [0, 1, 2], undefined);
  } finally {
    vi.useRealTimers();
  }
});

it("a reading that fails part way still names the pages to draw", async () => {
  own.mockImplementation((_file, _stop, onPicture) => {
    onPicture?.([0, 1]);
    return Promise.resolve({ failed: "unreadable" });
  });
  phone.mockResolvedValue({ text: text("Chloride") });
  await stillFrom(pdf, true);
  expect(phone).toHaveBeenCalledExactlyOnceWith(expect.any(Blob), false, [0, 1], undefined);
});

it.each<[string, WebPdf, number[]]>([
  ["a page that is a picture among its typed ones", { text: text("Cover"), pictures: [1] }, [1]],
  ["only pictures, each with a footer", { failed: "picture", pictures: [0, 1] }, [0, 1]],
])("a PDF with %s is the phone's to read, told which they are", async (_what, answer, pictures) => {
  own.mockResolvedValue(answer);
  phone.mockResolvedValue({ text: text("Every page") });
  expect(await stillFrom(pdf, true)).toEqual({ text: text("Every page"), photo: false });
  expect(phone).toHaveBeenCalledExactlyOnceWith(expect.any(Blob), false, pictures, undefined);
});

it("where nothing scans, the typed pages are read and the pictures counted", async () => {
  own.mockResolvedValue({ text: text("Cover"), pictures: [1] });
  const still = await stillFrom(pdf, false);
  expect(still).toEqual({ text: { ...text("Cover"), unread: 1 }, photo: false });
  expect(pagesOf((still as Still).text)).toEqual({ read: 1, pages: 1, unread: 1 });
  expect(pagesOf(text("Cover"))).toBeUndefined();
});

it("a drawn PDF's rows were seen, as a photo's are, and its edges cut nothing", async () => {
  const readRows = vi.fn((_text: ScanText) => []);
  const reader = { kind: "labResults", target: { rows: "many", readRows } } as unknown as ScreenReader;
  const drawn = { ...text("Every page"), drawn: true };
  await readingsOf({ text: drawn, photo: false }, [reader]);
  expect(readRows).toHaveBeenLastCalledWith({ ...drawn, seen: true });
  await readingsOf({ text: text("Typed"), photo: false }, [reader]);
  expect(readRows).toHaveBeenLastCalledWith(text("Typed"));
  const label = { target: { knowsWord: () => false } } as unknown as OneReader;
  expect(forOne(label, { text: drawn, photo: false })).toBe(drawn);
});

it("a photo never goes to the PDF's reader", async () => {
  picture.mockResolvedValue({ text: text("Magnesium") });
  const photo = new Blob(["made up"], { type: "image/jpeg" });
  expect(await stillFrom(photo, true)).toMatchObject({ text: text("Magnesium"), photo: true });
  expect(own).not.toHaveBeenCalled();
  expect(phone).not.toHaveBeenCalled();
});

it("a photo goes on with the lines that stand, as they lie in it: its bands' where its print was small", async () => {
  const at = (word: string, tilt: number): ScanLine[] => [
    { text: word, box: { x: 9, y: 70, width: 40, height: 9 }, tilt },
  ];
  picture.mockImplementation(async (_file, _fast, again) => {
    await again?.(at("first", 0.1));
    return { text: text("turned level") };
  });
  const photo = new Blob(["made up"], { type: "image/jpeg" });
  const once = (await stillFrom(photo, true)) as Still;
  expect(await once.picture?.photo.text()).toBe("made up");
  expect(once.picture?.lines).toEqual(at("first", 0.1));
  bands.mockResolvedValue(at("band", 0.2));
  const twice = (await stillFrom(photo, true)) as Still;
  expect(twice.picture?.lines).toEqual(at("band", 0.2));
  // Handed over beside the still, never in it: one place to drop it from.
  const found = await readStill(twice, []);
  expect(found.pictures).toEqual([twice.picture]);
  expect(found.still).toEqual({ text: text("turned level"), photo: true });
});

it("reads other pages of a PDF where asked, the phone's reader where one is a picture, which alone says its pages", async () => {
  const range = { from: 20, to: 34, onPage: vi.fn(), enough: new AbortController().signal };
  const typed = { text: text("Typed"), pictures: [] };
  own.mockResolvedValue(typed);
  // The website, whose one reader says its pages.
  expect(await stillFrom(pdf, false, range)).toEqual({ text: typed.text, photo: false });
  expect(own.mock.lastCall![3]).toBe(range);
  expect(await stillFrom(pdf, true, range)).toEqual({ text: typed.text, photo: false });
  expect(own.mock.lastCall![3]).toEqual({ ...range, onPage: undefined });
  expect(phone).not.toHaveBeenCalled();

  own.mockResolvedValue({ text: text("Typed"), pictures: [3] });
  phone.mockResolvedValue({ text: text("Seen") });
  expect(await stillFrom(pdf, true, range)).toEqual({ text: text("Seen"), photo: false });
  expect(phone.mock.lastCall!.slice(2)).toEqual([[3], range]);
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
