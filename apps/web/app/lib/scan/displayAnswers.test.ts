import type { DisplayKind } from "@caretook/data/domain";
import type { QueuedDisplay } from "./displayQueue";

import { nameDisplay } from "@caretook/data/domain";
import { describe, expect, test } from "vitest";
import { displayAnswers, showsNoHeartRate } from "./displayAnswers";

// What the check offers to tap for a number it asks about, off made-up answers of the phone's model.

const read = (kind: DisplayKind, ...answers: (string | null)[]): QueuedDisplay => ({
  id: 1,
  picture: new Blob([]),
  takenAt: 0,
  state: "read",
  kind,
  named: nameDisplay(kind, answers),
  answers,
});

describe("the values offered for a device's number", () => {
  test("two answers that differ give both, and a failed one nothing", () => {
    const one = read("cuff", "121\n79\n64", "121\n79\n84", null);
    expect(displayAnswers(one, "heartRate", { kind: "cuff" })).toEqual(["64", "84"]);
  });

  test("a value read with a mark comes first, once, and what was typed since after it", () => {
    const one = read("thermometer", "973", "973");
    expect(displayAnswers(one, "temperature", { kind: "thermometer", temperature: "97.3" })).toEqual([
      "97.3",
    ]);
    expect(displayAnswers(one, "temperature", { kind: "thermometer", temperature: "98.1" })).toEqual([
      "97.3",
      "98.1",
    ]);
  });

  test("none the row refuses: a top not over the bottom that stands", () => {
    const one = read("cuff", "128\n82", "78\n62");
    expect(displayAnswers(one, "systolic", { kind: "cuff", diastolic: "82" })).toEqual(["128"]);
  });

  test("a photo with no number read offers none", () => {
    const missed: QueuedDisplay = {
      id: 1,
      picture: new Blob([]),
      takenAt: 0,
      state: "missed",
      why: "failed",
      kind: "scale",
    };
    expect(displayAnswers(missed, "weight", { kind: "scale" })).toEqual([]);
  });

  test("a device read with no heart rate shows none; one read in doubt, or a photo nothing was read of, asks", () => {
    expect(showsNoHeartRate(read("cuff", "128\n82", "128\n82"))).toBe(true);
    expect(showsNoHeartRate(read("cuff", "128\n82\n70", "128\n82"))).toBe(false);
    expect(showsNoHeartRate(read("cuff", ""))).toBe(false);
  });
});
