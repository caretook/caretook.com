import { SCREENSHOT_MANIFEST } from "./screenshotManifest";

/**
 * The app pictures the marketing site shows: real phone screens from the seed
 * data, in light and dark, at 420 and 840 px wide, on the public image host.
 * Their URLs are in the generated `screenshotManifest.ts`
 * (`scripts/browser-checks/marketing-screenshots.mjs` takes them, then
 * `scripts/project/screenshots-upload.mjs` uploads them and rewrites it).
 *
 * Pure: content modules and tests import it.
 */

/** Every screen is a 420×840 phone viewport (CSS pixels). */
export const SCREENSHOT_SIZE = { width: 420, height: 840 } as const;

export const SCREENSHOTS = {
  "timeline-rows": "The timeline",
  "timeline-cards": "The timeline as cards",
  vitals: "Every latest vital",
  "live-now": "Someone writing a note",
  "live-note": "A note written together",
  members: "A care group's members",
  medications: "Today's medication schedule",
  todos: "The todo list",
  planner: "The planner",
  calendars: "Calendar and reminder settings",
  providers: "The provider directory",
  "care-periods": "Where care has happened",
  profile: "The care recipient's profile",
  booklet: "The printable care booklet",
  search: "Search results across the group",
  "quick-entry": "Jot with a line typed",
  "easy-mode": "The timeline in Easy mode",
  assistants: "Settings for AI assistants",
  offline: "The timeline while offline",
} as const satisfies Record<string, string>;

export type ScreenshotName = keyof typeof SCREENSHOTS;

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
