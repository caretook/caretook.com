import type { MentionChoice } from "~/lib/providers/mentionOptions";
import type { MentionPopupState } from "./useMentionPopup";

import { entryWords } from "@caretook/data/i18n";
import { Plus } from "lucide-react";
import { Fragment } from "react";
import { createPortal } from "react-dom";
import { SURFACE } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

/** The option element's id, for the editor's `aria-activedescendant`. */
export const mentionOptionId = (popupId: string, index: number) => `${popupId}-${index}`;

/**
 * The `@` popup: the providers that match what's typed after the `@`, under
 * the caret (the suggestion plugin positions it). Arrows move, Enter picks
 * and Escape closes (handled in the editor, so focus never leaves the text);
 * a tap picks too. It names each option and what it is. The group's members
 * (when the editor has them) come after its providers, under "Members";
 * other groups' matches come after those, each group a named `group` under its
 * "From <group>" heading; writers' last row adds the typed name as a provider.
 */
export function MentionPopup({ popup }: { popup: MentionPopupState }) {
  const t = useText(entryWords);
  const { id, options, active, popupRef, pick, highlight } = popup;
  if (!options) return null;
  const matched = options.some((o) => o.kind !== "add");
  // Runs of rows: this group's (and the add row) stand alone; another group's come under its heading.
  const runs: { heading: string | null; key: string; rows: { option: MentionChoice; i: number }[] }[] = [];
  // Members come under one "Members" heading, keyed apart from any group's id (a UUID).
  options.forEach((option, i) => {
    const group = option.kind === "fromGroup" ? option.groupId : option.kind === "member" ? "members" : null;
    const last = runs.at(-1);
    if (last && (group ? last.key === group : last.heading === null)) last.rows.push({ option, i });
    else
      runs.push({
        heading:
          option.kind === "fromGroup"
            ? option.heading
            : option.kind === "member"
              ? t("mentions.members")
              : null,
        key: group ?? `here-${i}`,
        rows: [{ option, i }],
      });
  });
  const row = ({ option, i }: { option: MentionChoice; i: number }) => (
    // Keys go to the editor, which keeps focus (aria-activedescendant): an option only takes taps.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events
    <li
      key={option.kind === "add" ? "add" : option.id}
      id={mentionOptionId(id, i)}
      role="option"
      aria-selected={i === active}
      data-mention-add={option.kind === "add" || undefined}
      data-mention-from={option.kind === "fromGroup" ? option.groupId : undefined}
      className={`cursor-pointer rounded-field px-3 py-1.5 ${i === active ? "bg-base-300" : ""} ${
        option.kind === "add" && matched ? "border-base-300 mt-1 border-t" : ""
      }`}
      // Keep the caret in the text: a tap shouldn't blur the editor.
      onMouseDown={(e) => e.preventDefault()}
      // Moving the pointer highlights; a popup opening under a still pointer doesn't.
      onMouseMove={() => i !== active && highlight(i)}
      onClick={() => pick(option)}
    >
      {option.kind === "add" ? (
        <span className="flex items-center gap-2 font-medium">
          <Plus className="size-4 shrink-0" aria-hidden="true" />
          <span className="truncate">{option.label}</span>
        </span>
      ) : (
        <>
          <span className="block truncate font-medium">{option.label}</span>
          {option.description && (
            <span className="text-muted block truncate text-xs">{option.description}</span>
          )}
        </>
      )}
    </li>
  );
  return createPortal(
    <div
      ref={popupRef}
      className={`${SURFACE} z-50 max-h-72 max-w-[min(20rem,calc(100vw-2rem))] overflow-y-auto p-1`}
      data-mention-popup
    >
      {!matched && (
        <p role="status" className="text-muted px-3 py-2 text-sm">
          {t("mentions.noMatch")}
        </p>
      )}
      {options.length > 0 && (
        <ul id={id} role="listbox" aria-label={t("mentions.list")}>
          {runs.map((run) =>
            run.heading === null ? (
              <Fragment key={run.key}>{run.rows.map(row)}</Fragment>
            ) : (
              <li key={run.key} role="presentation">
                <ul role="group" aria-labelledby={`${id}-${run.key}`}>
                  <li
                    role="presentation"
                    id={`${id}-${run.key}`}
                    className="border-base-300 text-muted mt-1 border-t px-3 pt-2 pb-1 text-xs font-semibold"
                    data-mention-heading
                  >
                    {run.heading}
                  </li>
                  {run.rows.map(row)}
                </ul>
              </li>
            ),
          )}
        </ul>
      )}
    </div>,
    document.body,
  );
}
