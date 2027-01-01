import type { Route } from "./+types/route";
import type { LocalProvider, PlanOwner, ProviderRow } from "~/lib/providers/providers.sync";

import { canEditMemberDetails } from "@caretook/data/domain";
import { members as membersText, providers } from "@caretook/data/i18n";
import { isGroupRoleName, isManagerRole } from "@caretook/data/permissions";
import { useCallback, useEffect, useMemo, useState } from "react";
import { redirect, useRevalidator } from "react-router";
import { MemberAvatar } from "~/components/members";
import { EditorAvatars } from "~/components/notes";
import { QuickTags } from "~/components/tags";
import { AssignedTodos, LinkedTodos } from "~/components/todos";
import { PageBack } from "~/components/shell";
import { DetailHeader, Message, Notice, Page, Section, useLostFocus } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { pageTitle } from "~/lib/app-shell/pageTitle";
import { sessionContext } from "~/lib/auth/session";
import { waitForMembershipGone } from "~/lib/care-groups/members.sync";
import { unknownAction } from "../settings/api";
import { formString } from "~/lib/core/form";
import { useRecordView } from "~/lib/core/recentlyViewed";
import { useText } from "~/lib/i18n/useText";
import {
  ensureMemberContact,
  linkedContactsQuery,
  planMemberContact,
  toProviders,
} from "~/lib/providers/providers.sync";
import { savedByGroup } from "~/lib/providers/peopleList";
import { useGroupPeople, useMemberRows } from "~/lib/providers/useGroupPeople";
import { getSync, useLiveQuery } from "~/lib/sync";
import { useOnline } from "~/lib/sync/useOnline";
import { LinkedEntries } from "../provider/LinkedEntries";
import { ProviderConditions } from "../provider/ProviderConditions";
import { ProviderMedications } from "../provider/ProviderMedications";
import { ProviderVisitPrep } from "../provider/ProviderVisitPrep";
import { memberAccess } from "../settings/groupSettings";
import { memberAction } from "../settings/members/memberActions";
import { EditMemberDetails } from "../settings/members/MemberDetailsForm";
import { useRemoveMember } from "../settings/members/useRemoveMember";
import { loadPerson, mainContactId } from "./loadPerson";
import { PersonActions } from "./PersonActions";
import { PersonDetails } from "./PersonDetails";
import { OtherNotes, PersonNotes } from "./PersonNotes";
import { useDifferences } from "./useDifferences";
import { usePersonTags } from "./usePersonTags";

// Shared by web + native. A member's page: a contact's page for someone in
// the group, with their role, what the group sees of them, and everything
// given or linked to them or to the saved contacts linked to them. All local
// but the changes to a member (`memberAction`: online only) and, on yours,
// what differs from your account, asked once the page is up. A member nobody saved gets a contact of
// their own at the first note, file or tag (`ensureMemberContact`).

export function meta({ loaderData, params }: Route.MetaArgs) {
  const row = loaderData?.memberRows.find((m) => m.user_id === params.userId);
  return [{ title: pageTitle(row?.name ?? undefined) }];
}

export async function clientLoader({ params, context }: Route.ClientLoaderArgs) {
  getGroup(context);
  const { db } = context.get(sessionContext);
  const { groupId, userId } = params;
  return loadPerson(db, groupId, userId);
}

/** Their role and details, your answer to a difference, removing them or leaving, as on the Members page. */
export async function clientAction({ request, params, context }: Route.ClientActionArgs) {
  const { groupId, userId } = params;
  const { db } = context.get(sessionContext);
  const form = await request.formData();
  const intent = formString(form, "intent");
  const done = await memberAction(intent, form, groupId, db);
  if (intent === "removeMember" && done && "ok" in done && done.ok) {
    // They have no page here now: the list, once it no longer has them.
    await waitForMembershipGone(db, { groupId, userId }, 5_000);
    throw redirect(appUrls.providers(groupId));
  }
  return done ?? { ok: false as const, error: unknownAction(), issues: [] };
}

export { shouldRevalidate } from "../settings/api";

export default function Person(props: Route.ComponentProps) {
  // Another person is another page (and other documents): start fresh.
  return <PersonPage key={props.params.userId} {...props} />;
}

