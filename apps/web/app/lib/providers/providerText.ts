import type { ProviderStatus, ProviderType } from "@caretook/data/schema";

import { ENGLISH, labelWords, providerShell, type Words } from "@caretook/data/i18n";
import { providerType } from "@caretook/data/labels/providers";

// The app's shared helpers hold this module, so its words are `providerShell` only.

/** What a provider is, for a choice's second line: "Cardiology · Westside Family Medicine", "Pharmacy · Past". */
export const providerDescription = (
  p: { type: ProviderType; specialty: string | null; status: ProviderStatus },
  places: string | null | undefined,
  words: Words = ENGLISH,
) => {
  const what = p.specialty || labelWords({ providerType }, p.type, words);
  return [what, places, p.status === "past" ? words.of(providerShell)("past") : null]
    .filter(Boolean)
    .join(" · ");
};

/** Whether someone has said what kind of person or place it is: not a name saved alone. */
export const kindSet = <T extends string>(type: T): type is Exclude<T, "person" | "place"> =>
  type !== "person" && type !== "place";

const RELATED_TYPES = ["relative", "friend", "neighbor", "person"];

/** Whether what's written about them (`specialty`) is how they're related, not what they do. */
export const saysRelationship = (type: string) => RELATED_TYPES.includes(type);
