import { plainCode } from "../core/plainCode";

/** How long a printed sheet's code is. */
export const SHEET_CODE_LENGTH = 8;

/**
 * A new code for a printed sheet ("7KQ4M2XP"), from `random` (crypto bytes). It says nothing of whose sheet it
 * is, and is made on the device, so printing needs no connection: only its own group refuses a second one.
 */
export const newSheetCode = (random: (size: number) => Uint8Array): string =>
  plainCode(random, SHEET_CODE_LENGTH);
