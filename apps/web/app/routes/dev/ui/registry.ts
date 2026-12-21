import type { GallerySection } from "@caretook/ui/gallery";

import { KIT_GALLERY } from "@caretook/ui/gallery";
import { AvatarStackSection } from "./sections/AvatarStackSection";
import { DateTimeFieldSection } from "./sections/DateTimeFieldSection";
import { HighlightSection } from "./sections/HighlightSection";
import { UserAvatarSection } from "./sections/UserAvatarSection";
import { ViaTagSection } from "./sections/ViaTagSection";
import { DetailHeaderSection } from "./sections/DetailHeaderSection";
import { TimeSelectSection } from "./sections/TimeSelectSection";
import { PageLoadingSection } from "./sections/PageLoadingSection";
import { SwatchSection } from "./sections/SwatchSection";

// The app's own gallery sections, after the kit's (`KIT_GALLERY`): its avatars,
// via tag, highlight, time picker, date-time field and page loader, and the
// kit's detail header and swatches shown with the app's avatars. Append-only.
export const APP_GALLERY: readonly GallerySection[] = [
  { id: "user-avatar", title: "UserAvatar", Section: UserAvatarSection },
  { id: "avatar-stack", title: "AvatarStack", Section: AvatarStackSection },
  { id: "via-tag", title: "ViaTag", Section: ViaTagSection },
  { id: "highlight", title: "Highlight", Section: HighlightSection },
  { id: "date-time-field", title: "DateTimeField", Section: DateTimeFieldSection },
  { id: "detail-header", title: "DetailHeader", Section: DetailHeaderSection },
  { id: "time-select", title: "TimeSelect", Section: TimeSelectSection },
  { id: "page-loading", title: "PageLoading", Section: PageLoadingSection },
  { id: "swatch", title: "Swatch and SwatchGroup", Section: SwatchSection },
];

/** Every section on /dev/ui, in page order. */
export const GALLERY: readonly GallerySection[] = [...KIT_GALLERY, ...APP_GALLERY];
