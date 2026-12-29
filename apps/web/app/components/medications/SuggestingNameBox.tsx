import type { ComponentProps } from "react";

import { useMemo } from "react";
import { medications } from "@caretook/data/i18n";
import { ComboBox } from "~/components/ui/combobox";
import { useText } from "~/lib/i18n/useText";

/**
 * The one box a medicine's or an ingredient's name is typed in: its text is the
 * name, with suggestions once you type (nothing on focus or for an empty box).
 * Only a pick fills it: typing never completes a name, and any name may be typed.
 */
export function SuggestingNameBox({
  label,
  placeholder,
  value,
  onChange,
  onPick = onChange,
  suggest,
  control,
}: {
  label: string;
  placeholder?: string;
  value: string;
  onChange: (name: string) => void;
  /** Hears of a suggestion picked; without it a pick is a change like any other. */
  onPick?: (name: string) => void;
  /** The names for what's typed; the same function between renders, or they are worked out at each. */
  suggest: (typed: string) => readonly string[];
  control: ComponentProps<typeof ComboBox>["control"];
}) {
  const t = useText(medications);
  const options = useMemo(() => suggest(value).map((name) => ({ id: name, label: name })), [suggest, value]);
  return (
    <ComboBox
      label={label}
      placeholder={placeholder}
      options={options}
      inputValue={value}
      onInputChange={onChange}
      onSelect={onPick}
      emptyText={t("form.noSuggestions")}
      opensOn="typing"
      control={control}
    />
  );
}
