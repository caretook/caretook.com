import type { TimelineEntryKind } from "@caretook/data/schema";
import type { MenuEntry } from "~/components/ui";
import type { EntryAction } from "./entryActionItems";

import { Ellipsis } from "lucide-react";
import { entries } from "@caretook/data/i18n";
import { Menu } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { entryActionItems } from "./entryActionItems";

/**
 * An event's Reschedule (when it can be: not one already rescheduled) and
 * Cancel (or Undo cancel, once it's cancelled) in its ⋯ menu.
 */
export type EntryCancelActions = {
  cancelled: boolean;
  onCancel: () => void;
  onUncancel: () => void;
  /** Opens the reschedule sheet; left out, there's no Reschedule. */
  onReschedule?: () => void;
};

/**
 * An entry's ⋯ menu: the same items in the same order on rows, cards,
 * Upcoming and the entry page (`entryActionItems`). It sits above a row's
 * stretched open target (`relative z-10`), so a tap on it never opens the
 * entry.
 */
export function EntryActions({
  kind,
  label,
  onEdit,
  cancel,
  onAddPeople,
  onPrepare,
  onRemind,
  onPrint,
  printHref,
  onCopyLink,
  onDelete,
  hitArea,
}: {
  kind: TimelineEntryKind;
  /** Names the entry for screen readers, e.g. "Actions for note at 2:27 PM". */
  label: string;
  /**
   * Opens the edit sheet (symptoms and vitals). For a note or event, only a
   * series visit's: Edit asks Only this visit or This and later visits.
   */
  onEdit?: () => void;
  /** An event's Reschedule, and Cancel or Undo cancel (ignored for other kinds). */
  cancel?: EntryCancelActions;
  /** Opens the People sheet for a note or event (Add people; the entry page). */
  onAddPeople?: () => void;
  /** Opens visit prep for an upcoming event (Prepare). */
  onPrepare?: () => void;
  /** Opens the "Remind me" sheet for an upcoming note or event (any role). */
  onRemind?: () => void;
  /** Prints a note or event here (the entry page)… */
  onPrint?: () => void;
  /** …or opens its page to print it (rows elsewhere). */
  printHref?: string;
  /** Copies the entry's link (the timeline's rows and cards; any role). */
  onCopyLink?: () => void;
  /** Left out (viewers), there's no Delete. */
  onDelete?: () => void;
  /** A 44px tap target around the 32px button (a row's aside, `EntryAside`). */
  hitArea?: boolean;
}) {
  const t = useText(entries);
  const item = (action: EntryAction): MenuEntry => {
    switch (action) {
      case "edit":
        return { id: "edit", label: t("menu.edit"), onAction: onEdit };
      case "editSeries":
        return { id: "edit", label: t("menu.edit"), onAction: onEdit };
      case "reschedule":
        return { id: "reschedule", label: t("menu.reschedule"), onAction: cancel?.onReschedule };
      case "cancel":
        return { id: "cancel", label: t("menu.cancel"), onAction: cancel?.onCancel };
      case "uncancel":
        return { id: "uncancel", label: t("menu.uncancel"), onAction: cancel?.onUncancel };
      case "addPeople":
        return { id: "addPeople", label: t("menu.addPeople"), onAction: onAddPeople };
      case "prepare":
        return { id: "prepare", label: t("menu.prepare"), onAction: onPrepare };
      case "remind":
        return { id: "remind", label: t("menu.remind"), onAction: onRemind };
      case "print":
        return printHref
          ? { id: "print", label: t("menu.print"), href: printHref }
          : { id: "print", label: t("menu.print"), onAction: onPrint };
      case "copyLink":
        return { id: "copyLink", label: t("menu.copyLink"), onAction: onCopyLink };
      case "delete":
        return { id: "delete", label: t("menu.delete"), tone: "danger", onAction: onDelete };
    }
  };
  const items = entryActionItems(kind, {
    canEdit: !!onEdit,
    canEditSeries: !!onEdit,
    canCancel: !!cancel,
    cancelled: cancel?.cancelled,
    canReschedule: !!cancel?.onReschedule,
    canAddPeople: !!onAddPeople,
    canPrepare: !!onPrepare,
    canRemind: !!onRemind,
    canPrint: !!(onPrint || printHref),
    canCopyLink: !!onCopyLink,
    canDelete: !!onDelete,
  }).map(item);
  return (
    <Menu
      label={label}
      items={items}
      variant="ghost"
      size="sm"
      shape="square"
      hitArea={hitArea}
      className="relative z-10 -my-1 shrink-0"
      data-entry-actions=""
    >
      <Ellipsis className="size-4" aria-hidden="true" />
    </Menu>
  );
}
