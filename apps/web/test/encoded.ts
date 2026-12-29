/**
 * A canvas as a picture's bytes, encoded at once by `toDataURL`: Chromium starts a `toBlob` encode in the page's
 * idle time, and a tab given none (one of two headless tabs at once, as in CI) waits a second for each.
 */
export const encoded = (
  canvas: HTMLCanvasElement,
  type: "image/png" | "image/jpeg" | "image/webp" = "image/png",
): Blob => {
  const url = canvas.toDataURL(type);
  if (!url.startsWith(`data:${type};base64,`)) throw new Error(`Could not encode a ${type}`);
  return new Blob([Uint8Array.from(atob(url.slice(url.indexOf(",") + 1)), (c) => c.charCodeAt(0))], { type });
};
