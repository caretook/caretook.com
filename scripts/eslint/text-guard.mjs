// @ts-check
// The text guard's lists (`textGuard`, plugin.mjs): eslint-plugin-i18next's rule on the files whose
// words are in the catalogs. It says nothing inside an ALL_CAPS variable, so don't name a component so.

/** The files that are translated: their words come from the catalogs. An area adds its own once it's translated. */
export const TRANSLATED_FILES = [
  "apps/web/app/components/ui/**/*.{ts,tsx}",
  "apps/web/app/components/i18n/**/*.{ts,tsx}",
  "apps/web/app/routes/sign-in.tsx",
  "apps/web/app/routes/sign-out.tsx",
  "apps/web/app/routes/account/AuthCard.tsx",
  "apps/web/app/routes/account/TwoFactorStep.tsx",
];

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
