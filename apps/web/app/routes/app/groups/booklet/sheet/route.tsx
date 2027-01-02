import type { Route } from "./+types/route";
import type { SheetChoice } from "@caretook/data/schema";
import type { Tick } from "~/lib/booklet/sheetChoice";
import type { ReactNode } from "react";
import type { MemberRow } from "~/lib/timeline/timeline.sync";

import { booklet, frame, labelWords, members as membersWords } from "@caretook/data/i18n";
import { vital } from "@caretook/data/labels/vitals";
import { isManagerRole } from "@caretook/data/permissions";
import { VITAL_TYPES } from "@caretook/data/schema";
import { WifiOff } from "lucide-react";
import { useMemo, useRef } from "react";
import { Navigate, redirect, useLocation, useNavigate, useSearchParams } from "react-router";
import { useRevalidateWhenOnline } from "~/components/settings";
import { PageBack } from "~/components/shell";
import { Button, CheckField, Message, Notice, TITLE_PAGE, TITLE_SECTION } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { editUndoGuard, recordEdit } from "~/lib/app-shell/editUndo";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { cachedSettings } from "~/lib/app-shell/me";
import { pageTitle } from "~/lib/app-shell/pageTitle";
import { sessionContext } from "~/lib/auth/session";
import { chosenSet, choiceOf, fits, isTicked, symptomTicks, withTick } from "~/lib/booklet/sheetChoice";
import { sheetCheckIns } from "~/lib/booklet/sheetMap";
import { sheetPeople } from "~/lib/booklet/sheetPeople";
import { BOOKLET_PAGES_PARAM } from "~/lib/booklet/urls";
import { textOf } from "~/lib/i18n/text";
import { useFormat } from "~/lib/i18n/useFormat";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { useLiveQuery } from "~/lib/sync";
import { membersQuery, readRows } from "~/lib/timeline/timeline.sync";
import { loadRecipientProfile, undoWith } from "../../settings/api";
import { loadTimelineSet, useTimelineSet } from "../useTimelineSet";
import { cameFromBooklet } from "./fromBooklet";
import { SheetPicture } from "./SheetPicture";
import { useSheetChoice } from "./useSheetChoice";

// `…/booklet/timeline-sheet`. Shared by web + native. Where owners and admins choose which symptoms and vitals the
// group's printed Timeline sheet shows, under a small picture of it. Read from the device, each tick saved through
// the API at once: online only. Anyone else goes to the booklet, which prints it as chosen.

export const meta = () => [{ title: pageTitle(textOf(booklet)("timelineSheet.title")) }];

export async function clientLoader({ request, params, context }: Route.ClientLoaderArgs) {
  const group = getGroup(context);
  if (!isManagerRole(group.role)) throw redirect(appUrls.booklet(params.groupId));
  const { db, user } = context.get(sessionContext);
  const now = new Date();
  const [initial, memberRows, { online }] = await Promise.all([
    loadTimelineSet(db, params.groupId, now),
    readRows<MemberRow>(db, membersQuery(params.groupId)),
    // Only whether the API answers: the page is read-only without a connection.
    loadRecipientProfile(request, params.groupId, user.id),
  ]);
  return { userId: user.id, now, initial, memberRows, online, units: cachedSettings(db.userId).units };
}

export default function TimelineSheetChoice({ loaderData, params }: Route.ComponentProps) {
  // Live from the device: a changed role shows without a reload.
  const group = useGroup();
  if (!isManagerRole(group.role)) return <Navigate to={appUrls.booklet(params.groupId)} replace />;
  // Another user or group is another page: nothing on its way for the last one shows in it.
  return <Choosing key={`${loaderData.userId} ${group.id}`} groupId={group.id} {...loaderData} />;
}

