import type { LucideIcon } from "lucide-react";
import type { LinkOption, LinkPick, LinkType } from "~/lib/todos/linkOptions";

import { todos as todoText } from "@caretook/data/i18n";
import { useMemo, useState } from "react";
import { MEDICATION_GLYPH } from "~/components/medications";
import { PROVIDER_TYPE_ICONS } from "~/components/providers";
import { ChipGroup, ComboBox } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { KIND_META } from "~/lib/timeline/entryDisplay";
import { linkTypeChips, linkTypeWord } from "~/lib/todos/linkOptions";
import { useLinkSearch } from "./useLinkSearch";

/** Each type's icon, the same as its display's: the timeline's kinds, the medication's pill. */
const ICONS: Record<Exclude<LinkOption["type"], "provider" | "note">, LucideIcon> = {
  medication: MEDICATION_GLYPH,
  event: KIND_META.event.Icon,
};

const iconOf = (option: LinkOption) => {
  if (option.type === "provider") return PROVIDER_TYPE_ICONS[option.providerType ?? "other"];
  if (option.type === "note") return KIND_META[option.entryKind ?? "note"].Icon;
  return ICONS[option.type];
};

/**
 * The one "Link to…" box: a search over what a todo can link
 * to (providers, medications, notes, events and lab results, listed under
 * Notes, through site search's index, in its order), each choice with its type's icon and a second line.
 * What's `linked` already isn't offered. Type chips above it (All,
 * Providers, Events, Meds, Notes; one on) narrow it; a type word typed
 * first or last ("provider lee") turns its chip on while it narrows the
 * list (not when the whole text was searched instead: "eye doctor"), and a
 * chip tapped then takes the word out. The list opens on focus: with no
 * text (or a type word alone) it suggests (B-947) the record it was opened
 * from (`cameFrom`), the next events and what this user viewed recently,
 * narrowed by the chip; typing replaces them with results. A pick calls
 * `onPick`, clears the text and closes the list. While the index is being
 * prepared it says so, and still suggests. Writers only: the caller decides.
 */
export function LinkToBox({
  groupId,
  linked,
  onPick,
  cameFrom = null,
  label,
}: {
  groupId: string;
  /** The ids the todo links already (left out). */
  linked: readonly string[];
  onPick: (pick: LinkPick) => void;
  /** The record the sheet was opened from (its page), suggested first. */
  cameFrom?: LinkPick | null;
  label?: string;
}) {
  const t = useText(todoText);
  const words = useWords();
  const [text, setText] = useState("");
  const [chosen, setChosen] = useState<LinkType | null>(null);
  const typed = linkTypeWord(text);
  const { options, status, wordType, forText } = useLinkSearch(groupId, text, {
    linked,
    type: chosen,
    cameFrom,
  });
  // The typed type word, unless the list for this text was searched without it.
  const word = forText === text ? wordType : typed.type;
  const type = word ?? chosen;
  const chips = linkTypeChips(words).map((chip) => ({
    id: chip.type ?? "all",
    label: chip.label,
    pressed: chip.type === type,
    onPress: () => {
      setChosen(chip.type);
      if (word) setText(typed.rest);
    },
  }));
  const choices = useMemo(() => options.map((o) => ({ ...o, icon: iconOf(o) })), [options]);
  const emptyText =
    status === "preparing"
      ? t("link.preparing")
      : status === "unavailable"
        ? t("link.unavailable")
        : typed.rest.trim()
          ? t("link.noMatch")
          : t("link.start");
  return (
    <div className="flex flex-col gap-1" data-link-to-box="">
      <ChipGroup label={t("link.types")} actions={chips} />
      <ComboBox
        label={label ?? t("link.label")}
        placeholder={t("link.placeholder")}
        options={choices}
        inputValue={text}
        onInputChange={setText}
        onSelect={(id) => {
          const option = options.find((o) => o.id === id);
          if (!option) return;
          setText("");
          onPick({ type: option.type, id });
        }}
        emptyText={emptyText}
        reopenOn={chosen}
      />
      {status === "preparing" && (
        <p className="text-muted text-sm" data-link-to-status="">
          {t("link.preparing")}
        </p>
      )}
    </div>
  );
}
