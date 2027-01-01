import type { ComponentType } from "react";

import { BackLinkSection } from "./sections/BackLinkSection";
import { ButtonSection } from "./sections/ButtonSection";
import { ChipGroupSection } from "./sections/ChipGroupSection";
import { ChipListSection } from "./sections/ChipListSection";
import { ChoiceGroupSection } from "./sections/ChoiceGroupSection";
import { ComboBoxSection } from "./sections/ComboBoxSection";
import { ConfirmDialogSection } from "./sections/ConfirmDialogSection";
import { FieldSection } from "./sections/FieldSection";
import { FormFooterSection } from "./sections/FormFooterSection";
import { FormRowSection } from "./sections/FormRowSection";
import { IconButtonSection } from "./sections/IconButtonSection";
import { MenuSection } from "./sections/MenuSection";
import { PageSection } from "./sections/PageSection";
import { PageHeaderSection } from "./sections/PageHeaderSection";
import { PopoverSection } from "./sections/PopoverSection";
import { SheetSection } from "./sections/SheetSection";
import { TabNavSection } from "./sections/TabNavSection";
import { TokensSection } from "./sections/TokensSection";
import { ToastSection } from "./sections/ToastSection";
import { TooltipSection } from "./sections/TooltipSection";
import { MessageSection } from "./sections/MessageSection";
import { NoticeSection } from "./sections/NoticeSection";
import { EmptyStateSection } from "./sections/EmptyStateSection";
import { LoadingSection } from "./sections/LoadingSection";
import { BadgeSection } from "./sections/BadgeSection";
import { CardSection } from "./sections/CardSection";
import { ListSection } from "./sections/ListSection";
import { CheckFieldSection } from "./sections/CheckFieldSection";
import { SliderFieldSection } from "./sections/SliderFieldSection";
import { ToggleFieldSection } from "./sections/ToggleFieldSection";
import { SectionBandsSection } from "./sections/SectionBandsSection";
import { TypeSection } from "./sections/TypeSection";
import { ChoiceDialogSection } from "./sections/ChoiceDialogSection";
import { MotionSection } from "./sections/MotionSection";
import { IconChipSection } from "./sections/IconChipSection";
import { FormTabsSection } from "./sections/FormTabsSection";
import { ScrollFadeSection } from "./sections/ScrollFadeSection";
import { HelpSection } from "./sections/HelpSection";
import { DayFieldSection } from "./sections/DayFieldSection";
import { LogoSection } from "./sections/LogoSection";
import { DateTimeFieldSection } from "./sections/DateTimeFieldSection";
import { TimeSelectSection } from "./sections/TimeSelectSection";

/** One gallery section: a primitive's variants, with fictional data. */
export type GallerySection = { id: string; title: string; Section: ComponentType };

// The kit's gallery sections in page order (an app's own follow them: `Gallery`'s
// `sections`). Append-only: a primitive added to the kit adds its section (its own
// file in sections/) as one line at the end, and never reorders the rest.
export const KIT_GALLERY: readonly GallerySection[] = [
  { id: "menu", title: "Menu", Section: MenuSection },
  { id: "sheet", title: "Sheet", Section: SheetSection },
  { id: "popover", title: "Popover", Section: PopoverSection },
  { id: "confirm-dialog", title: "ConfirmDialog", Section: ConfirmDialogSection },
  { id: "field", title: "Field", Section: FieldSection },
  { id: "choice-group", title: "ChoiceGroup", Section: ChoiceGroupSection },
  { id: "chip-group", title: "ChipGroup", Section: ChipGroupSection },
  { id: "chip-list", title: "ChipList", Section: ChipListSection },
  { id: "icon-button", title: "IconButton", Section: IconButtonSection },
  { id: "back-link", title: "BackLink", Section: BackLinkSection },
  { id: "page-header", title: "PageHeader", Section: PageHeaderSection },
  { id: "tab-nav", title: "TabNav", Section: TabNavSection },
  { id: "combo-box", title: "ComboBox", Section: ComboBoxSection },
  { id: "toast", title: "Toast", Section: ToastSection },
  { id: "tooltip", title: "Tooltip", Section: TooltipSection },
  { id: "button", title: "Button", Section: ButtonSection },
  { id: "form-footer", title: "FormFooter", Section: FormFooterSection },
  { id: "message", title: "Message", Section: MessageSection },
  { id: "notice", title: "Notice", Section: NoticeSection },
  { id: "empty-state", title: "EmptyState", Section: EmptyStateSection },
  { id: "loading", title: "Loading and Skeleton", Section: LoadingSection },
  { id: "badge", title: "Badge", Section: BadgeSection },
  { id: "page", title: "Page", Section: PageSection },
  { id: "tokens", title: "Tokens and the heading scale", Section: TokensSection },
  { id: "card", title: "Card", Section: CardSection },
  { id: "list", title: "List and ListRow", Section: ListSection },
  { id: "check-field", title: "CheckField", Section: CheckFieldSection },
  { id: "toggle-field", title: "ToggleField", Section: ToggleFieldSection },
  { id: "slider-field", title: "SliderField", Section: SliderFieldSection },
  { id: "section", title: "Section (a banded Page)", Section: SectionBandsSection },
  { id: "type", title: "Type", Section: TypeSection },
  { id: "choice-dialog", title: "ChoiceDialog", Section: ChoiceDialogSection },
  { id: "motion", title: "Motion", Section: MotionSection },
  { id: "icon-chip", title: "IconChip and the accents", Section: IconChipSection },
  { id: "form-tabs", title: "FormTabs", Section: FormTabsSection },
  { id: "scroll-fade", title: "ScrollFade", Section: ScrollFadeSection },
  { id: "form-row", title: "FormRow", Section: FormRowSection },
  { id: "help", title: "Help", Section: HelpSection },
  { id: "day-field", title: "DayField", Section: DayFieldSection },
  { id: "logo", title: "Logo and LogoTile", Section: LogoSection },
  { id: "date-time-field", title: "DateTimeField", Section: DateTimeFieldSection },
  { id: "time-select", title: "TimeSelect", Section: TimeSelectSection },
];
