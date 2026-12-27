import type { ScanHold, ScanMoment } from "./scanRow";

import { describe, expect, test } from "vitest";
import { pasteRow, scanRow } from "./scanRow";

// The scanner's one row of buttons (B-4373), for every mode of every scanner.

const JOT: ScanMoment = { another: true, running: true, seen: null };
const waysOf = (now: ScanMoment, was?: ScanHold) => scanRow(now, was).ways;
const START = ["cancel", "file", "photo"];
const KEPT = ["done", "file", "photo"];
const FINISH = ["cancel", "another", "done"];

describe("the set each moment shows", () => {
  test.each<[string, ScanMoment, ScanHold, readonly string[]]>([
    ["A: nothing known yet", JOT, null, START],
    ["A: the camera still starts", { ...JOT, running: false }, null, START],
    ["A: a label named, nothing read of it", { ...JOT, seen: "label" }, null, START],
    ["A: the camera stopped, a label's fields gone with it", { ...JOT, stopped: true }, "label", START],
    ["B: a label fills", { ...JOT, seen: "label", filled: true }, null, FINISH],
    ["B: a label fills with others kept", { ...JOT, seen: "label", filled: true, kept: true }, null, FINISH],
    ["B: a label read from a photo, no camera on", { another: true, filled: true }, null, FINISH],
    ["B: one scan only", { running: true, filled: true }, null, ["cancel", "done"]],
    ["B: being handed over", { another: true, working: true }, "label", FINISH],
    ["C: a list is seen", { ...JOT, seen: "page" }, null, START],
    ["C: a device is seen", { ...JOT, seen: "device" }, null, START],
    ["C: a list is seen after a label had filled", { ...JOT, seen: "page" }, "label", START],
    ["C: a list is seen with something kept", { ...JOT, seen: "page", kept: true }, null, KEPT],
    ["D: something kept, nothing in hand", { ...JOT, kept: true }, null, KEPT],
    ["D: a device's photo waits where one scan is all", { running: true, kept: true }, "photo", KEPT],
    ["E: a photo just kept", { ...JOT, kept: true }, "photo", FINISH],
    ["E: with no camera", { another: true, kept: true }, "photo", FINISH],
    [
      "E: taken with the phone's own camera, this one stopped",
      { ...JOT, stopped: true, kept: true },
      "photo",
      FINISH,
    ],
    ["E: its row taken away again", JOT, "photo", START],
    ["F: a photo being read", { ...JOT, running: false, working: true }, null, START],
    ["F: with something kept", { ...JOT, working: true, kept: true }, null, KEPT],
    ["a PDF first", { another: true, pdfFirst: true }, null, ["cancel", "photo", "pdf"]],
    ["a PDF first, kept", { another: true, pdfFirst: true, kept: true }, null, ["done", "photo", "pdf"]],
    ["a PDF first, just read", { another: true, pdfFirst: true, kept: true }, "photo", FINISH],
    ["the devices' camera", { another: true, photosOnly: true }, null, ["cancel", "photo"]],
    ["the devices' camera, kept", { another: true, photosOnly: true, kept: true }, null, ["done", "photo"]],
    ["the devices' camera, refused", { another: true, photosOnly: true, noPhoto: true }, null, ["cancel"]],
    ["no photo can be taken, files are read", { another: true, noPhoto: true }, null, ["cancel", "file"]],
  ])("%s", (_, now, was, ways) => expect(waysOf(now, was)).toEqual(ways));
});

/** The rows shown through these moments, each handed the hold before it. */
const through = (...moments: ScanMoment[]) => {
  let hold: ScanHold = null;
  return moments.map((now) => {
    const row = scanRow(now, hold);
    hold = row.hold;
    return row.ways.at(-1);
  });
};

describe("no flapping", () => {
  const label = { ...JOT, seen: "label" as const };
  test("a label's row stays when its fields empty for a moment, and ends when a list or a device is seen", () => {
    expect(through(label, { ...label, filled: true }, label, { ...label, filled: true })).toEqual([
      "photo",
      "done",
      "done",
      "done",
    ]);
    expect(through({ ...label, filled: true }, { ...JOT, seen: "page" }, JOT)).toEqual([
      "done",
      "photo",
      "photo",
    ]);
    expect(through({ ...label, filled: true }, { ...JOT, seen: "device" })).toEqual(["done", "photo"]);
  });

  test("a label's row goes with the camera: the app left, or the camera stopped", () => {
    expect(through({ ...label, filled: true }, { ...label, running: false }, label)).toEqual([
      "done",
      "photo",
      "photo",
    ]);
  });

  test("a photo's row stays though the page it was taken of is still in view", () => {
    const kept = { ...JOT, kept: true };
    expect(scanRow({ ...kept, seen: "page" }, "photo").ways).toEqual(FINISH);
    expect(scanRow({ ...kept, seen: "page" }, "photo").hold).toBe("photo");
  });
});

test.each([
  [{ typed: false, read: false, pdfOnly: true }, ["cancel", "pdf"]],
  [{ typed: false, read: false, pdfOnly: false }, ["cancel", "choose"]],
  [{ typed: true, read: false, pdfOnly: true }, ["cancel", "read"]],
  [{ typed: true, read: true, pdfOnly: true }, ["cancel", "read", "done"]],
  [{ typed: false, read: true, pdfOnly: false }, ["cancel", "done"]],
])("the paste sheet's row: %o", (now, ways) => expect(pasteRow(now)).toEqual(ways));
