import { DEFAULT_LANGUAGE, type Language } from "@caretook/data/language";

import { SCREENSHOT_FRAMES, type ScreenshotFrame } from "./screenshotFrames";
import { SCREENSHOT_MANIFEST, type ScreenshotUrls } from "./screenshotManifest";

/**
 * The app pictures the marketing site shows: real phone (or desktop) screens
 * from the seed data, in light and dark, at 420 and 840 px wide, on the public
 * image host. Their URLs are in the generated `screenshotManifest.ts`
 * (`scripts/browser-checks/marketing-screenshots.mjs` takes them, then
 * `scripts/project/screenshots-upload.mjs` uploads them and rewrites it).
 *
 * Pure: content modules and tests import it.
 */

export { SCREENSHOT_FRAMES, type ScreenshotFrame } from "./screenshotFrames";

/**
 * A picture's entry: what it shows, and its frame when not a phone. A
 * `standIn` shows a screen the app doesn't have yet: the generator stamps it,
 * the uploader refuses it, and a page using it fails screenshots.test.ts.
 */
export type ScreenshotEntry = { label: string; frame?: ScreenshotFrame; standIn?: true };

/**
 * Every picture, by name: what it shows, its frame (a phone unless it names
 * another) and whether it's a stand-in. One entry a line: the uploader reads
 * them as text.
 */
export const SCREENSHOTS = {
  "timeline-rows": { label: "The timeline" },
  "timeline-cards": { label: "The timeline as cards" },
  vitals: { label: "Every latest vital, over the timeline's vitals" },
  symptoms: { label: "The timeline's symptoms" },
  "live-now": { label: "Someone writing a note" },
  "live-note": { label: "A note written together" },
  "note-full": { label: "A note written together, full screen" },
  members: { label: "The timeline as an easy viewer sees it" },
  medications: { label: "Today's medication schedule" },
  "med-schedules": { label: "Med times of each kind" },
  "med-details": { label: "One medication's page" },
  "med-changes": { label: "The timeline's medication changes" },
  todos: { label: "The todo list" },
  planner: { label: "The planner" },
  calendars: { label: "Calendar and reminder settings" },
  providers: { label: "The contacts list" },
  "care-periods": { label: "Where care has happened" },
  profile: { label: "The care recipient's profile" },
  booklet: { label: "The printable care booklet's pages", frame: "desktop" },
  search: { label: "Search results across the group" },
  "quick-entry": { label: "Jot with a line typed and papers to check" },
  "easy-mode": { label: "The timeline in Easy mode" },
  assistants: { label: "A chat with Claude using Caretook" },
  offline: { label: "The timeline while offline" },
  "easy-jot": { label: "A spoken line, and its entries on the timeline", frame: "pair" },
  "easy-reading": { label: "A cuff's screen, and its numbers filled in", frame: "pair" },
  "easy-bottle": { label: "A bottle's label, and its details to check", frame: "pair" },
  "easy-list": { label: "A printed list, and its medicines in the group's", frame: "pair" },
  "easy-paper": { label: "A paper from a visit, and its entry with the summary", frame: "pair" },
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
};

/** A picture's sources: a `srcset` per theme, and the light 420 URL as the plain `src`. */
export type ScreenshotSources = { light: string; dark: string; src: string };

/**
 * A picture's sources in a language, from the manifest: that language's set
 * when it has one, else English's; throws for a picture with no English set
 * (not uploaded yet). The manifest argument is for tests.
 */
export function screenshotSources(
  name: ScreenshotName,
  language: Language = DEFAULT_LANGUAGE,
  manifest: Partial<Record<ScreenshotName, ScreenshotUrls>> = SCREENSHOT_MANIFEST,
): ScreenshotSources {
  const entry = manifest[name];
  const urls = entry?.[language] ?? entry?.en;
  if (!urls) throw new Error(`No uploaded picture for "${name}": run the generator, then the uploader.`);
  const srcset = (theme: "light" | "dark") => `${urls[theme][420]} 420w, ${urls[theme][840]} 840w`;
  return { light: srcset("light"), dark: srcset("dark"), src: urls.light[420] };
}

/** Every picture URL the site can reference. */
export function screenshotFiles(): string[] {
  return Object.values(SCREENSHOT_MANIFEST).flatMap((entry) =>
    Object.values(entry).flatMap((urls) =>
      (["light", "dark"] as const).flatMap((theme) => [urls[theme][420], urls[theme][840]]),
    ),
  );
}
