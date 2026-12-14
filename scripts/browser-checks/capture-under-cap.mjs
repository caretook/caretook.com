// The marketing screenshot generator's retakes (marketing-screenshots.mjs): a picture
// over the size cap is taken again a WebP quality step lower, down to a floor.

/**
 * Takes a picture until one fits `maxBytes`, the quality reaches `floor` or a capture
 * times out.
 * @param {(quality: number) => Promise<Buffer | null>} capture null when it timed out
 * @param {{ maxBytes: number, quality: number, step: number, floor: number,
 *   onRetake?: (bytes: Buffer, quality: number) => void }} options onRetake hears of
 *   each picture over the cap and the quality it is taken again at
 * @returns {Promise<{ bytes: Buffer | null, quality: number, timedOutAt: number | null }>}
 *   the last picture taken (null when the first capture timed out), the quality it was
 *   taken at, and the quality of the capture that timed out (null when none did)
 */
export async function captureUnderCap(capture, { maxBytes, quality, step, floor, onRetake }) {
  let bytes = null;
  let takenAt = quality;
  let next = quality;
  for (;;) {
    const taken = await capture(next);
    if (!taken) return { bytes, quality: takenAt, timedOutAt: next };
    bytes = taken;
    takenAt = next;
    if (bytes.byteLength <= maxBytes || next <= floor) return { bytes, quality: takenAt, timedOutAt: null };
    next = Math.max(floor, next - step);
    onRetake?.(bytes, next);
  }
}
