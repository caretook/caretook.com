import type { Grey } from "./sheetReader";

/** A grey picture as an image file, for the screen. */
export async function pagePicture({ width, height, data }: Grey): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("no canvas");
  const image = context.createImageData(width, height);
  for (let i = 0; i < data.length; i++) image.data.fill(data[i]!, 4 * i, 4 * i + 3);
  for (let i = 3; i < image.data.length; i += 4) image.data[i] = 255;
  context.putImageData(image, 0, 0);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.9));
  // The canvas gives its memory up at once.
  canvas.width = canvas.height = 0;
  if (!blob) throw new Error("no picture");
  return blob;
}
