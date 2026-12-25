import { JPEG_DATA_URL } from "~/lib/documents/documentFile";

// A photo made ready for the phone's own model (lib/native/displayPhoto.ts): the plugin draws a picture's pixels
// as they lie, so a phone's sideways photo is turned upright here first. The model gets it at full size, not cut.

/** The longest side the model is given, in pixels: a phone camera's own. */
export const DISPLAY_MAX_SIDE = 4032;
const JPEG_QUALITY = 0.9;

/**
 * The picture upright (its own orientation applied), its longer side at most `DISPLAY_MAX_SIDE`, as a JPEG in
 * base64. Throws when it can't be decoded or drawn.
 */
export async function uprightJpeg(picture: Blob): Promise<string> {
  const image = await createImageBitmap(picture, { imageOrientation: "from-image" });
  try {
    const scale = Math.min(1, DISPLAY_MAX_SIDE / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("no canvas");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    // toDataURL encodes at once; toBlob waits for the tab's idle time (lib/documents/documentFile.ts).
    const url = canvas.toDataURL("image/jpeg", JPEG_QUALITY);
    // The canvas gave the picture up at once: it is held nowhere but in the answer.
    canvas.width = canvas.height = 0;
    if (!url.startsWith(JPEG_DATA_URL)) throw new Error("not encoded");
    return url.slice(JPEG_DATA_URL.length);
  } finally {
    image.close();
  }
}
