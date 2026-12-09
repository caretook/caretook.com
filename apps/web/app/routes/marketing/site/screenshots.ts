import { SCREENSHOT_MANIFEST } from "./screenshotManifest";

/**
 * The app pictures the marketing site shows: real phone (or desktop) screens
 * from the seed data, in light and dark, at 420 and 840 px wide, on the public
 * image host. Their URLs are in the generated `screenshotManifest.ts`
 * (`scripts/browser-checks/marketing-screenshots.mjs` takes them, then
 * `scripts/project/screenshots-upload.mjs` uploads them and rewrites it).
 *
 * Pure: content modules and tests import it.
 */

/**
 * The frames a picture is taken in, by their viewport (CSS pixels): a phone
 * (portrait) or a desktop screen (landscape).
 */
export const SCREENSHOT_FRAMES = {
  phone: { width: 420, height: 840 },
  desktop: { width: 1280, height: 800 },
} as const;

export type ScreenshotFrame = keyof typeof SCREENSHOT_FRAMES;

/** A picture's entry: what it shows, and its frame when not a phone. */
export type ScreenshotEntry = { label: string; frame?: ScreenshotFrame };

/**
 * Every picture, by name: what it shows, and its frame (a phone unless it
 * says `desktop`). One entry a line: the uploader reads the names as text.
 */
export const SCREENSHOTS = {
  "timeline-rows": { label: "The timeline" },
  "timeline-cards": { label: "The timeline as cards" },
  vitals: { label: "Every latest vital" },
  "live-now": { label: "Someone writing a note" },
  "live-note": { label: "A note written together" },
  members: { label: "A care group's members" },
  medications: { label: "Today's medication schedule" },
  todos: { label: "The todo list" },
  planner: { label: "The planner" },
  calendars: { label: "Calendar and reminder settings" },
  providers: { label: "The provider directory" },
  "care-periods": { label: "Where care has happened" },
  profile: { label: "The care recipient's profile" },
  booklet: { label: "The printable care booklet" },
  search: { label: "Search results across the group" },
  "quick-entry": { label: "Jot with a line typed" },
  "easy-mode": { label: "The timeline in Easy mode" },
  assistants: { label: "Settings for AI assistants" },
  offline: { label: "The timeline while offline" },
} as const satisfies Record<string, ScreenshotEntry>;

export type ScreenshotName = keyof typeof SCREENSHOTS;

/** A picture's frame: a phone unless its entry names another. */
export function screenshotFrame(name: ScreenshotName): ScreenshotFrame {
  const shot: ScreenshotEntry = SCREENSHOTS[name];
  return shot.frame ?? "phone";
}

/** A picture's viewport (its frame's): the shape its files keep at 420 and 840 wide. */
export function screenshotSize(name: ScreenshotName): { width: number; height: number } {
  return SCREENSHOT_FRAMES[screenshotFrame(name)];
}

/** A screenshot as content modules name it: which screen, and what it shows. */
export type ScreenshotRef = {
  name: ScreenshotName;
  /** What the picture shows, for screen readers (not "screenshot of…"). */
  alt: string;
  /** A short visible caption. */
  caption?: string;
};

/** A picture's sources: a `srcset` per theme, and the light 420 URL as the plain `src`. */
export type ScreenshotSources = { light: string; dark: string; src: string };

/** A picture's sources, from the manifest; throws for a picture not uploaded yet. */
export function screenshotSources(name: ScreenshotName): ScreenshotSources {
  const urls = SCREENSHOT_MANIFEST[name];
  if (!urls) throw new Error(`No uploaded picture for "${name}": run the generator, then the uploader.`);
  const srcset = (theme: "light" | "dark") => `${urls[theme][420]} 420w, ${urls[theme][840]} 840w`;
  return { light: srcset("light"), dark: srcset("dark"), src: urls.light[420] };
}

/** Every picture URL the site can reference. */
export function screenshotFiles(): string[] {
  return Object.values(SCREENSHOT_MANIFEST).flatMap((urls) =>
    (["light", "dark"] as const).flatMap((theme) => [urls[theme][420], urls[theme][840]]),
  );
}
