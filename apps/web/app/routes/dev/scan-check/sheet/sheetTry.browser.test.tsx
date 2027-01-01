import type { Drawn } from "./drawSheet.fixture";
import type * as SheetPhoneModule from "./sheetPhone";
import type { SheetNote } from "./sheetNote";
import type { PhonePhoto } from "./sheetPhone";
import type { DigitPicture, DigitWords, SheetCode } from "./sheetReader";

import { beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";
import { drawSheet } from "./drawSheet.fixture";
import { sheetFor } from "../../../../lib/booklet/sheetMap";
import { truthOf } from "./sheetNote";
import { LIMITS } from "./sheetReader";
import { SheetTry } from "./SheetTry";

const phone = {
  photo: null as PhonePhoto | null,
  /** What the text reader finds in a box, by its id; a box not in it gives no answer. */
  digits: {} as Record<string, string>,
  /** The text reader fails. */
  readerFails: false,
  /** The camera gives no photo, and why. */
  noPhoto: null as string | null,
  refuses: null as string | null,
  kept: [] as SheetNote[],
};
vi.mock("./sheetPhone", async (original) => ({
  ...(await original<typeof SheetPhoneModule>()),
  takeSheetPhoto: () =>
    Promise.resolve(phone.noPhoto ? { failed: phone.noPhoto } : (phone.photo ?? { failed: "cancelled" })),
  readDigitPictures: (pictures: DigitPicture[]): Promise<DigitWords[]> =>
    phone.readerFails
      ? Promise.reject(new Error("read"))
      : Promise.resolve(
          pictures.map(({ kind, boxes }) => {
            const text = boxes.map((id) => phone.digits[id] ?? "").join("");
            return text ? [{ text: kind === "alone" ? text.repeat(LIMITS.aloneTimes) : text }] : [];
          }),
        ),
  keepSheet: (note: SheetNote) => {
    if (!phone.refuses) phone.kept.push(structuredClone(note));
    return Promise.resolve(phone.refuses);
  },
  dropSheetPhoto: () => Promise.resolve(),
  countSheets: () => Promise.resolve(phone.kept.length),
}));

// Reading a filled sheet with a stand-in for the phone and a drawn page: what is asked, what a tap changes, and what
// is kept of each. Every mark is made up.

/** Puts a drawn side before the camera. */
const show = (code: string, marks: Record<string, Drawn> = {}, codes = (all: SheetCode[]) => all) => {
  const drawn = drawSheet(sheetFor(code)!, marks);
  phone.photo = {
    grey: drawn.grey,
    codes: codes(drawn.codes),
    phone: { model: "iPhone0,0", system: "26.0" },
  };
};
const button = (name: string | RegExp) => page.getByRole("button", { name });
const exactly = (name: string) => page.getByRole("button", { name, exact: true });
const open = async () => {
  await render(<SheetTry onBack={() => {}} />);
  await exactly("Take Photo").click();
};
/** What the last kept note knows of one box. */
const known = (id: string) => truthOf(phone.kept.at(-1)!.boxes.find((box) => box.id === id)!);

beforeEach(() => {
  localStorage.clear();
  Object.assign(phone, {
    photo: null,
    digits: {},
    readerFails: false,
    noPhoto: null,
    refuses: null,
    kept: [],
  });
});

test("an unsure tick is asked, Undo asks again, and a square and a number are mended in their rows", async () => {
  show("EXAMPLE", {
    "front.1.pain.7": "filled",
    "front.1.symptom.2": "tick",
    "front.2.void": "tick",
    "front.1.date.1": "digit",
    "front.1.date.2": "digit",
  });
  Object.assign(phone.digits, { "front.1.date.1": "1", "front.1.date.2": "7" });
  await render(<SheetTry onBack={() => {}} />);
  await page.getByRole("radio", { name: "Gel" }).click();
  await exactly("Take Photo").click();

  const question = page.getByRole("region", { name: "Is this square filled?" });
  await expect.element(question.getByText("1 of 2")).toBeVisible();
  await question.getByRole("button", { name: "Filled" }).click();
  await expect.element(question.getByText("2 of 2")).toBeVisible();
  await question.getByRole("button", { name: /Undo/ }).click();
  await expect.element(question.getByText("1 of 2")).toBeVisible();
  await question.getByRole("button", { name: "Empty" }).click();
  await question.getByRole("button", { name: "Filled" }).click();
  await expect.element(question).not.toBeInTheDocument();

  // A square the app was sure of, flipped in its own row.
  await button(/^Check-in 1, Symptoms/).click();
  const symptoms = page.getByRole("region", { name: "Check-in 1, Symptoms" });
  await symptoms.getByRole("button", { name: "Pain: 7" }).click();
  await symptoms.getByRole("button", { name: "Pain: 8" }).click();
  // A number typed across its boxes, one of them an empty one.
  await button(/^Check-in 1, When/).click();
  const when = page.getByRole("region", { name: "Check-in 1, When" });
  await when.getByRole("button", { name: "Date, digit 1: 1" }).first().click();
  for (const key of ["1", "2", "3"]) await when.getByRole("button", { name: key, exact: true }).click();
  await exactly("Save").click();

  await expect.element(page.getByText("Saved. 1 on this phone.")).toBeVisible();
  expect(known("front.1.symptom.2")).toEqual({ value: "empty", how: "answered" });
  expect(known("front.2.void")).toEqual({ value: "filled", how: "answered" });
  expect(known("front.1.pain.7")).toEqual({ value: "empty", how: "changed" });
  expect(known("front.1.pain.8")).toEqual({ value: "filled", how: "changed" });
  // The first digit was typed as it was read: nothing changed there.
  expect(known("front.1.date.1")).toEqual({ value: "1", how: "seen" });
  expect(known("front.1.date.2")).toEqual({ value: "2", how: "changed" });
  expect(known("front.1.date.3")).toEqual({ value: "3", how: "changed" });
  expect(phone.kept[0]).toMatchObject({ pen: "gel", surface: null, side: "front" });
});

test("a digit nobody could read is asked with number keys; one left unanswered is marked, and kept as not said", async () => {
  show("EXAMPLE", { "front.1.sleep.2": "digit", "front.3.void": "tick" });
  await open();
  const question = page.getByRole("region", { name: "Which digit is this?" });
  await question.getByRole("button", { name: "7", exact: true }).click();
  await expect.element(page.getByRole("region", { name: "Is this square filled?" })).toBeVisible();
  // Left as it is: its row says that it isn't sure.
  await expect.element(button(/^Check-in 3, Void this row: Void this row, not sure/)).toBeVisible();
  await exactly("Save").click();
  await expect.element(page.getByText(/^Saved/)).toBeVisible();
  expect(known("front.1.sleep.2")).toEqual({ value: "7", how: "answered" });
  expect(known("front.3.void")).toBeNull();
});

test("the other side is the same paper; the same side again is another", async () => {
  show("EXAMPLE");
  await open();
  await exactly("Save").click();
  show("EXAMPLEB");
  await button("Take the other side").click();
  await exactly("Save").click();
  await expect.element(page.getByText("Saved. 2 on this phone.")).toBeVisible();
  expect(phone.kept[1]).toMatchObject({ side: "back", pair: phone.kept[0]!.pair });
  // Both sides are there: the next photo starts a new paper.
  await expect.element(button("Take the other side")).not.toBeInTheDocument();
  show("EXAMPLE");
  await exactly("Take Photo").click();
  await exactly("Save").click();
  await expect.poll(() => phone.kept.length).toBe(3);
  await button("Take the other side").click();
  await expect.element(page.getByText(/another paper/)).toBeVisible();
  await exactly("Save").click();
  await expect.poll(() => phone.kept.length).toBe(4);
  expect(new Set(phone.kept.map(({ pair }) => pair)).size).toBe(3);
});

test("a photo with one code says so, and can be kept", async () => {
  show("EXAMPLE", {}, (codes) => codes.slice(0, 1));
  await open();
  await expect.element(page.getByRole("heading", { name: "No sheet found" })).toBeVisible();
  await expect.element(page.getByText(/Only one of/)).toBeVisible();
  await button("Keep this photo").click();
  await expect.poll(() => phone.kept.length).toBe(1);
  expect(phone.kept[0]).toMatchObject({ failed: "oneCode", boxes: [] });
});

test("a photo the phone's text reader fails on can be kept too", async () => {
  show("EXAMPLE", { "front.1.date.1": "digit" });
  phone.readerFails = true;
  await open();
  await button("Keep this photo").click();
  await expect.poll(() => phone.kept.length).toBe(1);
  expect(phone.kept[0]).toMatchObject({ failed: "reader", error: "Error: read", boxes: [] });
});

test("a fault in our own reading is kept as that, never as the phone's text reader's", async () => {
  show("EXAMPLE");
  // A picture whose bytes can't be read: the placing throws before the text reader is asked.
  const photo = phone.photo!;
  phone.photo = {
    ...photo,
    grey: {
      ...photo.grey,
      get data(): never {
        throw new TypeError("made up");
      },
    },
  };
  await open();
  await button("Keep this photo").click();
  await expect.poll(() => phone.kept.length).toBe(1);
  expect(phone.kept[0]).toMatchObject({ failed: "fault", error: "TypeError: made up", boxes: [] });
});

test("Take Photo again that gives no photo says so on the old photo's screen", async () => {
  show("EXAMPLE", {}, (codes) => codes.slice(0, 1));
  await open();
  await expect.element(page.getByRole("heading", { name: "No sheet found" })).toBeVisible();
  phone.noPhoto = "camera";
  await button("Take Photo again").click();
  await expect.element(page.getByText(/No photo this time/)).toBeVisible();
  await expect.element(page.getByRole("heading", { name: "No sheet found" })).toBeVisible();
});

test("a failed save and a tap on Throw away lose nothing", async () => {
  show("EXAMPLE", { "front.1.void": "tick" });
  phone.refuses = "backup";
  await open();
  await button("Filled").click();
  await exactly("Save").click();
  await expect.element(page.getByRole("alert")).toBeVisible();
  await button("Throw away").click();
  await button("Undo").click();
  phone.refuses = null;
  await exactly("Save").click();
  await expect.poll(() => phone.kept.length).toBe(1);
  expect(known("front.1.void")).toEqual({ value: "filled", how: "answered" });
});

test("an empty date is the same day as the row above, and missing in a side's first row", async () => {
  show("EXAMPLE", { "front.1.pain.7": "filled", "front.2.pain.7": "filled" });
  await open();
  const first = page.getByRole("region", { name: "Check-in 1", exact: true });
  await expect.element(first.getByText(/No date was read/)).toBeVisible();
  const second = page.getByRole("region", { name: "Check-in 2", exact: true });
  await expect.element(second.getByText(/same day as the row above/)).toBeVisible();
});
