import type { Still, StillRefusal } from "../scan/readStill";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { textRead } from "../documents/fileText";
import { stillFrom } from "../scan/readStill";
import { firstStill, pagesLeft, readFurther, readPaper, stillOnce } from "./readPaper";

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

describe("reading on in a long file", () => {
  /** A PDF of so many pages, each of one line; its reader stops where `enough` says, as the real ones do. */
  const long = async (pages: number) => {
    const file = new Blob([String(pages)], { type: "application/pdf" });
    reads.mockImplementation((_file, _canCapture, { from, to, onPage, enough } = { from: 0, to: 20 }) => {
      const lines: { text: string; page: number }[] = [];
      for (let at = from; at < Math.min(to, pages) && !(at > from && enough?.aborted); at++) {
        onPage?.(at + 1);
        lines.push({ text: `Page ${at + 1}`, page: at - from });
      }
      return Promise.resolve({
        text: { lines, barcodes: [], pages, pagesRead: lines.length },
        photo: false,
      });
    });
    await stillOnce(file, false);
    return file;
  };
  const linesOf = async (file: Blob) =>
    (await readPaper([file], false)).still!.text.lines.map(({ text, page }) => [text, page]);
  const upTo = (pages: number) => Array.from({ length: pages }, (_, i) => [`Page ${i + 1}`, i]);

  afterEach(() => vi.unstubAllGlobals());

  it("gives every page once, joined to the first ones, and what is stored stays theirs", async () => {
    const file = await long(34);
    const stored = textRead(file);
    expect(stored).toMatchObject({ pages: 34, pagesRead: 20 });
    expect(pagesLeft([file])).toEqual({ left: 14, beyond: false });
    const started: number[] = [];
    await readFurther([file], false, { onPage: (page) => started.push(page) });
    expect(started).toEqual(Array.from({ length: 14 }, (_, i) => 21 + i));
    expect(await linesOf(file)).toEqual(upTo(34));
    expect((await readPaper([file], false)).still!.text).toMatchObject({ pages: 34, pagesRead: 34 });
    expect(pagesLeft([file]).left).toBe(0);
    expect(textRead(file)).toBe(stored);
  });

  it("places the later pages under the first ones, each of which its reader gives from its own top", async () => {
    const file = new Blob(["placed"], { type: "application/pdf" });
    const line = (text: string, y: number, page: number) => ({
      text,
      page,
      box: { x: 0, y, width: 50, height: 10 },
    });
    reads.mockImplementation((_file, _canCapture, range) =>
      Promise.resolve({
        text: {
          lines: range ? [line("Third", 40, 0)] : [line("First", 40, 0), line("Second", 80, 1)],
          barcodes: [],
          pages: 3,
          pagesRead: range ? 1 : 2,
        },
        photo: false,
      }),
    );
    await stillOnce(file, false);
    await readFurther([file], false);
    const { lines } = (await readPaper([file], false)).still!.text;
    expect(lines.map(({ text }) => text)).toEqual(["First", "Second", "Third"]);
    expect(lines[2]!.box!.y).toBeGreaterThanOrEqual(90);
  });

  it("stopped, goes on from the page after the last one read", async () => {
    const file = await long(34);
    const stop = new AbortController();
    await readFurther([file], false, { onPage: (page) => page === 27 && stop.abort(), enough: stop.signal });
    expect(await linesOf(file)).toEqual(upTo(27));
    expect(pagesLeft([file]).left).toBe(7);
    await readFurther([file], false);
    expect(reads.mock.lastCall![2]).toMatchObject({ from: 27, to: 34 });
    expect(await linesOf(file)).toEqual(upTo(34));
  });

  it("ends at the hundredth page, and says that the file goes on", async () => {
    const file = await long(240);
    expect(pagesLeft([file])).toEqual({ left: 80, beyond: true });
    await readFurther([file], false);
    expect((await readPaper([file], false)).still!.text).toMatchObject({ pages: 240, pagesRead: 100 });
    expect(pagesLeft([file])).toEqual({ left: 0, beyond: true });
  });

  it("gives the first pages' words alone where they may be kept", async () => {
    const file = await long(34);
    await readFurther([file], false);
    expect(firstStill([file])!.text).toMatchObject({ pages: 34, pagesRead: 20 });
  });

  it("takes back no pages another reading has gone on from", async () => {
    const file = await long(34);
    const stop = new AbortController();
    const takeBack = await readFurther([file], false, {
      onPage: (page) => page === 24 && stop.abort(),
      enough: stop.signal,
    });
    await readFurther([file], false);
    takeBack();
    expect(await linesOf(file)).toEqual(upTo(34));
  });

  it("changes nothing where the pages can't be read", async () => {
    const file = await long(34);
    reads.mockResolvedValue({ kind: "unreadable" });
    await expect(readFurther([file], false)).rejects.toThrow("couldn't be read");
    expect(await linesOf(file)).toEqual(upTo(20));
    expect(pagesLeft([file]).left).toBe(14);
  });

  it("counts a second file's pages after the first's", async () => {
    const [one, two] = [await long(3), await long(22)];
    const onPage = vi.fn();
    await readFurther([one, two], false, { onPage });
    expect(onPage.mock.calls).toEqual([[24], [25]]);
  });
});
