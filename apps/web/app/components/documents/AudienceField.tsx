import type { FileAudience } from "@caretook/data/domain";

import { profilePages } from "@caretook/data/i18n";
import { ChoiceGroup } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

/**
 * The one control for who can see a file: the levels it is given (callers pass
 * `audienceChoices(kind, role)`), widest first, labelled from the catalog.
 * Posts as `name` with its form; `disabled` shows the choice without letting it change.
 */
export function AudienceField({
  name,
  choices,
  value,
  onChange,
  error,
  label,
  disabled,
  layout,
}: {
  name: string;
  choices: readonly FileAudience[];
  value: FileAudience | null;
  onChange: (value: FileAudience) => void;
  error?: string;
  /** Words for what the file is, when a page shows more than one field (the group's two defaults). */
  label?: string;
  disabled?: boolean;
  /** `list`: one choice a row, where they wrap unevenly in one. */
  layout?: "row" | "list";
}) {
  const t = useText(profilePages);
  const options = choices.map((audience) => ({
    value: audience,
    label: t(`documents.audience.${audience}`),
  }));
  return (
    <ChoiceGroup
      name={name}
      label={label ?? t("documents.audience.label")}
      options={options}
      value={value}
      onChange={onChange}
      error={error}
      disabled={disabled}
      layout={layout}
    />
  );
}
