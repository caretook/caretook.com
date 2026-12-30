import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import { DEFAULT_STEP, keepLightStep, LIGHT_STEPS, lightAtOpen, lightStep, stretchOf } from "./scanLight";

const kept = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (key: string) => kept.get(key) ?? null,
  setItem: (key: string, value: string) => kept.set(key, value),
  removeItem: (key: string) => kept.delete(key),
});
afterEach(() => kept.clear());

it("asks for the light by the stop that is set, and its ends are true", () => {
  expect(lightAtOpen()).toEqual({ below: 3.5 });
  const asked = LIGHT_STEPS.map((_, step) => (keepLightStep(step), lightAtOpen()));
  expect(asked[0]).toBe(false);
  expect(asked.at(-1)).toBe(true);
  expect(asked[1]).toEqual({ below: 0 });
  expect(LIGHT_STEPS.map((_, step) => stretchOf(step))).toEqual([
    "never",
    ...Array<string>(2).fill("dark"),
    ...Array<string>(5).fill("dim"),
    ...Array<string>(2).fill("most"),
    "always",
  ]);
});

it("goes by the default where what is kept is no stop, and keeps nothing for the default", () => {
  kept.set("caretook:scan-light-from", "2.7");
  expect(lightStep()).toBe(DEFAULT_STEP);
  keepLightStep(DEFAULT_STEP);
  expect(kept.size).toBe(0);
  // One that was moved is the person's, whatever the default becomes.
  keepLightStep(LIGHT_STEPS.indexOf(2.5));
  expect(lightAtOpen()).toEqual({ below: 2.5 });
});

it("has the phone's own limit as its default", () => {
  const swift = readFileSync(new URL("../../../ios/App/App/LightGauge.swift", import.meta.url), "utf8");
  expect(Number(/static let darkBelow: Float = ([\d.]+)/.exec(swift)?.[1])).toBe(LIGHT_STEPS[DEFAULT_STEP]);
});
