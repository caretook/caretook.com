import type { Words } from "@caretook/data/i18n";
import type { ReactNode } from "react";

import { ENGLISH, tags as tagText, tallyText } from "@caretook/data/i18n";
import { X } from "lucide-react";
import { Badge, badgeClass, GHOST_BG, tagColorClass } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { chipSplit } from "~/lib/tags/tagPicker";

/** What "+N" says: "1 more tag", "3 more tags". */
export const moreTagsText = (more: number, words: Words = ENGLISH) =>
  words.of(tallyText)("tag.more", { count: more });

type ChipTag = { id: string; name: string; color?: string | null };

/**
 * A record's tags as small chips: on rows the first two, then "+N"
 * (`chipSplit`); `max` null shows them all (a record's own page). Nothing
 * when it has none. Every role sees them. Each chip takes its tag's color
 * (`tagColorClass`); a null or unknown color is the neutral chip.
 *
 * `onRemove` gives each chip an × button ("Remove tag <name>"), and
 * `onMore` makes "+N" a button (it opens the picker); `add` (Add tag) is the
 * list's last item, a wider gap after the chips on its line and flush left
 * when it wraps to a line of its own (B-1023); all three are `QuickTags`'s,
 * for whoever may tag the record.
 *
 * Each item is a flex box, so every item is its chip's height and they share
 * one centre line (B-1021: an inline chip sat in its item's text line box, a
 * line taller than the chip and off its centre). Add tag is in the chips' own
 * wrap, so it follows the last chip on its line rather than dropping below
 * every chip as a box of its own.
 *
 * `inButton` is for inside a button (a closed section's line): no list or
 * controls, which a button can't hold, on one line whose long names are cut.
 */
export function TagChips({
  tags,
  max,
  className = "",
  onRemove,
  onMore,
  add,
  inButton = false,
}: {
  tags: readonly ChipTag[] | undefined;
  max?: number | null;
  className?: string;
  onRemove?: (tag: ChipTag) => void;
  onMore?: () => void;
  add?: ReactNode;
  inButton?: boolean;
}) {
  const t = useText(tagText);
  const words = useWords();
  if (!tags?.length) return add ? <div className="flex">{add}</div> : null;
  const { shown, more } = max === null ? { shown: tags, more: 0 } : chipSplit(tags, max);
  const moreLabel = moreTagsText(more, words);
  // Add tag's wider gap (10px, not the chips' 4px, so a tap meant for one doesn't hit the other) is
  // the last item's own right padding, not Add tag's left margin: a margin went with it when it
  // wrapped, so it started 6px in from the chips' left edge (B-1023); the padding stays behind at
  // the end of the line above. Padding, not a margin, so the item stays inside `max-w-full`.
  const beforeAdd = add ? "pr-1.5" : "";
  if (inButton)
    return (
      <span className={`flex min-w-0 items-center gap-1 ${className}`} data-tag-chips="">
        {shown.map((tag) => {
          const fill = tagColorClass(tag.color);
          return (
            <Badge
              key={tag.id}
              className="min-w-0 shrink"
              fill={fill}
              data-tag-chip={tag.id}
              data-tag-color={fill ? (tag.color ?? undefined) : undefined}
            >
              <span className="truncate">{tag.name}</span>
            </Badge>
          );
        })}
        {more > 0 && (
          <Badge className="shrink-0" data-tag-more="">
            <span aria-hidden="true">+{more}</span>
            <span className="sr-only">{moreLabel}</span>
          </Badge>
        )}
      </span>
    );
  return (
    <ul
      className={`flex flex-wrap items-center gap-1 ${className}`}
      aria-label={t("chips.label")}
      data-tag-chips=""
    >
      {shown.map((tag, i) => {
        const fill = tagColorClass(tag.color);
        const last = i === shown.length - 1 && more === 0;
        return (
          <li key={tag.id} className={`flex max-w-full ${last ? beforeAdd : ""}`}>
            <Badge
              className={`max-w-full ${onRemove ? "gap-0.5 pr-0.5" : ""}`}
              fill={fill}
              data-tag-chip={tag.id}
              data-tag-color={fill ? (tag.color ?? undefined) : undefined}
            >
              <span className="truncate">{tag.name}</span>
              {onRemove && (
                <button
                  type="button"
                  aria-label={t("chips.remove", { name: tag.name })}
                  title={t("chips.remove", { name: tag.name })}
                  onClick={() => onRemove(tag)}
                  // A small mark close to the name, with a 32px hit area around it, for one tap.
                  className="hover:bg-base-content/15 focus-visible:outline-base-content relative grid size-3.5 shrink-0 cursor-pointer place-items-center rounded-full focus-visible:outline-2 after:absolute after:-inset-[9px] after:content-['']"
                  data-tag-remove={tag.id}
                >
                  <X aria-hidden="true" className="size-3" />
                </button>
              )}
            </Badge>
          </li>
        );
      })}
      {more > 0 && (
        <li className={`flex ${beforeAdd}`}>
          {onMore ? (
            // The chip is the button, so the kit's ghost fill (`GHOST_BG`) on hover, focus and press is
            // the chip's own background, not one hidden behind it.
            <button
              type="button"
              onClick={onMore}
              aria-haspopup="dialog"
              className={`${badgeClass()} ${GHOST_BG} focus-visible:outline-base-content relative cursor-pointer focus-visible:outline-2`}
              data-tag-more-open=""
              data-tag-more=""
            >
              <span aria-hidden="true">+{more}</span>
              <span className="sr-only">{moreLabel}</span>
            </button>
          ) : (
            <Badge data-tag-more="">
              <span aria-hidden="true">+{more}</span>
              <span className="sr-only">{moreLabel}</span>
            </Badge>
          )}
        </li>
      )}
      {add && <li className="flex">{add}</li>}
    </ul>
  );
}
