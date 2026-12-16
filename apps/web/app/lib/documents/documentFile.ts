import {
  FILE_KEY_BYTES as KEY_BYTES,
  MAX_FILE_BYTES,
  fromBase64Url,
  type DocumentMime,
} from "@caretook/data/domain";

// The envelope itself (`seal`, `open`, the key wrapping, base64url) is one copy in the data package.
export {
  FILE_AAD,
  PREVIEW_AAD,
  fromBase64Url,
  open,
  seal,
  toBase64Url,
  unwrapFileKey,
  wrapFileKey,
} from "@caretook/data/domain";

// A document's file on the device, before upload and after download: its type
// read from its first bytes, photos re-encoded (shrunk, location dropped) with
// a small preview, and the envelope that encrypts it. Each file gets its own
// random AES-256-GCM key; that key is stored wrapped by the group's key. Keys
// and decrypted bytes live only in memory here: never logged or stored.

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

/** The longest side of a stored photo, in pixels. */
export const PHOTO_MAX_SIDE = 2000;
/** The longest side of a preview, in pixels. */
export const PREVIEW_MAX_SIDE = 320;
const JPEG_QUALITY = 0.85;
/** What a JPEG's data address starts with; its base64 follows. */
export const JPEG_DATA_URL = "data:image/jpeg;base64,";

export type PreparedFile = {
  mime: DocumentMime;
  bytes: Uint8Array<ArrayBuffer>;
  /** A small JPEG of a photo; null for a PDF. */
  preview: Uint8Array<ArrayBuffer> | null;
};

/** Why a file can't be added: a type we don't take, a HEIC this browser can't read, or over the size limit. */
export type FileRefusal = "notAllowedType" | "heicUnsupported" | "tooLarge";

const fitWithin = (width: number, height: number, max: number) => {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
};

/** The image drawn as a JPEG, its longest side at most `max` (a white ground under any transparency). */
const toJpeg = (image: ImageBitmap, max: number) => {
  const { width, height } = fitWithin(image.width, image.height, max);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No 2D canvas");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, width, height);
  context.drawImage(image, 0, 0, width, height);
  // toDataURL encodes at once; toBlob waits for the tab's idle time, which a busy
  // or background tab may not have for a second or more. Every engine we ship on
  // (Chromium, Safari, the iOS and Android WebViews) has it, unlike OffscreenCanvas.
  const url = canvas.toDataURL("image/jpeg", JPEG_QUALITY);
  if (!url.startsWith(JPEG_DATA_URL)) throw new Error("Could not encode the image");
  // Plain base64 has no "-" or "_", so the base64url decoder reads it as is.
  return fromBase64Url(url.slice(JPEG_DATA_URL.length));
};

/**
 * The file ready to encrypt: a PDF as it is with no preview; a photo (HEIC
 * included) redrawn as a JPEG at most 2000 px, which drops its metadata, with
 * a preview at most 320 px. Else the refusal.
 */
export const prepareFile = async (file: Blob): Promise<PreparedFile | { refusal: FileRefusal }> => {
  const original = new Uint8Array(await file.arrayBuffer());
  const type = sniffType(original);
  if (!type) return { refusal: "notAllowedType" };
  let prepared: PreparedFile;
  if (type === "application/pdf") {
    prepared = { mime: type, bytes: original, preview: null };
  } else {
    let image: ImageBitmap;
    try {
      image = await createImageBitmap(new Blob([original], { type }));
    } catch {
      return { refusal: type === "image/heic" ? "heicUnsupported" : "notAllowedType" };
    }
    try {
      prepared = {
        mime: "image/jpeg",
        bytes: toJpeg(image, PHOTO_MAX_SIDE),
        preview: toJpeg(image, PREVIEW_MAX_SIDE),
      };
    } finally {
      image.close();
    }
  }
  return prepared.bytes.byteLength > MAX_FILE_BYTES ? { refusal: "tooLarge" } : prepared;
};

/** A new random file key (32 bytes, AES-256). */
export const newFileKey = () => crypto.getRandomValues(new Uint8Array(KEY_BYTES));
