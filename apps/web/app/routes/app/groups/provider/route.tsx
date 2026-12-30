import type { Route } from "./+types/route";
import type { ProviderRow } from "~/lib/providers/providers.sync";

import { providers } from "@caretook/data/i18n";
import { canTagRecord, isPlaceType } from "@caretook/data/schema";
import { useMemo, useState } from "react";
import { Navigate, redirect } from "react-router";
import { EditorAvatars, LiveNotesEditor } from "~/components/notes";
import { QuickTags, useRecordTags } from "~/components/tags";
import { AssignedTodos, LinkedTodos } from "~/components/todos";
import { PageBack } from "~/components/shell";
import { Message, Notice, Page, Section, useLostFocus } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { pageTitle } from "~/lib/app-shell/pageTitle";
import { useText } from "~/lib/i18n/useText";
import { useRecordView } from "~/lib/core/recentlyViewed";
import { sessionContext } from "~/lib/auth/session";
import { getSync, useLiveQuery } from "~/lib/sync";
import { mayEditContact } from "~/lib/providers/contactAccess";
import { providerQuery, toProvider } from "~/lib/providers/providers.sync";
import { useMentionProviders } from "~/lib/providers/mentionProviders.sync";
import { InviteContact } from "./InviteContact";
import { LinkedEntries } from "./LinkedEntries";
import { formString } from "~/lib/core/form";
import { unknownAction } from "../settings/api";
import { inviteAction, isInviteIntent } from "../settings/members/inviteApi";
import { isLinkIntent, linkAction } from "../settings/members/linkApi";
import { EntryFiles } from "../entry/EntryFiles";
import { useRecordPhoto } from "../entry/useAddPhoto";
import { loadProvider } from "./loadProvider";
import { PeopleHere } from "./PeopleHere";
import { ProviderActions } from "./ProviderActions";
import { ProviderConditions } from "./ProviderConditions";
import { ProviderDetails } from "./ProviderDetails";
import { ProviderHeader } from "./ProviderHeader";
import { ProviderMedications } from "./ProviderMedications";
import { ProviderVisitPrep } from "./ProviderVisitPrep";
import { useProviderNotes } from "./useProviderNotes";

// Shared by web + native. A provider's page: who they are, every way to
// reach them, and their shared live notes ("park on level 2, ask for
// Rosa"), written by several people at once (Yjs), offline included. All
// local, like the entry page; the notes are the provider's document (its id
// is the provider's), created on the first real change. A contact linked to a
// member opens the member's page (`../person`) in its place.

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: pageTitle(loaderData?.provider.name) }];
}

export async function clientLoader({ params, context }: Route.ClientLoaderArgs) {
  getGroup(context);
  const { db } = context.get(sessionContext);
  const loaded = await loadProvider(db, params.groupId, params.providerId);
  // Someone who is a member has one page, theirs.
  const { memberId } = loaded.provider;
  if (memberId) throw redirect(appUrls.memberPage(params.groupId, memberId));
  return loaded;
}

/** Inviting them, by email or by a link, as on the Members page. */
export async function clientAction({ request, params, context }: Route.ClientActionArgs) {
  const { groupId } = params;
  const { role } = getGroup(context);
  const form = await request.formData();
  const intent = formString(form, "intent");
  if (isInviteIntent(intent)) return inviteAction(intent, form, groupId, role);
  if (isLinkIntent(intent)) return linkAction(intent, form, groupId, role);
  return { ok: false as const, error: unknownAction(), issues: [] };
}

export { shouldRevalidate } from "~/lib/core/revalidate";

export default function Provider(props: Route.ComponentProps) {
  // Another provider is another page (and another document): start fresh.
  return <ProviderPage key={props.loaderData.provider.id} {...props} />;
}

