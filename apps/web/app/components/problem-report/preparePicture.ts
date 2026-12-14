import { PROBLEM_PICTURE_MAX_BYTES, toBase64 } from "@caretook/data/domain";
import { type FileRefusal, JPEG_DATA_URL, prepareFile } from "~/lib/documents/documentFile";

// Loaded on the first pick, so opening the sheet brings no photo code.

/** A report's picture, redrawn: its base64 as it's sent, and a data address that shows it. */
export type Picture = { base64: string; url: string };

/**
 * The picked file redrawn as a JPEG by the app's photo step, which drops its
 * location and other metadata; or why it isn't taken (a PDF is no picture).
 */
export const preparePicture = async (file: File): Promise<Picture | { refusal: FileRefusal }> => {
  const prepared = await prepareFile(file);
  if ("refusal" in prepared) return prepared;
  if (prepared.mime !== "image/jpeg") return { refusal: "notAllowedType" };
  if (prepared.bytes.byteLength > PROBLEM_PICTURE_MAX_BYTES) return { refusal: "tooLarge" };
  const base64 = toBase64(prepared.bytes);
  return { base64, url: `${JPEG_DATA_URL}${base64}` };
};
