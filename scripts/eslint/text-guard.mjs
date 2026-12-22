// @ts-check
// The text guard's lists (`textGuard`, plugin.mjs): eslint-plugin-i18next's rule on every file whose words
// people read, so their words come from the catalogs. It says nothing inside an ALL_CAPS variable, so don't
// name a component so. Seeds are outside these globs (packages/data); tests and test worlds are skipped too.

/** The guarded files: the whole web app, the UI kit and the emails' templates. A new folder is under the guard at once. */
export const TRANSLATED_FILES = [
  "apps/web/app/**/*.{ts,tsx}",
  "packages/ui/src/**/*.{ts,tsx}",
  "packages/notifications/src/templates/**/*.tsx",
];

/** What stays English, each with its reason; nothing else is switched off. */
export const UNTRANSLATED = [
  { path: "apps/web/app/routes/admin/**", reason: "the staff area" },
  { path: "apps/web/app/lib/admin/**", reason: "the staff area" },
  { path: "apps/web/app/routes/dev/**", reason: "dev routes" },
  { path: "packages/notifications/src/templates/contactMessage.tsx", reason: "mail to the team (staff)" },
  { path: "packages/ui/src/gallery/**", reason: "the kit's dev gallery" },
  { path: "packages/ui/src/kitWords.ts", reason: "the kit's English defaults, which an app replaces" },
];

/** Tests and the component tests' worlds. */
export const TEST_FILES = ["**/*.test.{ts,tsx}", "**/*World.tsx"];

/** The attributes that hold words people read or hear. */
export const WORD_ATTRIBUTES = [
  "aria-label",
  "aria-description",
  "placeholder",
  "title",
  "alt",
  "label",
  "busyLabel",
  "description",
];
