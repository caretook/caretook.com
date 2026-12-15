import type { Language } from "@caretook/data/language";

import { common } from "@caretook/data/i18n";
import { LANGUAGE_NAMES, LANGUAGES } from "@caretook/data/language";
import { ChoiceGroup } from "~/components/ui/plain";
import { useText } from "~/lib/i18n/useText";

/** Each language by its own name, so anyone can find theirs whatever the page is in. */
const OPTIONS = LANGUAGES.map((language) => ({ value: language, label: LANGUAGE_NAMES[language] }));

/**
 * The languages to choose from: the one picker, signed out (the account pages'
 * card) and in Settings. What a choice does is the caller's. `labelledBy` is
 * the heading that already names it; without one it has its own label.
 */
export function LanguagePicker({
  value,
  onChange,
  labelledBy,
  className,
}: {
  value: Language;
  onChange: (language: Language) => void;
  labelledBy?: string;
  className?: string;
}) {
  const t = useText(common);
  return (
    <ChoiceGroup
      name="language"
      label={labelledBy ? undefined : t("language.label")}
      labelledBy={labelledBy}
      options={OPTIONS}
      value={value}
      onChange={onChange}
      className={className}
    />
  );
}
