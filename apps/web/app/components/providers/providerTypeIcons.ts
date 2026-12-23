import type { ProviderType } from "@caretook/data/schema";
import type { LucideIcon } from "lucide-react";

import {
  Building2,
  Fence,
  HandHeart,
  IdCard,
  MapPin,
  Microscope,
  Pill,
  Smile,
  Stethoscope,
  UserRound,
  UsersRound,
} from "lucide-react";

/** Each provider type's glyph (`ProviderTypeIcon` draws it in its circle). */
export const PROVIDER_TYPE_ICONS: Record<ProviderType, LucideIcon> = {
  clinician: Stethoscope,
  practice: Building2,
  pharmacy: Pill,
  lab: Microscope,
  other: IdCard,
  aide: HandHeart,
  relative: UsersRound,
  friend: Smile,
  neighbor: Fence,
  person: UserRound,
  place: MapPin,
};
