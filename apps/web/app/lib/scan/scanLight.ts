import type { CaptureLight } from "~/lib/native/textCapture";

import { errorKind } from "./errorKind";

// The phone's light comes on by itself as a scan begins where it is dark, which the phone weighs. How dark is the
// person's to set (Settings, Display; the user, 2026-12-30), kept on this phone. A tap on the scanner's own button
// holds until the scanner closes, and is never saved (the user, 2026-12-29: "don't save the user setting"). The
// camera for devices alone (`DisplayCamera`) asks for none.

const KEY = "caretook:scan-light-from";

/**
 * The slider's stops: never, the brightness below which it comes on (`LightGauge.swift`: 1 more is twice the light),
 * always. Closest together in the dim, where the right one lies (B-4681).
 */
export const LIGHT_STEPS = ["never", 0, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5, "always"] as const;
/** The one place the default stands: the user's word from trying the slider, 2026-12-30. */
export const DEFAULT_STEP = LIGHT_STEPS.indexOf(3.5);

/** What a stop is called: several stand in one stretch. */
export function stretchOf(step: number): "never" | "dark" | "dim" | "most" | "always" {
  const at = LIGHT_STEPS[step] ?? LIGHT_STEPS[DEFAULT_STEP]!;
  if (typeof at === "string") return at;
  return at < 1.5 ? "dark" : at < 4 ? "dim" : "most";
}

/** The stop that is set; the default where none is, or storage can't say. */
export function lightStep(): number {
  try {
    const kept = localStorage.getItem(KEY);
    const step = LIGHT_STEPS.findIndex((one) => String(one) === kept);
    return step < 0 ? DEFAULT_STEP : step;
  } catch (error) {
    console.warn("The light's setting wasn't read", errorKind(error));
    return DEFAULT_STEP;
  }
}

export function keepLightStep(step: number): void {
  try {
    if (step === DEFAULT_STEP) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, String(LIGHT_STEPS[step]));
  } catch (error) {
    console.warn("The light's setting wasn't kept", errorKind(error));
  }
}

/** What a scan asks of the light when nobody tapped it. */
export function lightAtOpen(): CaptureLight {
  const at = LIGHT_STEPS[lightStep()]!;
  return typeof at === "number" ? { below: at } : at === "always";
}

/** A choice kept by an app from before that word: gone from the device as the scanner opens. */
export function dropKeptLight(): void {
  try {
    localStorage.removeItem("caretook:scan-light");
  } catch (error) {
    console.warn("The light's old choice wasn't removed", errorKind(error));
  }
}
