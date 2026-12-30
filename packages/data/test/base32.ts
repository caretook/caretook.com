/** RFC 4648 base32 (the otpauth URI's secret) back to the secret Better Auth generated. */
export const fromBase32 = (encoded: string) => {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const char of encoded.replace(/=+$/, "").toUpperCase()) {
    bits += alphabet.indexOf(char).toString(2).padStart(5, "0");
  }
  const bytes = bits.match(/.{8}/g)?.map((byte) => parseInt(byte, 2)) ?? [];
  return new TextDecoder().decode(new Uint8Array(bytes));
};
