import type { DocumentMime } from "./documentRules";

// A file's type read from its first bytes, on the device and on the server. Client-safe.

/** What a file's first bytes say it is: a stored type, HEIC (converted), or nothing allowed. */
export type SniffedType = DocumentMime | "image/heic";

const ascii = (bytes: Uint8Array, from: number, length: number) =>
  String.fromCharCode(...bytes.subarray(from, from + length));

const startsWith = (bytes: Uint8Array, sig: readonly number[]) =>
  bytes.length >= sig.length && sig.every((b, i) => bytes[i] === b);

const HEIC_BRANDS = new Set(["heic", "heix", "mif1", "msf1"]);

/** The file's type by its first bytes, or null when it isn't one we take. */
export const sniffType = (bytes: Uint8Array): SniffedType | null => {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47])) return "image/png";
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP")
    return "image/webp";
  if (ascii(bytes, 0, 4) === "%PDF") return "application/pdf";
  if (bytes.length >= 12 && ascii(bytes, 4, 4) === "ftyp" && HEIC_BRANDS.has(ascii(bytes, 8, 4)))
    return "image/heic";
  return null;
};
