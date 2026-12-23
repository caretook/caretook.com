import type { EmergencyRef } from "@caretook/data/schema";
import type { LocalProvider } from "~/lib/providers/providers.sync";
import type { MenuEntry } from "~/components/ui";

import { canManageEmergencyContacts } from "@caretook/data/domain";
import { profilePages } from "@caretook/data/i18n";
import { emergencyRefKey, isPersonType } from "@caretook/data/schema";
import { PhoneCall, PhoneOff } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { toast } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useGroup } from "~/lib/app-shell/group";
import { loadMemberDetailRows } from "~/lib/care-groups/members.sync";
import { useText } from "~/lib/i18n/useText";
import { useEmergencyRefs } from "~/lib/profiles/emergencyContacts.sync";
import { setOnEmergencyList } from "~/lib/profiles/emergencySave";
import { parsePhones } from "~/lib/profiles/phones";
import { failedSaveText } from "~/lib/profiles/profileSave";
import { PROFILE_SHEET_STATE } from "~/lib/profiles/profileSheetLink";
import { getSync } from "~/lib/sync";
import { useOnline } from "~/lib/sync/useOnline";

/** Someone who may be on the list: a saved person, or a member with or without one (`memberId`; `id` is then their account's). */
export type EmergencyPerson = Pick<LocalProvider, "id" | "groupId" | "name" | "memberId" | "type" | "phones">;

/** Who they are on the emergency list: the member they're linked to, else themselves. */
const listedAs = ({ id, memberId }: Pick<EmergencyPerson, "id" | "memberId">): EmergencyRef =>
  memberId ? { kind: "member", userId: memberId } : { kind: "contact", contactId: id };

/** Their place on the group's emergency list, live, or null. */
export function useEmergencyPlace(provider: Pick<EmergencyPerson, "id" | "memberId" | "groupId">) {
  const refs = useEmergencyRefs(provider.groupId);
  const index = refs.findIndex((ref) => emergencyRefKey(ref) === emergencyRefKey(listedAs(provider)));
  return index < 0 ? null : { position: index + 1, total: refs.length };
}

/**
 * The ⋯ menu's "Add to emergency contacts" (last on the list) or "Remove
 * from", saved at once, online, with Undo: an owner's or admin's, for a person.
 * Someone without a phone goes to the emergency sheet, which asks for one.
 */
export function useEmergencyItem(provider: EmergencyPerson): MenuEntry {
  const t = useText(profilePages);
  const { role, userId } = useGroup();
  const online = useOnline();
  const navigate = useNavigate();
  const place = useEmergencyPlace(provider);
  const [saving, setSaving] = useState(false);
  if (!online || !canManageEmergencyContacts(role) || !isPersonType(provider.type)) return null;

  const { id, groupId, name, memberId } = provider;
  const isOn = !place;
  const failed = async (e: unknown) => void toast({ message: await failedSaveText(e, userId) });
  const hasPhone = async () => {
    if (!memberId) return provider.phones.length > 0;
    const members = await loadMemberDetailRows(getSync(), groupId);
    return parsePhones(members.find((m) => m.user_id === memberId)?.share_phones).length > 0;
  };
  const save = async () => {
    setSaving(true);
    try {
      if (isOn && !(await hasPhone())) {
        void navigate(appUrls.addEmergencyContact(groupId, id), { state: PROFILE_SHEET_STATE });
        return;
      }
      const undo = await setOnEmergencyList(
        getSync(),
        { groupId, forUser: userId },
        listedAs(provider),
        isOn,
      );
      toast({
        message: t(isOn ? "emergency.addedNow" : "emergency.removedNow", { name }),
        undo: () => void undo().catch(failed),
        data: { "data-emergency-place": "" },
      });
    } catch (e) {
      await failed(e);
    } finally {
      setSaving(false);
    }
  };
  return {
    id: "emergency",
    label: t(isOn ? "emergency.menuAdd" : "emergency.menuRemove"),
    icon: isOn ? PhoneCall : PhoneOff,
    isDisabled: saving,
    onAction: () => void save(),
  };
}
