import { errorKind } from "./errorKind";

/**
 * The phone's light comes on by itself as a scan begins only where it is dark, which the phone weighs (the user,
 * 2026-12-29, of four rules: "Only when dark"). A tap on its button holds until the scanner closes, and is never
 * saved (the same day: "don't save the user setting"). The camera for devices alone (`DisplayCamera`) asks for none.
 */
export const LIGHT_AT_OPEN = "ifDark";

/** A choice kept by an app from before that word: gone from the device as the scanner opens. */
export function dropKeptLight(): void {
  try {
    localStorage.removeItem("caretook:scan-light");
  } catch (error) {
    console.warn("The light's old choice wasn't removed", errorKind(error));
  }
}
