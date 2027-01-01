import type { ScannedMedication } from "@caretook/data/domain";

import { afterEach, expect, it, vi } from "vitest";
import { dropScan, handScan, heldScan } from "./scanHandover";

const label = (name: string) => ({ name }) as ScannedMedication;

afterEach(() => {
  dropScan();
  vi.unstubAllGlobals();
});

it("holds one reading, the last handed", () => {
  handScan(label("Lisinopril"));
  handScan(label("Metformin"));
  expect(heldScan()?.name).toBe("Metformin");
  dropScan();
  expect(heldScan()).toBeNull();
});

it("drops it when the app is left", () => {
  const listeners: (() => void)[] = [];
  const page = {
    visibilityState: "visible",
    addEventListener: (_: string, fn: () => void) => listeners.push(fn),
  };
  vi.stubGlobal("document", page);
  handScan(label("Lisinopril"));
  page.visibilityState = "hidden";
  for (const tell of listeners) tell();
  expect(heldScan()).toBeNull();
});
