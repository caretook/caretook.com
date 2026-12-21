// UI primitives: daisyUI + React Aria wrapped once. They import nothing from feature folders.
// The date field is its own folder (`ui/date`), so its calendar code loads only where it's used;
// the filter sheet too (`ui/filters`), so it loads only when opened, and the combo box (`ui/combobox`).
export * from "@caretook/ui";
export { AvatarStack } from "./AvatarStack";
export type { StackPerson } from "./AvatarStack";
export { ChoiceGroup } from "./ChoiceGroup";
export { ConfirmDialog } from "./ConfirmDialog";
export { Field } from "./Field";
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
export { Message } from "./Message";
export type { MessageTone } from "./Message";
export { Notice, useLostFocus } from "./Notice";
export type { NoticeAction } from "./Notice";
export { CheckField } from "./CheckField";
export type { CheckFieldProps } from "./CheckField";
export { ToggleField } from "./ToggleField";
// The hour-first time picker.
export { TimeSelect } from "./TimeSelect";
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
// The tag colors' chip classes.
export { tagColorClass } from "./tagLook";
// A list's sheet choices in its URL, and the search and filter bar's sheet data.
export { readListChoices, writeListChoices } from "./filterModel";
export type { ListChoiceSpec } from "./filterModel";
export { SheetFilterBar } from "./SheetFilterBar";
export type { ListExtraChip, ListFilterSheet } from "./SheetFilterBar";
// The one help control: the ? and what it opens.
export { HelpButton, HelpPanel, useHelp } from "./Help";
export type { Help } from "./Help";
export { IconSelect } from "./IconSelect";
export type { IconOption } from "./IconSelect";
