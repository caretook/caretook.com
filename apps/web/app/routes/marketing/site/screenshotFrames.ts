/**
 * The frames a picture is taken in, by their viewport (CSS pixels): a phone
 * (portrait), a desktop screen (landscape), or a pair (near-square: what you
 * start with above what Caretook makes of it). No imports, so the picture
 * generator (plain Node) reads it too.
 */
export const SCREENSHOT_FRAMES = {
  phone: { width: 420, height: 840 },
  desktop: { width: 1280, height: 800 },
  pair: { width: 420, height: 440 },
} as const;

export type ScreenshotFrame = keyof typeof SCREENSHOT_FRAMES;
