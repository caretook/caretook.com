import type { EntryViewProps } from "./TimelineEntryRow";

import { entries } from "@caretook/data/i18n";
import { canHaveNoteDocument } from "@caretook/data/schema";
import { appUrls } from "~/lib/app-shell/appUrls";
import { localTimeZone } from "~/lib/core/format";
import { useLanguage, useText } from "~/lib/i18n/useText";
import { actionsLabel, entryLabel } from "~/lib/timeline/entryLabels";
import { entryLinkPath } from "~/lib/timeline/timelineLinks";
import { useCopyLink } from "./CopyLinkButton";
import { EntryActions } from "./EntryActions";
import { AuthorCircle, AuthorFilterLink } from "./KindIcon";
import { RowEnd } from "./RowEnd";

type EntryMenuProps = Pick<EntryViewProps, "entry" | "onEdit" | "cancel" | "onRemind" | "onDelete"> & {
  label?: string;
  /**
   * What Manage tags acts on instead of `entry`, all together, and their name
   * for the picker (a pass log: the round's doses).
   */
  tagging?: { label: string; records: readonly { id: string; createdBy: string }[] };
  onPrepare?: () => void;
  /** A 44px tap target around the 32px button (`HIT_AREA`): the rows' aside. */
  hitArea?: boolean;
};

/**
 * An entry's ⋯ menu on its rows and the Planner's cards, with Copy link for every role (its
 * page, or its day for a kind without one: `entryLinkPath`) and "Link copied"
 * under it. It sits above the row's stretched open target (`relative z-10`).
 * `label` names it for screen readers (default "Actions for <kind> at <time>";
 * the Planner's cards say "Actions for <title>"); `onPrepare` is the
 * Planner's Prepare; `tagging`, a pass log's whole round for Manage tags.
 */
export function EntryMenu({
  entry,
  label,
  tagging,
  onEdit,
  cancel,
  onPrepare,
  onRemind,
  onDelete,
  hitArea,
}: EntryMenuProps) {
  const language = useLanguage();
  const link = useCopyLink(entryLinkPath(entry, localTimeZone()));
  return (
    <div className="relative z-10 flex shrink-0" data-copy-link="">
      <EntryActions
        kind={entry.kind}
        label={label ?? actionsLabel(entry, language)}
        entry={{ id: entry.id, createdBy: entry.createdBy, label: entryLabel(entry, language), ...tagging }}
        onEdit={onEdit}
        cancel={cancel}
        onPrepare={onPrepare}
        onRemind={onRemind}
        printHref={canHaveNoteDocument(entry.kind) ? appUrls.printEntry(entry.groupId, entry.id) : undefined}
        onCopyLink={link.copy}
        onDelete={onDelete}
        hitArea={hitArea}
        deferred
      />
      {link.feedback}
    </div>
  );
}

/**
 * The ⋯'s column: the ⋯ over a 24px line (its centre on the row's first text
 * line, with the kind icon), with its 44px tap area (`hitArea`), at the row's
 * top right (the grid's first row, third column: `ENTRY_GRID`). Narrow
 * (32px), so the text gets the width. `-me-2` pulls it into the row's
 * padding, so the ⋯'s dots sit as far from the right edge as the kind icon
 * from the left (the button's own space would double the gap); `trailing`'s
 * column gives the 8px back (`ms-2`), and the author's `RowEnd` moves with it
 * (`-me-2`), so the avatar stays centred under the ⋯.
 */
const ASIDE_CLASS = "col-start-3 row-start-1 -me-2 flex w-8 shrink-0 justify-center";

/**
 * A row's right-hand parts, the same in both looks of `TimelineEntryRow`
 * and on the pass logs, in a row laid out by `ENTRY_GRID`: the ⋯ menu
 * (`EntryMenu`, with a 44px tap area) at its top right, and the author's
 * avatar at its bottom right (`RowEnd`, as on the Planner's cards), under the
 * ⋯ in its column, beside the text (which spans both rows: `AUTHOR_SPAN`).
 * `plain` (easy mode, away from the timeline): the avatar isn't a filter
 * ("By <name>" to a screen reader), so a tap on it opens the row. With no
 * `author` (the timeline's avatars hidden), there's no avatar and no line
 * for it.
 */
export function EntryAside({
  author,
  plain,
  ...menu
}: Omit<EntryMenuProps, "hitArea"> & {
  author?: { userId: string; name: string; image?: string | null };
  plain?: boolean;
}) {
  const t = useText(entries);
  return (
    <>
      <div className={ASIDE_CLASS} data-entry-aside="">
        <EntryMenu {...menu} hitArea />
      </div>
      {author && (
        <RowEnd
          className="col-start-3 col-end-[-1] row-start-2 -me-2 self-end"
          author={
            plain ? (
              <AuthorCircle
                userId={author.userId}
                name={author.name}
                image={author.image}
                label={t("row.by", { name: author.name })}
              />
            ) : (
              <AuthorFilterLink userId={author.userId} name={author.name} image={author.image} circle />
            )
          }
        />
      )}
    </>
  );
}