function Choosing({
  groupId,
  userId,
  now,
  initial,
  memberRows,
  online,
  units,
}: Route.ComponentProps["loaderData"] & { groupId: string }) {
  const t = useText(booklet);
  const offline = useText(membersWords)("offline");
  const frameText = useText(frame);
  const words = useWords();
  const { locale } = useFormat();
  useRevalidateWhenOnline(!online);

  const { choice: saved, catalog, standard } = useTimelineSet(groupId, initial, now);
  const mq = membersQuery(groupId);
  const members = useLiveQuery<MemberRow>(mq.sql, mq.params, memberRows);
  const people = useMemo(() => sheetPeople(members, locale), [members, locale]);
  const { choice, ask, putBack, error, behind } = useSheetChoice({ groupId, userId, saved });

  const set = useMemo(() => chosenSet({ choice, catalog, standard }), [choice, catalog, standard]);
  const ticked = choiceOf(set, catalog);
  const { front, back } = sheetCheckIns({
    pain: set.pain,
    symptoms: set.symptoms.length,
    vitals: set.vitals.map((type) => ({ type })),
  });

  // Counted, so that the standard sheet's Undo is offered only while nothing was ticked after it.
  const asks = useRef(0);
  const takeStandard = async () => {
    const mine = ++asks.current;
    const undoable = editUndoGuard(userId);
    const done = await ask(null);
    if (!done || mine !== asks.current || !undoable()) return;
    recordEdit<{ choice: SheetChoice | null }>({
      groupId,
      name: t("timelineSheet.saved"),
      key: `sheetChoice:${groupId}`,
      before: { choice },
      after: { choice: null },
      write: async (prior) => {
        let done = false;
        const sent = await undoWith(async () => {
          done = await putBack(prior.choice ?? null);
        });
        return { ok: sent.ok && done };
      },
    });
  };

  const field = (tick: Tick, label: string, key: string) => {
    const on = isTicked(ticked, tick);
    const full = !on && !fits(withTick(ticked, tick, true));
    return {
      full,
      row: (
        <CheckField
          key={key}
          label={label}
          checked={on}
          disabled={!online || full}
          onChange={(event) => {
            asks.current++;
            void ask(withTick(ticked, tick, event.currentTarget.checked));
          }}
          data-sheet-tick={key}
        />
      ),
    };
  };
  const symptoms = symptomTicks(catalog).map((one) =>
    one === "pain"
      ? field({ kind: "pain" }, t("timelineSheet.pain"), "pain")
      : field({ kind: "symptom", id: one.id }, one.name, one.id),
  );
  const vitals = VITAL_TYPES.map((type) =>
    field({ kind: "vital", type }, labelWords({ vital }, type, words), type),
  );

  return (
    <main className="mx-auto max-w-2xl space-y-4 px-4 py-5">
      <BackToBooklet groupId={groupId} />
      <div className="bg-base-100 border-base-300 sticky top-(--app-header-h) z-10 -mx-4 space-y-2 border-b px-4 py-2.5 max-md:-mt-5">
        <SheetPicture set={set} people={people} units={units} />
        <p role="status" className="text-sm font-semibold" data-sheet-status="">
          {set.standard ? t("timelineSheet.standard") : t("timelineSheet.checkIns", { front, back })}
        </p>
        <Message tone="error">{error}</Message>
        <Message tone="warning">{behind ? frameText("sync.stalledHint") : null}</Message>
      </div>
      <h1 data-page-title="" className={TITLE_PAGE}>
        {t("timelineSheet.title")}
      </h1>
      <p className="text-muted text-sm">{t("timelineSheet.intro")}</p>
      {!online && (
        <Notice icon={WifiOff} data-needs-connection="">
          {offline}
        </Notice>
      )}
      <Ticks
        title={t("timelineSheet.symptoms")}
        none={!ticked.pain && !set.symptoms.length ? t("timelineSheet.none") : null}
        full={symptoms.some(({ full }) => full) ? t("timelineSheet.full") : null}
      >
        {symptoms.map(({ row }) => row)}
      </Ticks>
      <Ticks
        title={t("timelineSheet.vitals")}
        none={ticked.vitals.length ? null : t("timelineSheet.none")}
        full={vitals.some(({ full }) => full) ? t("timelineSheet.full") : null}
      >
        {vitals.map(({ row }) => row)}
      </Ticks>
      {!set.standard && (
        <Button variant="outlined" size="sm" disabled={!online} onClick={() => void takeStandard()}>
          {t("timelineSheet.useStandard")}
        </Button>
      )}
    </main>
  );
}

function Ticks({
  title,
  none,
  full,
  children,
}: {
  title: string;
  /** Said when nothing in it is ticked. */
  none: string | null;
  /** Said when something in it can't be. */
  full: string | null;
  children: ReactNode;
}) {
  return (
    <fieldset className="space-y-3">
      <legend className={`${TITLE_SECTION} mb-1`}>{title}</legend>
      {none && <p className="text-muted text-sm">{none}</p>}
      {full && <p className="text-muted text-sm">{full}</p>}
      {children}
    </fieldset>
  );
}

/** Back to the booklet as it was left: a step back in history from its own link, else its address with its ticks. */
function BackToBooklet({ groupId }: { groupId: string }) {
  const t = useText(booklet);
  const navigate = useNavigate();
  const state = useLocation().state as unknown;
  const [search] = useSearchParams();
  const pages = search.get(BOOKLET_PAGES_PARAM)?.split(",").filter(Boolean);
  return (
    <PageBack
      to={appUrls.booklet(groupId, pages)}
      label={t("setup.title")}
      onClick={(event) => {
        if (!cameFromBooklet(state)) return;
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
        event.preventDefault();
        void navigate(-1);
      }}
    />
  );
}
