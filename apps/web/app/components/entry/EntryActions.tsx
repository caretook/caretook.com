import type { TimelineEntryKind } from "@caretook/data/schema";
import type { MenuEntry, MenuPress } from "~/components/ui";
import type { EntryAction } from "./entryActionItems";

import {
  Bell,
  CalendarClock,
  CalendarX,
  ClipboardList,
  Contact,
  Ellipsis,
  Link,
  Pencil,
  Printer,
  Repeat,
  ScanText,
  Trash2,
  Undo2,
  UsersRound,
} from "lucide-react";
import { entries } from "@caretook/data/i18n";
import { useManageTags } from "~/components/tags";
import { Menu, MenuStub } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { canPrint } from "~/lib/native/platform";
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

// The ⋯'s look, the same before its first press (`EntryActionsStub`) and after.
const TRIGGER = {
  variant: "ghost",
  size: "sm",
  shape: "square",
  className: "relative z-10 -my-1 shrink-0",
  "data-entry-actions": "",
} as const;

/**
 * An entry's ⋯ before its first press, on rows and cards where many sit
 * closed: the trigger alone (`MenuStub`), with the menu's look, name and
 * place, and none of its items, tags or links built. `onPress` mounts the
 * real `EntryActions` in its place with that `pressed`.
 */
export function EntryActionsStub({
  label,
  hitArea,
  onPress,
}: {
  label: string;
  hitArea?: boolean;
  onPress: (press: MenuPress) => void;
}) {
  return (
    <MenuStub label={label} {...TRIGGER} hitArea={hitArea} onPress={onPress}>
      <Ellipsis className="size-5" aria-hidden="true" />
    </MenuStub>
  );
}

/**
 * An entry's ⋯ menu: the same items in the same order on rows, cards,
 * Upcoming and the entry page (`entryActionItems`). It sits above a row's
 * stretched open target (`relative z-10`), so a tap on it never opens the
 * entry.
 */
export function EntryActions({
  kind,
  label,
  entry,
  onEdit,
  cancel,
  onManageProviders,
  onManageCaretakers,
  onReadAs,
  onPrepare,
  onRemind,
  onPrint,
  printHref,
  onCopyLink,
  onDelete,
  hitArea,
  pressed,
}: {
  kind: TimelineEntryKind;
  /** Names the entry for screen readers, e.g. "Actions for note at 2:27 PM". */
  label: string;
  /**
   * The entry, for Manage tags (who made it, and its name for the picker);
   * left out, the menu has no Manage tags. `records`: what Manage tags acts
   * on instead, all together (a round's doses), `label` naming them.
   */
  entry?: {
    id: string;
    createdBy: string | null | undefined;
    label: string;
    records?: readonly { id: string; createdBy: string | null | undefined }[];
  };
  /**
   * Opens the edit sheet (symptoms and vitals). For a note or event, only a
   * series visit's: Edit asks Only this visit or This and later visits.
   */
  onEdit?: () => void;
  /** An event's Reschedule, and Cancel or Undo cancel (ignored for other kinds). */
  cancel?: EntryCancelActions;
  /** Opens the providers sheet of a note or event (Manage contacts; the entry page). */
  onManageProviders?: () => void;
  /** Opens the People sheet of a note or event (Manage people; the entry page). */
  onManageCaretakers?: () => void;
  /** Reads a note's words for something to add, in Jot (Read as…; the entry page). */
  onReadAs?: () => void;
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
  /** The `EntryActionsStub` press that mounted it (rows and cards): it opens at once. */
  pressed?: MenuPress;
}) {
  const t = useText(entries);
  const manage = useManageTags({
    target: "entry",
    label: entry?.label ?? "",
    records: entry?.records ?? [{ id: entry?.id ?? "", createdBy: entry?.createdBy }],
  });
  const item = (action: EntryAction): MenuEntry => {
    switch (action) {
      case "edit":
        return { id: "edit", label: t("menu.edit"), icon: Pencil, onAction: onEdit };
      case "editSeries":
        return { id: "edit", label: t("menu.edit"), icon: Repeat, onAction: onEdit };
      case "reschedule":
        return {
          id: "reschedule",
          label: t("menu.reschedule"),
          icon: CalendarClock,
          onAction: cancel?.onReschedule,
        };
      case "cancel":
        return { id: "cancel", label: t("menu.cancel"), icon: CalendarX, onAction: cancel?.onCancel };
      case "uncancel":
        return { id: "uncancel", label: t("menu.uncancel"), icon: Undo2, onAction: cancel?.onUncancel };
      case "manageProviders":
        return {
          id: "manageProviders",
          label: t("menu.manageProviders"),
          icon: Contact,
          onAction: onManageProviders,
        };
      case "manageCaretakers":
        return {
          id: "manageCaretakers",
          label: t("menu.manageCaretakers"),
          icon: UsersRound,
          onAction: onManageCaretakers,
        };
      case "readAs":
        return { id: "readAs", label: t("menu.readAs"), icon: ScanText, onAction: onReadAs };
      case "prepare":
        return { id: "prepare", label: t("menu.prepare"), icon: ClipboardList, onAction: onPrepare };
      case "remind":
        return { id: "remind", label: t("menu.remind"), icon: Bell, onAction: onRemind };
      case "print":
        return printHref
          ? { id: "print", label: t("menu.print"), icon: Printer, href: printHref }
          : { id: "print", label: t("menu.print"), icon: Printer, onAction: onPrint };
      case "copyLink":
        return { id: "copyLink", label: t("menu.copyLink"), icon: Link, onAction: onCopyLink };
      case "delete":
        return { id: "delete", label: t("menu.delete"), icon: Trash2, tone: "danger", onAction: onDelete };
    }
  };
  const items = entryActionItems(kind, {
    canEdit: !!onEdit,
    canEditSeries: !!onEdit,
    canCancel: !!cancel,
    cancelled: cancel?.cancelled,
    canReschedule: !!cancel?.onReschedule,
    canManageProviders: !!onManageProviders,
    canManageCaretakers: !!onManageCaretakers,
    canReadAs: !!onReadAs,
    canPrepare: !!onPrepare,
    canRemind: !!onRemind,
    // Not in the Android app, which can't print (lib/native).
    canPrint: canPrint() && !!(onPrint || printHref),
    canCopyLink: !!onCopyLink,
    canDelete: !!onDelete,
  }).flatMap((action) => {
    const built = item(action);
    // Manage tags comes right after Edit.
    return action === "edit" || action === "editSeries"
      ? [built, ...(entry && manage.item ? [manage.item] : [])]
      : [built];
  });
  // With no Edit (a note or event's own page edits it), Manage tags leads.
  if (entry && manage.item && !items.includes(manage.item)) items.unshift(manage.item);
  return (
    <>
      <Menu label={label} items={items} {...TRIGGER} hitArea={hitArea} pressed={pressed}>
        <Ellipsis className="size-5" aria-hidden="true" />
      </Menu>
      {entry && manage.sheet}
    </>
  );
}
