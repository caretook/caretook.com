import type { ReactNode } from "react";

/**
 * A lone avatar's cell at a row's end (the author's; a todo's assignee): with
 * `RowEnd`'s 4px end inset, a 24px cell whose centre is the 32px ⋯'s, so the
 * avatar sits right under the ⋯ whatever its size.
 */
export const ROW_END_AVATAR = "flex w-6 shrink-0 justify-center";

/**
 * A row's bottom right, the one display for "a row's people at its end":
 * its people or claim line (`children`: the Planner's `CardPeople`, a
 * "<Role> needed · I'll take it"), right-aligned, then on the line below
 * the author's avatar (`author`) in the row's bottom-right corner. `start`
 * is what shares the avatar's line, on its left (a card's Call and
 * Directions); with none, the avatar is alone on its line, still at the
 * right. A row with no author (a todo, whose corner is its claim line) and
 * no `start` has no footer line: the people line is its bottom right. `end`
 * (the Planner's card: its people) takes the author's place at the footer
 * line's right, lifted as `children` are; on a narrow row it wraps under
 * `start`, still right-aligned.
 *
 * It sits inside a row with a stretched open target (an absolute link over
 * the row): the people line is lifted above it (`relative z-10`) but lets
 * taps through, so only its buttons and links take them and the rest opens
 * the row. `author` and `start` lift their own controls (the author's filter
 * link does; an easy role's plain avatar doesn't, so a tap there opens the
 * row). Its parts wrap between themselves on a narrow row, still
 * right-aligned, so `children` should right-align their own wrapped lines.
 *
 * Its right edge is the ⋯'s, inset 4px (`pe-1`): the author's avatar
 * (`ROW_END_AVATAR`) is centred under the ⋯, and the people line ends on the
 * avatar's right edge, so both line up with the ⋯.
 *
 * The caller places it (a grid row spanning the text and the ⋯ columns, or
 * the last block of a row's text column) and passes `className` for its
 * spacing. An empty `children` (null, or a component rendering nothing)
 * leaves no gap.
 */
/** A people line over the row's open target: only its buttons and links take taps. */
const LIFTED =
  "pointer-events-none relative z-10 flex max-w-full min-w-0 justify-end empty:hidden [&_a]:pointer-events-auto [&_button]:pointer-events-auto";

export function RowEnd({
  children,
  author,
  start,
  end,
  className = "",
}: {
  children?: ReactNode;
  author?: ReactNode;
  start?: ReactNode;
  end?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex min-w-0 flex-col items-end gap-1 pe-1 ${className}`} data-row-end="">
      {children && <div className={LIFTED}>{children}</div>}
      {(author || start || end) && (
        <div className="flex w-full min-w-0 flex-wrap items-center justify-end gap-2" data-row-footer="">
          {start && <div className="me-auto min-w-0">{start}</div>}
          {end && <div className={`${LIFTED} ms-auto`}>{end}</div>}
          {author && <span className={ROW_END_AVATAR}>{author}</span>}
        </div>
      )}
    </div>
  );
}
