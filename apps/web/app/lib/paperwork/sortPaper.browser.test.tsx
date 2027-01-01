import type { ScanLine } from "@caretook/data/domain";

import { drugNames } from "@caretook/data/domain";
import { PAPER_DRUGS } from "@caretook/data/scan-papers";
import { afterEach, expect, onTestFinished, test, vi } from "vitest";
import { medicationReaders } from "../medications/medicationReaders";
import { paperSorted } from "./paperSorted";
import { pagesSorted } from "./pagesSorted";
import { sortPages, sortPaper } from "./sortPaper";

// A long paper is sorted beside the screen, by the same rules. The paper and everybody on it are made up.

const readers = medicationReaders({
  // As the app's own list has it: a function, which no worker can be sent.
  names: { ...drugNames(PAPER_DRUGS), mayBe: () => true },
  passes: [],
  labelWords: { label: (key) => key, value: (_, value) => value },
});
const HOME = ["Lisinopril 10 mg", "Metoprolol 25 mg"];
/** A paper of so many pages: prose, and now and then a medicine to take at home, a visit and a contact. */
const paperOf = (pages: number) => {
  const lines = Array.from({ length: pages }, (_, page): ScanLine[] =>
    [
      `Care notes, part ${page + 1}`,
      ...Array.from(
        { length: 14 },
        (_, i) => `The patient rested well and walked ${i + page} steps that day.`,
      ),
      ...(page % 20 === 4
        ? [
            "Medications to take at home",
            `${HOME[Math.floor(page / 20)]} tablet - 1 tablet daily`,
            "Follow-up appointments",
            `Mira Lark, MD, Cardiology, December ${10 + page / 4}, 2026 at 9:00 AM, 555-0142`,
          ]
        : []),
    ].map((text, i) => ({ text, page, box: { x: 0, y: i * 30, width: text.length * 10, height: 20 } })),
  ).flat();
  return { text: { lines, barcodes: [], pages, pagesRead: pages }, photo: false };
};
/** The workers started while the test runs. */
const started = () => {
  const workers = vi.fn();
  const Real = window.Worker;
  vi.stubGlobal(
    "Worker",
    class extends Real {
      constructor(...from: ConstructorParameters<typeof Worker>) {
        super(...from);
        workers();
      }
    },
  );
  return workers;
};

afterEach(() => vi.unstubAllGlobals());

test("a long paper gives the rows the rules give, and the page goes on meanwhile", async () => {
  // Just past the pages sorted here: a longer one takes seconds each way, on a busy machine past the test's limit.
  const long = paperOf(26);
  const workers = started();
  let ticks = 0;
  const timer = setInterval(() => ticks++, 5);
  onTestFinished(() => clearInterval(timer));
  const sorted = await sortPaper(long, readers);
  // Sorted here, the page would have stood still from the first line to the last.
  expect(ticks).toBeGreaterThan(5);
  expect(workers).toHaveBeenCalledOnce();
  expect(sorted.read.rows.map(({ reading }) => reading.values.name)).toEqual(
    expect.arrayContaining(["Lisinopril", "Metoprolol"]),
  );
  expect(sorted).toEqual(paperSorted(long, readers.paperOf));
});

test("a long file's contacts, read as one kind of page, are the rows the rules give, from the worker", async () => {
  const { text, photo } = paperOf(5);
  const workers = started();
  const rows = await sortPages({ text, photo }, "contacts");
  expect(workers).toHaveBeenCalledOnce();
  expect(rows.length).toBeGreaterThan(0);
  expect(rows).toEqual(pagesSorted({ still: { text, photo }, kind: "contacts" }));
});

test("a paper of the first pages alone starts no worker", async () => {
  const workers = started();
  const short = paperOf(20);
  expect(await sortPaper(short, readers)).toEqual(paperSorted(short, readers.paperOf));
  expect(workers).not.toHaveBeenCalled();
});

test("a worker that fails says so", async () => {
  const broken = URL.createObjectURL(new Blob(["throw new Error('no')"], { type: "text/javascript" }));
  const Real = window.Worker;
  vi.stubGlobal(
    "Worker",
    class extends Real {
      constructor() {
        super(broken);
      }
    },
  );
  await expect(sortPaper(paperOf(21), readers)).rejects.toThrow("couldn't be sorted");
});