function PersonPage({ loaderData, params }: Route.ComponentProps) {
  const { groupId, userId: personId } = params;
  const t = useText(providers);
  const tMembers = useText(membersText);
  const group = useGroup();
  const { canWrite, role, userId } = group;
  const online = useOnline();
  const [db] = useState(getSync);
  const [editing, setEditing] = useState(false);

  const query = linkedContactsQuery(groupId, personId);
  const contactRows = useLiveQuery<ProviderRow>(query.sql, query.params, loaderData.contactRows);
  const contacts = useMemo(() => toProviders(contactRows), [contactRows]);
  const differences = useDifferences(groupId, online && personId === userId ? userId : null, loaderData);
  const memberRows = useMemberRows(groupId, loaderData.memberRows);
  const people = useGroupPeople<LocalProvider>(groupId, loaderData.memberRows, contacts);
  const row = memberRows.find((m) => m.user_id === personId);
  const person = people.find(({ id }) => id === personId);
  const gone = !row || !person;
  // Removed by someone else: focus that was on what goes with it goes to the notice.
  const goneNotice = useLostFocus(gone);

  const mainId = mainContactId(groupId, personId, contacts);
  const main = contacts.find(({ id }) => id === mainId);
  const contactIds = useMemo(() => contacts.map(({ id }) => id), [contacts]);
  // A contact linked while this was open: its notes are read before its editor opens.
  const { revalidate } = useRevalidator();
  const unread = [mainId, ...contactIds].some((id) => !loaderData.notes.has(id));
  useEffect(() => {
    if (unread) void revalidate();
  }, [unread, revalidate]);

  const [ownerError, setOwnerError] = useState<string | null>(null);
  const isAppMade = mainId === mainContactId(groupId, personId, []);
  const planOwner = useCallback<PlanOwner>(
    async () => (isAppMade ? planMemberContact(getSync(), { groupId, userId: personId }) : null),
    [groupId, personId, isAppMade],
  );
  const ensureOwner = useCallback(async () => {
    if (!isAppMade) return true;
    const made = await ensureMemberContact(getSync(), { groupId, userId: personId });
    setOwnerError(made.ok ? null : made.error);
    return made.ok;
  }, [groupId, personId, isAppMade]);

  const name = person?.name ?? "";
  const tags = usePersonTags({ name, contacts, mainId, planOwner });
  const remover = useRemoveMember(userId);
  // Recently viewed (B-947) is of saved contacts: the todo link box suggests one, and it opens this page.
  useRecordView(userId, "provider", gone ? null : (main?.id ?? null));

  const directoryUrl = appUrls.providers(groupId);
  if (gone)
    return (
      <Page bands width="frame">
        <Section>
          <PageBack to={directoryUrl} label={t("title")} />
          <Notice ref={goneNotice} tone="error" action={{ label: t("page.back"), to: directoryUrl }}>
            {t("member.gone")}
          </Notice>
        </Section>
      </Page>
    );

  const { isSelf } = person;
  const mayEdit =
    online &&
    isGroupRoleName(role) &&
    canEditMemberDetails(role, isSelf, isGroupRoleName(row.role) ? row.role : null);
  const access = online ? memberAccess({ actorRole: role, memberRole: row.role, isSelf }) : null;
  const onEdit = mayEdit ? () => setEditing(true) : null;
  const mainNotes = loaderData.notes.get(mainId);
  // The others' notes and files, where there are any, under the name each was saved as.
  const others = contacts.filter(({ id }) => id !== mainId && loaderData.notes.has(id));
  const saved = new Set(savedByGroup(groupId, { id: personId, contacts }));

  return (
    <Page bands width="frame">
      <Section>
        <PageBack to={directoryUrl} label={t("title")} />
        <DetailHeader
          media={<MemberAvatar userId={personId} name={row.name} image={person.image} size="lg" />}
          title={name}
          titleProps={{ "data-provider-name": "" }}
          badges={isSelf && <span className="text-muted">{tMembers("you")}</span>}
          details={
            <>
              {person.about}
              {tags.tags.length > 0 && (
                <QuickTags
                  target="provider"
                  recordId={mainId}
                  label={name}
                  createdBy=""
                  max={null}
                  tags={tags.tags}
                  readOnly
                  className="mt-1"
                />
              )}
            </>
          }
          editors={<EditorAvatars documentId={mainId} groupId={groupId} viewerId={db.userId} />}
          actions={
            <PersonActions
              person={person}
              contacts={contacts}
              onEdit={onEdit}
              manageTags={tags.item}
              access={access}
              removing={remover.busy}
              onRemove={() => remover.ask({ userId: personId, name, isSelf })}
            />
          }
        />
        {tags.sheet}
        {online && remover.dialog}
        {remover.busy && <Message>{isSelf ? tMembers("list.leaving") : tMembers("list.removing")}</Message>}
        {remover.error && <Message tone="error">{remover.error}</Message>}
        {editing && mayEdit && (
          <EditMemberDetails
            member={row}
            name={name}
            userId={userId}
            isSelf={isSelf}
            recipientName={group.recipient?.displayName || tMembers("fallbackRecipient")}
            roles={access?.roles ?? []}
            manages={isManagerRole(role)}
            status={undefined}
            onClose={() => setEditing(false)}
          />
        )}
      </Section>

      <PersonDetails
        person={person}
        row={row}
        contacts={contacts}
        differences={differences}
        onEdit={onEdit}
      />

      <AssignedTodos name={name} contactIds={contactIds} userId={personId} />

      {ownerError && (
        <Section>
          <Message tone="error">{ownerError}</Message>
        </Section>
      )}
      {mainNotes && (
        <PersonNotes
          key={mainId}
          contactId={mainId}
          name={name}
          start={mainNotes}
          planOwner={planOwner}
          ensureOwner={ensureOwner}
        />
      )}
      {others.map((contact) => (
        <OtherNotes
          key={contact.id}
          contactId={contact.id}
          name={name}
          of={saved.has(contact) ? contact.name : name}
          start={loaderData.notes.get(contact.id)!}
        />
      ))}

      {contactIds[0] && (
        <>
          {canWrite && (
            <ProviderVisitPrep groupId={groupId} providerIds={contactIds} providerName={name} onlyNext />
          )}
          <LinkedTodos link={{ providerId: contactIds[0], also: contactIds.slice(1) }} band absentWhenEmpty />
          <LinkedEntries groupId={groupId} providerIds={contactIds} absentWhenEmpty />
          <ProviderMedications groupId={groupId} providerIds={contactIds} />
          <ProviderConditions groupId={groupId} providerIds={contactIds} />
        </>
      )}
    </Page>
  );
}
