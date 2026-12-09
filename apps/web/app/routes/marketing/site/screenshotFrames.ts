/**
 * The frames a picture is taken in, by their viewport (CSS pixels): a phone
 * (portrait) or a desktop screen (landscape). No imports, so the picture
 * generator (plain Node) reads it too.
 */
export const SCREENSHOT_FRAMES = {
  phone: { width: 420, height: 840 },
  desktop: { width: 1280, height: 800 },
} as const;

export type ScreenshotFrame = keyof typeof SCREENSHOT_FRAMES;
