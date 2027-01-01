// Random codes people read off paper or a screen: the characters, and an even draw from them.

/** Letters and digits that can't be mistaken for each other (no 0/O, 1/I/L). */
export const PLAIN_CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

/** Bytes from here up are drawn again: below it, every character has the same number of bytes. */
const EVEN_BYTES = 256 - (256 % PLAIN_CODE_ALPHABET.length);

/** Draws allowed for one code. One byte in 32 is drawn again, so working random bytes never need this many. */
const MAX_DRAWS = 20;

/**
 * `length` characters, each equally likely, from `random` (crypto bytes).
 * Throws when `random` gives too few usable bytes.
 */
export const plainCode = (random: (size: number) => Uint8Array, length: number): string => {
  let code = "";
  for (let draw = 0; code.length < length; draw++) {
    if (draw === MAX_DRAWS) throw new Error("The random source gave too few usable bytes for a code");
    for (const byte of random(length - code.length))
      if (byte < EVEN_BYTES) code += PLAIN_CODE_ALPHABET.charAt(byte % PLAIN_CODE_ALPHABET.length);
  }
  return code;
};
