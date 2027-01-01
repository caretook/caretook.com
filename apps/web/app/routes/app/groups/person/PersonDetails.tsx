import type { SharedField } from "@caretook/data/schema";
import type { MemberDetailRow } from "~/lib/care-groups/members.sync";
import type { GroupPerson } from "~/lib/providers/peopleList";
import type { LocalProvider } from "~/lib/providers/providers.sync";
import type { ContactDifference } from "../settings/members/ContactNotice";

import { common, members, profilePages, providerParts, providers } from "@caretook/data/i18n";
import { Pencil } from "lucide-react";
import { Link } from "react-router";
import { Fact, Facts } from "~/components/facts";
import { memberContact } from "~/components/providers";
import { Button, LINK, Section, TEXT_CAP } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useGroup } from "~/lib/app-shell/group";
import { roleName } from "~/lib/care-groups/roleText";
import { useFormat } from "~/lib/i18n/useFormat";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { allActions } from "~/lib/providers/contactActions";
import { savedNames } from "~/lib/providers/peopleList";
import { saysRelationship } from "~/lib/providers/providerText";
import { useEmergencyPlace } from "../provider/useEmergencyPlace";
import { WorksAt } from "../provider/ProviderDetails";
import { PhoneFact, Reach } from "../provider/Reach";
import { ContactNotice } from "../settings/members/ContactNotice";
import { shortDate } from "../settings/members/invites";

/**
 * A member's facts, as a contact's (`ProviderDetails`): their role and since
 * when, what the group saved of them, and what it sees of how to reach them.
 * Your own say, under each, where your account's differs, and lead to choosing
 * what this group sees. `onEdit`: whoever may edit them, online.
 */
export function PersonDetails({
  person,
  row,
  contacts,
  differences,
  onEdit,
}: {
  person: GroupPerson<LocalProvider>;
  row: MemberDetailRow;
  contacts: readonly LocalProvider[];
  /** Yours only: the details someone else set that differ from your account's. */
  differences: ContactDifference[];
  onEdit: (() => void) | null;
}) {
  const t = useText(providers);
  const tMembers = useText(members);
  const parts = useText(providerParts);
  const shared = useText(common);
  const profile = useText(profilePages);
  const words = useWords();
  const format = useFormat();
  const { id: groupId, userId } = useGroup();
  const place = useEmergencyPlace({ id: person.id, groupId, memberId: person.id });
  const contact = memberContact(person);
  const { phones, email, address } = contact;
  const saved = savedNames(groupId, person);
  const reach = (kind: "email" | "map") => allActions(contact, words).filter((each) => each.kind === kind);
  const notice = (field: SharedField) => {
    const mine = differences.filter((each) => each.field === field);
    return mine.length > 0 && <ContactNotice userId={userId} differences={mine} />;
  };
  return (
    <Section title={t("details.title")} id="details">
      <Facts data-person-details="">
        <Fact label={tMembers("roleField")} data-detail="role">
          {roleName(row.role, words)}
        </Fact>
        {row.created_at && (
          <Fact label={t("member.since")} data-detail="since">
            {shortDate(row.created_at, format.locale, words)}
          </Fact>
        )}
        {saved.length > 0 && (
          <Fact label={t("member.savedAs")} wide data-detail="savedAs">
            <span className={`block font-medium ${TEXT_CAP}`}>{saved.join(", ")}</span>
          </Fact>
        )}
        {contacts.map(
          ({ id, type, specialty }) =>
            specialty &&
            !saysRelationship(type) && (
              <Fact key={id} label={parts(`form.specialty.${type}`)} wide data-detail="specialty">
                <span className={`block font-medium ${TEXT_CAP}`}>{specialty}</span>
              </Fact>
            ),
        )}
        <WorksAt groupId={groupId} providerIds={contacts.map(({ id }) => id)} />
        <PhoneFact name={person.name} phones={phones}>
          {notice("phones")}
        </PhoneFact>
        {email && (
          <Fact label={parts("form.email")} wide data-detail="email">
            <Reach actions={reach("email")}>{email}</Reach>
            {notice("email")}
          </Fact>
        )}
        {address && (
          <Fact label={parts("form.address")} wide data-detail="address">
            <Reach actions={reach("map")}>{address}</Reach>
            {notice("address")}
          </Fact>
        )}
        {contacts.map(
          (each) =>
            each.website && (
              <Fact key={each.id} label={parts("form.website")} wide data-detail="website">
                <Reach actions={allActions(each, words).filter(({ kind }) => kind === "website")}>
                  {each.website}
                </Reach>
              </Fact>
            ),
        )}
        {place && (
          <Fact label={profile("emergency.title")} wide data-detail="emergency">
            <span className="font-medium">{profile("emergency.place", place)}</span>
          </Fact>
        )}
      </Facts>
      {(onEdit || person.isSelf) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {onEdit && (
            <Button variant="outlined" size="sm" icon={Pencil} onClick={onEdit} data-edit-details="">
              {shared("actions.edit")}
            </Button>
          )}
          {person.isSelf && (
            <Link to={appUrls.settings("contact")} className={`${LINK} text-sm`} data-choose-shared="">
              {t("member.choose")}
            </Link>
          )}
        </div>
      )}
    </Section>
  );
}
