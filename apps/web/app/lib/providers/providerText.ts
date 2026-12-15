import type { ProviderStatus, ProviderType } from "@caretook/data/schema";

import { ENGLISH, labelWords, providerShell, type Words } from "@caretook/data/i18n";
import { providerType } from "@caretook/data/labels/providers";

// The app's shared helpers hold this module, so its words are `providerShell` only.

/** What a provider is, for a choice's second line: "Cardiology · Westside Family Medicine", "Pharmacy · Past". */
export const providerDescription = (
  p: { type: ProviderType; specialty: string | null; status: ProviderStatus },
  practiceName: string | null | undefined,
  words: Words = ENGLISH,
) => {
  const what = p.specialty || labelWords({ providerType }, p.type, words);
  return [what, practiceName, p.status === "past" ? words.of(providerShell)("past") : null]
    .filter(Boolean)
    .join(" · ");
};
