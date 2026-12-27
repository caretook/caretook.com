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

/** A rectangle, or a size, in one unit: a window's points or a photo's pixels. */
export type Box = { x: number; y: number; width: number; height: number };
type Size = { width: number; height: number };

/** How much room the cut leaves round the outline, in parts of the outline's own sides. */
export const OUTLINE_ROOM = 0.12;

/**
 * Where an outline drawn over the live camera lies in the camera's photo, in the photo's pixels, with a little
 * room round it. The live view shows the camera's picture filling its window from the middle, so the photo
 * holds more than was seen at the two sides that overflow. `outline` is in the window's points from its top
 * left. Never past the photo's edges.
 */
export function outlineInPhoto(photo: Size, view: Size, outline: Box, room = OUTLINE_ROOM): Box {
  const scale = Math.max(view.width / photo.width, view.height / photo.height);
  const left = (photo.width * scale - view.width) / 2;
  const top = (photo.height * scale - view.height) / 2;
  const [padX, padY] = [outline.width * room, outline.height * room];
  const x0 = Math.max(0, Math.floor((outline.x - padX + left) / scale));
  const y0 = Math.max(0, Math.floor((outline.y - padY + top) / scale));
  const x1 = Math.min(photo.width, Math.ceil((outline.x + outline.width + padX + left) / scale));
  const y1 = Math.min(photo.height, Math.ceil((outline.y + outline.height + padY + top) / scale));
  return { x: x0, y: y0, width: Math.max(1, x1 - x0), height: Math.max(1, y1 - y0) };
}

/** What `draw` puts on a canvas of this size, as a JPEG. Throws when it can't be encoded. */
export function drawn({ width, height }: Size, draw: (context: CanvasRenderingContext2D) => void): Blob {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("no canvas");
  draw(context);
  const url = canvas.toDataURL("image/jpeg", JPEG_QUALITY);
  // The canvas gave the picture up at once: it is held nowhere but in the answer.
  canvas.width = canvas.height = 0;
  if (!url.startsWith(JPEG_DATA_URL)) throw new Error("not encoded");
  const bytes = Uint8Array.from(atob(url.slice(JPEG_DATA_URL.length)), (char) => char.charCodeAt(0));
  return new Blob([bytes], { type: "image/jpeg" });
}

/**
 * The part of the camera's photo that the outline held, upright, as a JPEG: the device large in it and little
 * else. `view` is the live view's window and `outline` its place in it; `room` is how much is left round it.
 * Throws when the photo can't be decoded.
 */
export async function cutToOutline(
  photo: Blob,
  view: Size,
  outline: Box,
  room = OUTLINE_ROOM,
): Promise<Blob> {
  const image = await createImageBitmap(photo, { imageOrientation: "from-image" });
  try {
    const cut = outlineInPhoto(image, view, outline, room);
    return drawn(cut, (context) =>
      context.drawImage(image, cut.x, cut.y, cut.width, cut.height, 0, 0, cut.width, cut.height),
    );
  } finally {
    image.close();
  }
}
