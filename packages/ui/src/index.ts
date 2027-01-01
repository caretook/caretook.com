// The kit's main entry: every primitive. `@caretook/ui/plain` is the light one
// (no React Aria); `tooltip` has its own.

export { KitProvider, useErrorText } from "./kit";
export { KIT_WORDS, useKitText } from "./kitWords";
export type { ErrorText, KitSettings, KitWords } from "./kit";
export { KEYBOARD_SHRINK, useKeyboardOpen } from "./keyboard";
export { useViewportInsets } from "./viewport";
export type { ViewportInsets } from "./viewport";
export { isSamePage, samePageState } from "./samePage";
export { BackLink } from "./BackLink";
export { ChipGroup } from "./ChipGroup";
export type { ActionChip, LinkChip } from "./chips";
export type { ChoiceOption } from "./choices";
export type { FieldControl } from "./fieldIds";
export { IconButton } from "./IconButton";
export { Menu, MenuStub } from "./Menu";
export type { MenuPress } from "./Menu";
export type { MenuEntry, MenuItem, MenuSection } from "./menuModel";
export { SEPARATOR } from "./menuModel";
export { Popover } from "./Popover";
/** The menus' and popovers' surface, for a feature's own overlay (quick entry's matching names). */
export { SURFACE } from "./styles";
/** The list tools' round control (the timeline's row and the list bar's Filter button). */
export { CIRCLE, TOOL_CIRCLE } from "./styles";
export { useLatestSearch, useLatestSearchFrom } from "./useLatestSearch";
export { afterMenuCloses, useShowModal } from "./useShowModal";
/** A press that ignores the rest of a double click or a held Enter begun elsewhere. */
export { ownPress } from "./ownPress";
export { PageHeader } from "./PageHeader";
export { TabNav } from "./TabNav";
export type { TabNavTab } from "./TabNav";
// ui-kit (later slices append below, one block each).
export { Button } from "./Button";
export type { ButtonSize, ButtonVariant } from "./buttonClass";
export { FormFooter } from "./FormFooter";
export type { FormFooterCancel } from "./FormFooter";
export { EmptyState } from "./EmptyState";
export type { EmptyStateAction } from "./EmptyState";
export { Loading, Skeleton } from "./Loading";
export { Badge } from "./Badge";
export type { BadgeTone } from "./badgeClass";
export { STATUS_TONE } from "./badgeClass";
export { Page } from "./Page";
export {
  HIT_AREA,
  ICON,
  ICON_LG,
  ICON_SM,
  LINK,
  TEXT_CAP,
  TITLE_DAY,
  TITLE_PAGE,
  TITLE_SECTION,
  TITLE_SUB,
} from "./styles";
export type { FieldKind } from "./fieldIds";
export { Card } from "./Card";
export { LIST_BOX, List, ListRow } from "./List";
export { DetailHeader } from "./DetailHeader";
export type { DetailTone } from "./DetailHeader";
export { Section } from "./Section";
// The button shapes and the props of the one Button.
export type { ButtonShape } from "./buttonClass";
export type { ButtonProps } from "./Button";
// The choice dialog.
export { ChoiceDialog } from "./ChoiceDialog";
export type { ChoiceTone, DialogChoice } from "./ChoiceDialog";
// The header's add control.
export type { PageHeaderAdd } from "./PageHeader";
// Motion's turning chevron and sliding region.
export { Chevron } from "./Chevron";
export { Collapse } from "./Collapse";
// The accents and the icon chip.
export { ACCENTS, accentClass } from "./accents";
export type { Accent, AccentLook, AccentOrNeutral } from "./accents";
export { IconChip } from "./IconChip";
export type { IconChipLook, IconChipSize } from "./IconChip";
// The count on a filter button.
export { COUNT_BADGE } from "./styles";
// A radio that looks like a button, as a tall tile.
export { CHOICE_TILE } from "./styles";
// A navigation bar's link.
export { navLinkClass } from "./styles";
// Form tabs, in the page tabs' look; panels switch in place (B-694).
export { FormTabs, REVEAL, revealField } from "./FormTabs";
export type { FormTab } from "./FormTabs";
// The round swatch choice (the avatar card's colors and icons, the Tags page's colors).
export { Swatch, SwatchGroup } from "./Swatch";
/** A panel as wide as its centred sheet allows (Jot's tips). */
export { SHEET_BLEED } from "./styles";
export { ScrollFade } from "./ScrollFade";
// The ghost fill for a quiet control that isn't a `Button` (expand toggles, chips), and the badge look
// for a chip that is itself a button.
export { GHOST_BG } from "./buttonClass";
// The pressed fills for a control the kit doesn't draw (a tab bar, a link stretched over its row).
export { PRESS_BG, PRESS_OVER } from "./buttonClass";
// A page's code loaded ahead, in place of React Router's `prefetch="render"` and `PrefetchPageLinks`.
export { PrefetchLink, PrefetchPage, setPrefetcher } from "./prefetch";
export { badgeClass } from "./badgeClass";
// A form's row under Save: title, content, control.
export { FormRow } from "./FormRow";
// A required field's star, for a heading that labels its field.
export { RequiredLabel } from "./Required";
// A form's add-a-row button: its place and its look.
export { ADD_ROW_LOOK, AddRow } from "./AddRow";
// The check for an unfinished date before a save (the date fields themselves are the date entry's).
export { unfinishedDay } from "./unfinishedDay";
// What an app's own parts build on (its fields, sheets, filters and date fields).
export { buttonClass } from "./buttonClass";
export { fieldControl, fieldControlClass } from "./fieldIds";
export { PopoverPanel } from "./Popover";
export { splitStack } from "./stack";
export { CHOICE_BUTTON, FIELD_ERROR, FIELD_HELP, FIELD_LABEL, FIELD_WARNING } from "./styles";
export { TAB_UNDERLINE, useTabSlide } from "./tabLook";
export { BLANK_PART, hasUnfinishedPart, UNFINISHED } from "./unfinishedDay";
export { useFittingColumns } from "./useFittingColumns";
export { holdSheets } from "./sheetHold";
export { onSheetKept, useCloseLatch } from "./sheetKept";
/** The phone's Back over whatever is open. */
export { closeTopLayer } from "./closeTopLayer";
export { OWN_CHANGE_MS, useSheetChanges } from "./useSheetChanges";
// The primitives with words (the kit's words: `KitProvider`).
export { ChoiceGroup } from "./ChoiceGroup";
export { ConfirmDialog } from "./ConfirmDialog";
export { Field } from "./Field";
// The hour-first time picker, and the hour a new time starts at.
export { TimeSelect } from "./TimeSelect";
export { currentHourIn, currentHourTime } from "./timeOfDay";
export { Sheet } from "./Sheet";
export { ChipList } from "./ChipList";
export type { ListChip } from "./ChipList";
export { Message } from "./Message";
export type { MessageTone } from "./Message";
export { Notice, useLostFocus } from "./Notice";
export type { NoticeAction } from "./Notice";
export { CheckField } from "./CheckField";
export type { CheckFieldProps } from "./CheckField";
export { ToggleField } from "./ToggleField";
export { SliderField } from "./SliderField";
// The one help control: the ? and what it opens.
// `InSheet` false: a full-screen dialog of its own opened from a sheet, where help is a dialog again.
export { HelpButton, HelpPanel, InSheet, useHelp } from "./Help";
export type { Help } from "./Help";
export { IconSelect } from "./IconSelect";
export type { IconOption } from "./IconSelect";
// The toast queue; its region mounts once in an app's frame.
export { ToastRegion } from "./Toast";
export {
  clearToasts,
  dismissToast,
  isExiting,
  MAX_TOASTS,
  queue,
  toast,
  TOAST_TIMEOUT,
  UNDO_TOAST_TIMEOUT,
} from "./toastQueue";
export type { ToastAction, ToastOptions } from "./toastQueue";
// A list's URL with one choice changed, the loading look, and the few data types the kit's looks draw on.
export { withParam } from "./withParam";
export { LoadingMark } from "./LoadingMark";
export type { LoadingMarkProps } from "./LoadingMark";
export { AVATAR_COLORS, AVATAR_ICONS, highlightParts, TAG_COLORS } from "./kitTypes";
export type { AvatarColor, AvatarIcon, HighlightRange, TagColor } from "./kitTypes";
// An app's brand parts: its drawing on the rounded tile, and that mark beside its name and tagline.
export { LogoTile } from "./LogoTile";
export { Logo, LOGO_NAME, LOGO_SIZES, LOGO_TAGLINE } from "./Logo";
export type { LogoProps, LogoSize } from "./Logo";
