// UI primitives: daisyUI + React Aria wrapped once. They import nothing from feature folders.
// The date field is its own folder (`ui/date`), so its calendar code loads only where it's used;
// the filter sheet too (`ui/filters`), so it loads only when opened, and the combo box (`ui/combobox`).
export { AvatarStack } from "./AvatarStack";
export { BackLink } from "./BackLink";
export type { StackPerson } from "./AvatarStack";
export { ChipGroup } from "./ChipGroup";
export type { ActionChip, LinkChip } from "./chips";
export { ChoiceGroup } from "./ChoiceGroup";
export type { ChoiceOption } from "./choices";
export { ConfirmDialog } from "./ConfirmDialog";
export { Field } from "./Field";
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
/** The filter sheet's model: sections of toggle chips and their pure rules. */
export {
  activeChips,
  clearAll,
  clearSection,
  foldedSummary,
  NO_FILTERS,
  sectionsOn,
  showOnly,
  toggle,
} from "./filterModel";
export type {
  ActiveFilterChip,
  FilterRange,
  FilterSheetOption,
  FilterNoun,
  FilterSheetSection,
  FilterState,
} from "./filterModel";
/** The filters on, under a list's tools: removable chips with Undo, and the result line. */
export { ActiveFilters } from "./ActiveFilters";
export type { ActiveExtraChip, FilterChange } from "./ActiveFilters";
export { Sheet } from "./Sheet";
export { AvatarSpace, UserAvatar } from "./UserAvatar";
export { ChipList } from "./ChipList";
export type { ListChip } from "./ChipList";
export { Highlight, MARK_CLASS } from "./Highlight";
export { ViaTag } from "./ViaTag";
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
export { Message } from "./Message";
export type { MessageTone } from "./Message";
export { Notice, useLostFocus } from "./Notice";
export type { NoticeAction } from "./Notice";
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
  TITLE_DAY,
  TITLE_PAGE,
  TITLE_SECTION,
  TITLE_SUB,
} from "./styles";
export type { FieldKind } from "./fieldIds";
export { Card } from "./Card";
export { LIST_BOX, List, ListRow } from "./List";
export { CheckField } from "./CheckField";
export type { CheckFieldProps } from "./CheckField";
export { ToggleField } from "./ToggleField";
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
// The hour-first time picker.
export { TimeSelect } from "./TimeSelect";
// The count on a filter button.
export { COUNT_BADGE } from "./styles";
// A radio that looks like a button, as a tall tile.
export { CHOICE_TILE } from "./styles";
// A navigation bar's link.
export { navLinkClass } from "./styles";
// The chosen colors' classes and the icons' glyphs.
export { avatarColorClass, avatarIconGlyph } from "./avatarLook";
// Every list page's search and filter bar.
export { SearchFilterBar } from "./SearchFilterBar";
export type { SearchFilterBarProps } from "./SearchFilterBar";
// The shared toast queue (B-669); the region mounts once in the /app layout.
export { ToastRegion } from "./Toast";
export {
  clearToasts,
  dismissToast,
  MAX_TOASTS,
  toast,
  TOAST_TIMEOUT,
  UNDO_TOAST_TIMEOUT,
} from "./toastQueue";
export type { ToastAction, ToastOptions } from "./toastQueue";
// The full-page loader inside the /app frame (B-908).
export { PAGE_LOADING_SLOW_AFTER, PageLoading } from "./PageLoading";
export type { PageLoadingProps } from "./PageLoading";
// Form tabs, in the page tabs' look; panels switch in place (B-694).
export { FormTabs, REVEAL, revealField } from "./FormTabs";
export type { FormTab } from "./FormTabs";
// The tag colors' chip classes.
export { tagColorClass } from "./tagLook";
// The round swatch choice (the avatar card's colors and icons, the Tags page's colors).
export { Swatch, SwatchGroup } from "./Swatch";
/** A panel as wide as its centred sheet allows (Jot's tips). */
export { SHEET_BLEED } from "./styles";
export { ScrollFade } from "./ScrollFade";
// The ghost fill for a quiet control that isn't a `Button` (expand toggles, chips), and the badge look
// for a chip that is itself a button.
export { GHOST_BG } from "./buttonClass";
export { badgeClass } from "./badgeClass";
// A list's sheet choices in its URL, and the search and filter bar's sheet data.
export { readListChoices, writeListChoices } from "./filterModel";
export type { ListChoiceSpec } from "./filterModel";
export { SheetFilterBar } from "./SheetFilterBar";
export type { ListExtraChip, ListFilterSheet } from "./SheetFilterBar";
// A form's row under Save: title, content, control.
export { FormRow } from "./FormRow";
// A required field's star, for a heading that labels its field.
export { RequiredLabel } from "./Required";
// The one help control: the ? and what it opens.
export { HelpButton, HelpPanel, useHelp } from "./Help";
export type { Help } from "./Help";
// A form's add-a-row button: its place and its look.
export { ADD_ROW_LOOK, AddRow } from "./AddRow";
// The check for an unfinished date before a save (the date fields themselves are `ui/date`'s).
export { unfinishedDay } from "./unfinishedDay";
export { IconSelect } from "./IconSelect";
export type { IconOption } from "./IconSelect";
