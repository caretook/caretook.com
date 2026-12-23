import type { ReactNode } from "react";
import type { GroupPerson } from "~/lib/providers/peopleList";

import { members } from "@caretook/data/i18n";
import { ContactActions } from "./ContactActions";
import { ContactName, ContactRow } from "./ContactRow";
import { ProviderRowContact } from "./ProviderRowContact";
import { MemberAvatar } from "~/components/members";
import { QuickTags } from "~/components/tags";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { listActions } from "~/lib/providers/contactActions";
import { ROW_CHIPS } from "~/lib/tags/tagPicker";

type DataHooks = { [attr: `data-${string}`]: string | undefined };

/** How to reach a member: only what the group sees of them. */
export const memberContact = ({ name, share }: Pick<GroupPerson, "name" | "share">) => ({
  name,
  phones: share.phones ?? [],
  email: share.email,
  address: share.address,
});

/**
 * A member among the contacts, drawn as they are (`ContactRow`): their own
 * picture and name, "(you)" on yours, their role and how they're related as
 * the quiet word, the tags of the contacts linked to them, and Call when the
 * group sees a number. It opens their page, or a read-only sheet (`open`,
 * the easy roles).
 */
export function MemberRow({
  person,
  look,
  tags = [],
  title,
  details,
  open,
  children,
  ...data
}: {
  person: GroupPerson;
  look: "full" | "condensed";
  /** Their contacts' tags (`tagsOfPerson`). */
  tags?: readonly { id: string; name: string; color?: string | null }[];
  /** The name as shown (search's, marked). */
  title?: ReactNode;
  /** Full's line under the name in place of the role (search's, marked). */
  details?: ReactNode;
  open?: () => void;
  /** Full's extra lines under the contact line (search's notes snippet). */
  children?: ReactNode;
} & DataHooks) {
  const t = useText(members);
  const words = useWords();
  const { id: groupId } = useGroup();
  const contact = memberContact(person);
  const condensed = look === "condensed";
  const [first] = person.contacts;
  return (
    <ContactRow
      look={look}
      mark={
        <MemberAvatar
          userId={person.id}
          name={person.name}
          image={person.image}
          size={condensed ? "md" : "lg"}
        />
      }
      name={
        <>
          <ContactName to={open ? undefined : appUrls.memberPage(groupId, person.id)} open={open}>
            {title ?? person.name}
          </ContactName>
          {person.isSelf && <span className="text-muted shrink-0">{t("you")}</span>}
        </>
      }
      quiet={person.about}
      details={details ?? person.about}
      tags={
        first &&
        tags.length > 0 && (
          <QuickTags
            target="provider"
            recordId={first.id}
            label={person.name}
            createdBy=""
            max={ROW_CHIPS}
            tags={tags}
            readOnly
            className={condensed ? "min-w-0" : "mt-0.5"}
          />
        )
      }
      actions={condensed && <ContactActions actions={listActions(contact, { place: false }, words)} />}
      data-member-row={person.id}
      {...data}
    >
      <ProviderRowContact provider={contact} past={false} />
      {children}
    </ContactRow>
  );
}
