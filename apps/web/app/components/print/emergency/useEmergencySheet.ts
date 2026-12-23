import type { RecipientDetailsRow } from "~/lib/profiles/recipientDetails";
import type { AllergyRows } from "~/lib/medications/allergies.sync";
import type { ConditionRows } from "~/lib/profiles/conditions.sync";
import type { PassRow } from "~/lib/medications/medicationPasses.sync";
import type { HomeAddressRow } from "~/lib/profiles/homeAddress.sync";
import type { SyncDb } from "~/lib/sync";
import type { MedicationRow } from "~/lib/medications/medications.sync";
import type { MemberDetailRow } from "~/lib/care-groups/members.sync";
import type { RecipientProfileRow } from "~/lib/profiles/profile.sync";
import type { EmergencyContactRow } from "~/lib/profiles/emergencyContacts.sync";
import type { ProviderRow } from "~/lib/providers/providers.sync";

import { useMemo, useState } from "react";
import { toRecipientDetails } from "~/lib/profiles/recipientDetails";
import { useLiveQuery } from "~/lib/sync";
import { loadEmergencyContactRows, useEmergencyContacts } from "~/lib/profiles/emergencyContacts.sync";
import { useWords } from "~/lib/i18n/useWords";
import { loadAllergies, useAllergies } from "~/lib/medications/allergies.sync";
import { loadConditions, useConditions } from "~/lib/profiles/conditions.sync";
import { loadSchedulePasses, useSchedulePasses } from "~/lib/medications/medicationPasses.sync";
import { medicationsQuery, toMedications } from "~/lib/medications/medications.sync";
import { loadMemberDetailRows, memberDetailsQuery } from "~/lib/care-groups/members.sync";
import { recipientProfileQuery, toRecipientProfile } from "~/lib/profiles/profile.sync";
import { providersQuery, toProviders } from "~/lib/providers/providers.sync";
import { loadHomeAddressRows, useHomeAddress } from "~/lib/profiles/homeAddress.sync";
import { recipientDetailsQuery } from "~/lib/profiles/recipientDetails.sync";
import { readRows } from "~/lib/timeline/timeline.sync";
import { emergencySheet } from "./emergencyPrintSheet";

// What the emergency sheet is made from, all from the device's copy (so it
// opens and prints offline): the recipient, the writers' details row, the
// members with their emergency places and shared phones, the saved people on the emergency list, the medications
// (with the passes their schedules name), the allergies and the providers. The loader reads them once; live queries keep them
// current, so another member's change shows before it's printed.

export type EmergencySheetRows = {
  profileRows: RecipientProfileRow[];
  detailsRows: RecipientDetailsRow[];
  addressRows: HomeAddressRow[];
  memberRows: MemberDetailRow[];
  contactRows: EmergencyContactRow[];
  medicationRows: MedicationRow[];
  providerRows: ProviderRow[];
  passRows: PassRow[];
  allergyRows: AllergyRows;
  conditionRows: ConditionRows;
};

export async function loadEmergencySheetRows(db: SyncDb, groupId: string): Promise<EmergencySheetRows> {
  const [
    profileRows,
    detailsRows,
    addressRows,
    memberRows,
    contactRows,
    medicationRows,
    providerRows,
    passRows,
    allergyRows,
    conditionRows,
  ] = await Promise.all([
    readRows<RecipientProfileRow>(db, recipientProfileQuery(groupId)),
    readRows<RecipientDetailsRow>(db, recipientDetailsQuery(groupId)),
    loadHomeAddressRows(db, groupId),
    loadMemberDetailRows(db, groupId),
    loadEmergencyContactRows(db, groupId),
    readRows<MedicationRow>(db, medicationsQuery(groupId)),
    readRows<ProviderRow>(db, providersQuery(groupId)),
    loadSchedulePasses(db, groupId),
    loadAllergies(db, groupId),
    loadConditions(db, groupId),
  ]);
  return {
    profileRows,
    detailsRows,
    addressRows,
    memberRows,
    contactRows,
    medicationRows,
    providerRows,
    passRows,
    allergyRows,
    conditionRows,
  };
}

/** The sheet, live from the device. */
export function useEmergencySheet(groupId: string, initial: EmergencySheetRows) {
  // The day printed is the day the page opened.
  const [now] = useState(() => new Date());
  const words = useWords();
  const q = useMemo(
    () => ({
      profile: recipientProfileQuery(groupId),
      details: recipientDetailsQuery(groupId),
      members: memberDetailsQuery(groupId),
      medications: medicationsQuery(groupId),
      providers: providersQuery(groupId),
    }),
    [groupId],
  );
  const profileRows = useLiveQuery<RecipientProfileRow>(q.profile.sql, q.profile.params, initial.profileRows);
  const detailsRows = useLiveQuery<RecipientDetailsRow>(q.details.sql, q.details.params, initial.detailsRows);
  const { text: address } = useHomeAddress(groupId, initial.addressRows);
  const memberRows = useLiveQuery<MemberDetailRow>(q.members.sql, q.members.params, initial.memberRows);
  const contacts = useEmergencyContacts(groupId, initial.contactRows);
  const medicationRows = useLiveQuery<MedicationRow>(
    q.medications.sql,
    q.medications.params,
    initial.medicationRows,
  );
  const providerRows = useLiveQuery<ProviderRow>(q.providers.sql, q.providers.params, initial.providerRows);
  const passes = useSchedulePasses(groupId, initial.passRows);
  const { state: allergies } = useAllergies(groupId, initial.allergyRows);
  const { state: conditions } = useConditions(groupId, initial.conditionRows);

  return useMemo(() => {
    const row = profileRows[0];
    return emergencySheet({
      recipient: row ? toRecipientProfile(row) : null,
      details: toRecipientDetails(detailsRows[0]),
      address,
      members: memberRows,
      contacts,
      medications: toMedications(medicationRows),
      providers: toProviders(providerRows),
      // No recipient, no allergies to list (or to say are unrecorded).
      allergies: row ? allergies : null,
      conditions: row ? conditions : null,
      passes,
      now,
      words,
    });
  }, [
    profileRows,
    detailsRows,
    address,
    memberRows,
    contacts,
    medicationRows,
    providerRows,
    passes,
    allergies,
    conditions,
    now,
    words,
  ]);
}
