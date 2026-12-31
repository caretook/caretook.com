import {
  FILE_KEY_BYTES as KEY_BYTES,
  MAX_FILE_BYTES,
  fromBase64Url,
  sniffType,
  type DocumentMime,
} from "@caretook/data/domain";
import { phoneJpeg } from "../native/photoFile";

// The envelope itself (`seal`, `open`, the key wrapping, base64url) is one copy in the data package.
export {
  FILE_AAD,
  PREVIEW_AAD,
  fromBase64Url,
  open,
  seal,
  sniffType,
  toBase64Url,
  unwrapFileKey,
  wrapFileKey,
} from "@caretook/data/domain";

// A document's file on the device, before upload and after download: its type
// read from its first bytes, photos re-encoded (shrunk, location dropped) with
// a small preview, and the envelope that encrypts it. Each file gets its own
// random AES-256-GCM key; that key is stored wrapped by the group's key. Keys
// and decrypted bytes live only in memory here: never logged or stored.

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

/** Why a file can't be added: a type we don't take, a HEIC neither the page nor the phone can read, or over the size limit. */
export type FileRefusal = "notAllowedType" | "heicUnsupported" | "tooLarge";

/** Whether a file's first bytes are a PDF's, whatever it calls itself. One that can't be read is none. */
export const isPdf = async (file: Blob) => {
  try {
    return sniffType(new Uint8Array(await file.slice(0, 16).arrayBuffer())) === "application/pdf";
  } catch (error) {
    console.error("Couldn't read a file's first bytes", error);
    return false;
  }
};

/** A picture's size with its longest side at most `max`: what a photo is redrawn at, and so what is read. */
export const fitWithin = (width: number, height: number, max: number) => {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
};

/**
 * The image, or the band of it from `top` down `tall` of its own pixels, drawn `width` by `height` as a JPEG's
 * base64 (a white ground under any transparency).
 */
export const jpegBase64 = (
  image: ImageBitmap,
  { width, height }: { width: number; height: number },
  {
    top = 0,
    tall = image.height,
    quality = JPEG_QUALITY,
  }: { top?: number; tall?: number; quality?: number } = {},
) => {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No 2D canvas");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, width, height);
  context.drawImage(image, 0, top, image.width, tall, 0, 0, width, height);
  // toDataURL encodes at once; toBlob waits for the tab's idle time, which a busy
  // or background tab may not have for a second or more. Every engine we ship on
  // (Chromium, Safari, the iOS and Android WebViews) has it, unlike OffscreenCanvas.
  const url = canvas.toDataURL("image/jpeg", quality);
  if (!url.startsWith(JPEG_DATA_URL)) throw new Error("Could not encode the image");
  return url.slice(JPEG_DATA_URL.length);
};

/** The image drawn as a JPEG, its longest side at most `max`. */
const toJpeg = (image: ImageBitmap, max: number) =>
  // Plain base64 has no "-" or "_", so the base64url decoder reads it as is.
  fromBase64Url(jpegBase64(image, fitWithin(image.width, image.height, max)));

/** The photo decoded: a HEIC the page can't read (Android's web view reads none) by the phone. Null: neither can. */
const decoded = async (photo: Uint8Array<ArrayBuffer>, type: string) => {
  try {
    return await createImageBitmap(new Blob([photo], { type }));
  } catch {
    const jpeg = type === "image/heic" ? await phoneJpeg(photo, PHOTO_MAX_SIDE) : null;
    if (!jpeg) return null;
    return createImageBitmap(new Blob([jpeg], { type: "image/jpeg" })).catch((error: unknown) => {
      console.error("The phone's JPEG of a photo couldn't be read", error);
      return null;
    });
  }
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
    const image = await decoded(original, type);
    if (!image) return { refusal: type === "image/heic" ? "heicUnsupported" : "notAllowedType" };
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
