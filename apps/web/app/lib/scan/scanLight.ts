import { errorKind } from "./errorKind";

/**
 * The phone's light comes on by itself as the scanner opens only where it is dark, which the phone weighs (the user,
 * 2026-12-29, of four rules: "Only when dark"), until the person turns it on or off: then their choice is kept on
 * this device, the next openings too, however dark it is (2026-12-27: "keep the user setting if the user changes
 * it"). The camera for devices alone (`DisplayCamera`) asks for none.
 */
export const LIGHT_AT_OPEN = "ifDark";

/** How long the hint beside the light's button stays, unless the button is used first. */
export const LIGHT_HINT_MS = 6000;

const KEY = "caretook:scan-light";
/** A choice the storage refused: it holds for the page's life, over an older one still stored. */
let memory: boolean | null = null;

/** The person's own choice on this device, or null while they have made none. */
export function lightChoice(): boolean | null {
  if (memory !== null) return memory;
  try {
    const kept = localStorage.getItem(KEY);
    if (kept === "on" || kept === "off") return kept === "on";
  } catch (error) {
    console.warn("The light's choice couldn't be read", errorKind(error));
  }
  return null;
}

/** Keep the person's choice. */
export function chooseLight(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
    memory = null;
  } catch (error) {
    console.warn("The light's choice wasn't kept", errorKind(error));
    memory = on;
  }
}