function ProviderPage({ loaderData, params }: Route.ComponentProps) {
  const { groupId, providerId } = params;
  const t = useText(providers);
  // Live: a role changed on another device shows without a reload.
  const { canWrite, displayName, role, userId } = useGroup();
  const [copyStatus, setCopyStatus] = useState("");
  // Read once: after sign-out closes the database, this page may render once more before it goes.
  const [db] = useState(getSync);

  // The provider, live: other members' edits, and deletion.
  const query = providerQuery(providerId);
  const rows = useLiveQuery<ProviderRow>(query.sql, query.params, loaderData.providerRows);
  const live = rows[0] ? toProvider(rows[0]) : null;
  const provider = live ?? loaderData.provider;
  const canEdit = mayEditContact(role, userId, provider);
  // Back to the tab they're on.
  const directoryUrl = appUrls.providers(groupId, { tab: isPlaceType(provider.type) ? "places" : "" });
  const deleted = !live || !!live.deletedAt || live.groupId !== groupId;
  // Deleted by someone else: focus that was on what goes with it goes to the notice.
  const deletedNotice = useLostFocus(deleted);
  // Recently viewed (B-947): the todo link box suggests it.
  useRecordView(userId, "provider", deleted ? null : providerId);
  // Tags: plain chips for every role; Manage tags in the ⋯ for whoever may tag it.
  const tags = useRecordTags("provider", providerId);
  const mayTag =
    !deleted && canTagRecord(role, { target: "provider", createdBy: provider.createdBy }, userId);

  const { ensureSaved, saveError } = useProviderNotes(providerId, loaderData.hasDocument);
  const photo = useRecordPhoto("provider", providerId, canWrite);
  // The group's providers, for mentions in the notes (chips only: nothing links here).
  const mentionProviders = useMentionProviders(groupId);

  const providerIds = useMemo(() => [providerId], [providerId]);

  // Linked while it was open.
  if (live?.memberId && !deleted) return <Navigate to={appUrls.memberPage(groupId, live.memberId)} replace />;

  return (
    <Page bands width="frame">
      <Section>
        <PageBack to={directoryUrl} label={t("title")} />

        <ProviderHeader
          provider={provider}
          tags={
            !deleted &&
            tags.length > 0 && (
              <QuickTags
                target="provider"
                recordId={providerId}
                label={provider.name}
                createdBy={provider.createdBy}
                max={null}
                tags={tags}
                readOnly
                className="mt-1"
              />
            )
          }
          editors={
            !deleted && <EditorAvatars documentId={providerId} groupId={groupId} viewerId={db.userId} />
          }
          actions={
            (canWrite || mayTag) &&
            !deleted && (
              <div className="flex items-center gap-1">
                <InviteContact provider={provider} />
                <ProviderActions
                  provider={provider}
                  canEdit={canEdit}
                  groupName={displayName}
                  onCopied={setCopyStatus}
                />
              </div>
            )
          }
        />

        <Message data-copy-status="">{copyStatus}</Message>
      </Section>

      {deleted ? (
        <Section>
          <Notice ref={deletedNotice} tone="error" action={{ label: t("page.back"), to: directoryUrl }}>
            {t("page.deleted")}
          </Notice>
        </Section>
      ) : (
        <>
          <ProviderDetails provider={provider} canEdit={canEdit} />

          {isPlaceType(provider.type) ? (
            <PeopleHere place={provider} canWrite={canWrite} />
          ) : (
            <AssignedTodos name={provider.name} contactIds={providerIds} />
          )}

          {canWrite && (
            <ProviderVisitPrep groupId={groupId} providerIds={providerIds} providerName={provider.name} />
          )}

          <Section
            title={t("page.notes")}
            id="notes"
            description={canWrite ? t("page.notesHint") : t("page.notesHintViewer")}
          >
            {saveError && <Message tone="error">{saveError}</Message>}
            <LiveNotesEditor
              key={providerId}
              label={t("page.notesLabel", { name: provider.name })}
              db={db}
              documentId={providerId}
              groupId={groupId}
              canWrite={canWrite}
              initial={loaderData.initial}
              ensureSaved={ensureSaved}
              providers={mentionProviders}
              owner={photo.owner}
              onAddPhoto={photo.onAddPhoto}
            />
            {photo.input && <input {...photo.input} />}
            <EntryFiles owner={photo.owner} canAdd={canWrite} look="flush" />
          </Section>

          <LinkedTodos link={{ providerId }} band />

          <LinkedEntries groupId={groupId} providerIds={providerIds} />

          <ProviderMedications groupId={groupId} providerIds={providerIds} />

          <ProviderConditions groupId={groupId} providerIds={providerIds} />
        </>
      )}
    </Page>
  );
}
