import type { Route } from "./+types/route";
import type { ActionResult } from "~/lib/core/api";
import type { CarePeriodRow } from "~/lib/care-periods/carePeriods.sync";
import type { ProviderRow } from "~/lib/providers/providers.sync";

import { useMemo, useState } from "react";
import { EditorAvatars, LiveNotesEditor } from "~/components/notes";
import { PageBack } from "~/components/shell";
import { Message, Notice, Page, Section, useLostFocus } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { pageTitle } from "~/lib/app-shell/pageTitle";
import { textOf } from "~/lib/i18n/text";
import { useLanguage, useText } from "~/lib/i18n/useText";
import { carePeriods } from "@caretook/data/i18n";
import { periodTitle } from "~/lib/care-periods/periodDisplay";
import { sessionContext } from "~/lib/auth/session";
import { getSync, useLiveQuery } from "~/lib/sync";
import { carePeriodsQuery, toPeriodSpans } from "~/lib/care-periods/carePeriods.sync";
import { deletePeriod } from "~/lib/care-periods/deletePeriod";
import { useNow } from "~/lib/live-notes/editors.sync";
import { usePlaceChoices } from "~/lib/care-periods/placeChoices";
import { providerQuery, toProvider } from "~/lib/providers/providers.sync";
import { useMentionProviders } from "~/lib/providers/mentionProviders.sync";
import { EntryFiles } from "../entry/EntryFiles";
import { useRecordPhoto } from "../entry/useAddPhoto";
import { loadPeriod } from "./loadPeriod";
import { PeriodActions } from "./PeriodActions";
import { PeriodDates } from "./PeriodDates";
import { PeriodHeader } from "./PeriodHeader";
import { PeriodNeighbours } from "./PeriodNeighbours";
import { PeriodPlace } from "./PeriodPlace";
import { useCarePeriodNotes } from "./useCarePeriodNotes";
import { DELETE_INTENT, useDeletePeriod } from "./useDeletePeriod";
import { neighbours } from "@caretook/data/domain";

// Shared by web + native. A care period's page: where care was, from when to
// when and for how long, the place with its contact actions, the periods
// before and after, and the period's shared live notes (discharge
// instructions, visiting hours). All local and live, like the medication
// page; the notes are the period's document (its id is the period's),
// created on the first real change.

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: pageTitle(loaderData && periodTitle(loaderData.period)) }];
}

export async function clientLoader({ params, context }: Route.ClientLoaderArgs) {
  getGroup(context);
  const { db } = context.get(sessionContext);
  return loadPeriod(db, params.groupId, params.periodId);
}

/** Delete (soft), at once with Undo: a local write; the period before it runs on, and PowerSync uploads it. */
export async function clientAction({
  request,
  params,
  context,
}: Route.ClientActionArgs): Promise<ActionResult> {
  getGroup(context);
  const { db } = context.get(sessionContext);
  const form = await request.formData();
  if (form.get("intent") !== DELETE_INTENT)
    return { ok: false, error: textOf(carePeriods)("page.nothingToDo"), issues: [] };
  return deletePeriod(db, params.periodId);
}

export { shouldRevalidate } from "~/lib/core/revalidate";

export default function Period(props: Route.ComponentProps) {
  // Another period is another page (and another document): start fresh.
  return <PeriodPage key={props.loaderData.period.id} {...props} />;
}

function PeriodPage({ loaderData, params }: Route.ComponentProps) {
  const { groupId, periodId } = params;
  const t = useText(carePeriods);
  const language = useLanguage();
  // Live: a role changed on another device shows without a reload.
  const group = useGroup();
  const { canWrite } = group;
  const timeZone = group.recipient?.timeZone ?? "UTC";
  // Read once: after sign-out closes the database, this page may render once more before it goes.
  const [db] = useState(getSync);
  const listUrl = appUrls.periods(groupId);
  // Once a minute, so "day N" and the length turn over at midnight.
  const tick = useNow(60_000);
  const now = useMemo(() => new Date(tick), [tick]);

  // The track, live: other members' edits move this period's end and its neighbours.
  const track = carePeriodsQuery(groupId);
  const trackRows = useLiveQuery<CarePeriodRow>(track.sql, track.params, loaderData.trackRows);
  const { span, previous, next } = useMemo(() => {
    const spans = toPeriodSpans(trackRows);
    return { span: spans.find((s) => s.period.id === periodId) ?? null, ...neighbours(spans, periodId) };
  }, [trackRows, periodId]);
  // Gone from the track: deleted, here or on another device.
  const deleted = !span;
  // Deleted by someone else: focus that was on what goes with it goes to the notice.
  const deletedNotice = useLostFocus(deleted);
  const period = span?.period ?? loaderData.period;

  const placeQuery = providerQuery(period.placeProviderId ?? "");
  const placeRows = useLiveQuery<ProviderRow>(placeQuery.sql, placeQuery.params, loaderData.placeRows);
  const place =
    period.placeProviderId && placeRows[0]?.id === period.placeProviderId ? toProvider(placeRows[0]) : null;

  const providers = usePlaceChoices(groupId, loaderData.neighbourPlaceRows);
  const neighbourPlaces = useMemo(() => new Map(providers.map((p) => [p.id, p])), [providers]);

  const { ensureSaved, saveError } = useCarePeriodNotes(periodId, loaderData.hasDocument);
  const photo = useRecordPhoto("carePeriod", periodId, canWrite);
  // The group's providers, for mentions in the notes (chips only: nothing links here).
  const mentionProviders = useMentionProviders(groupId);
  const title = periodTitle(period, language);
  const { remove, removeError } = useDeletePeriod(listUrl);

  return (
    <Page bands width="frame" data-period-page={period.id}>
      <Section>
        <PageBack to={listUrl} label={t("title")} />

        <PeriodHeader
          period={period}
          current={!!span && span.endsAt === null}
          editors={!deleted && <EditorAvatars documentId={periodId} groupId={groupId} viewerId={db.userId} />}
          actions={
            canWrite &&
            !deleted && (
              <PeriodActions
                groupId={groupId}
                periodId={periodId}
                title={title}
                onDelete={remove}
                error={removeError}
              />
            )
          }
        />
      </Section>

      {deleted ? (
        <Section>
          <Notice
            ref={deletedNotice}
            tone="error"
            action={{ label: t("page.back"), to: listUrl }}
            data-period-deleted=""
          >
            {t("page.deleted")}
          </Notice>
        </Section>
      ) : (
        <>
          <PeriodDates span={span} next={next} timeZone={timeZone} now={now} />

          <PeriodPlace groupId={groupId} place={place} detail={period.placeDetail} />

          <Section
            title={t("page.notes")}
            id="notes"
            description={canWrite ? t("page.notesHint") : t("page.notesHintViewer")}
          >
            {saveError && <Message tone="error">{saveError}</Message>}
            <LiveNotesEditor
              key={periodId}
              label={t("page.notesLabel", { period: title })}
              db={db}
              documentId={periodId}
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

          <PeriodNeighbours
            groupId={groupId}
            previous={previous}
            next={next}
            places={neighbourPlaces}
            timeZone={timeZone}
            now={now}
          />
        </>
      )}
    </Page>
  );
}
