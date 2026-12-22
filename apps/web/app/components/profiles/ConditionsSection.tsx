import type { ActionResult } from "~/lib/core/api";
import type { ConditionState } from "~/lib/profiles/conditions";
import type { LocalCondition } from "~/lib/profiles/conditions.sync";

import { profile, setup } from "@caretook/data/i18n";
import { ChevronRight, Plus } from "lucide-react";
import { useFetcher } from "react-router";
import {
  Button,
  EmptyState,
  ICON,
  List,
  Message,
  PRESS_BG,
  Section,
  TITLE_SUB,
  PrefetchLink,
} from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { RichText } from "~/lib/i18n/RichText";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { spanText } from "~/lib/profiles/conditions";
import { CONDITION_FIELD } from "~/lib/profiles/conditionActions";
import { useProfileSheetState } from "~/lib/app-shell/setupFlow";

/**
 * The recipient's conditions, after Basics, for every member: the active
 * ones, then a Past group, or "No known conditions", or "Conditions not
 * recorded". Each opens its sheet. Writers get Add, and while none are on
 * file "No known conditions" to record (or clear); the profile's action
 * writes it locally, so it works offline.
 */
export function ConditionsSection({
  groupId,
  state,
  canWrite,
}: {
  groupId: string;
  state: ConditionState<LocalCondition>;
  canWrite: boolean;
}) {
  const t = useText(setup);
  const profileSheetState = useProfileSheetState();
  const shared = useText(profile);
  const fetcher = useFetcher<ActionResult>();
  const refusal = fetcher.state === "idle" && fetcher.data && !fetcher.data.ok ? fetcher.data.error : null;
  const setNoKnown = (on: boolean) =>
    void fetcher.submit(
      { [CONDITION_FIELD.intent]: "noKnownConditions", [CONDITION_FIELD.on]: on ? "1" : "0" },
      { method: "post" },
    );

  return (
    <Section
      id="conditions"
      title={t("conditions.title")}
      actions={
        canWrite && (
          <Button
            to={appUrls.newCondition(groupId)}
            state={profileSheetState}
            // Loaded ahead, so the sheet opens offline too.
            prefetch="render"
            preventScrollReset
            variant="outlined"
            size="sm"
            icon={Plus}
            data-add-condition=""
          >
            <RichText of={setup} k="conditions.add" parts={{ hidden: <span className="sr-only" /> }} />
          </Button>
        )
      }
    >
      {state.kind === "recorded" ? (
        <>
          {state.active.length ? (
            <ConditionList groupId={groupId} conditions={state.active} list="active" />
          ) : (
            <EmptyState data-no-active-conditions="">{t("conditions.noActive")}</EmptyState>
          )}
          {state.past.length > 0 && (
            <div className="space-y-1">
              <h3 className={`${TITLE_SUB} text-muted`}>{t("conditions.past")}</h3>
              <ConditionList groupId={groupId} conditions={state.past} list="past" />
            </div>
          )}
        </>
      ) : state.kind === "none" ? (
        <div className="flex items-center justify-between gap-2" data-no-known-conditions="">
          <p className="font-semibold">{shared("conditions.none")}</p>
          {canWrite && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setNoKnown(false)}
              data-clear-no-known-conditions=""
            >
              <RichText of={setup} k="conditions.clear" parts={{ hidden: <span className="sr-only" /> }} />
            </Button>
          )}
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2" data-conditions-not-recorded="">
          <p className="text-muted text-sm">{shared("conditions.notRecorded")}</p>
          {canWrite && (
            <Button
              variant="outlined"
              size="sm"
              onClick={() => setNoKnown(true)}
              data-record-no-known-conditions=""
            >
              {shared("conditions.none")}
            </Button>
          )}
        </div>
      )}
      {refusal && <Message tone="error">{refusal}</Message>}
    </Section>
  );
}

function ConditionList({
  groupId,
  conditions,
  list,
}: {
  groupId: string;
  conditions: LocalCondition[];
  list: "active" | "past";
}) {
  const words = useWords();
  const profileSheetState = useProfileSheetState();
  return (
    <List data-condition-list={list}>
      {conditions.map((condition) => {
        const span = spanText(condition, words);
        return (
          <li key={condition.id} data-condition={condition.id}>
            <PrefetchLink
              to={appUrls.condition(groupId, condition.id)}
              state={profileSheetState}
              preventScrollReset
              className={`motion-colors hover:bg-base-200 ${PRESS_BG} flex items-center gap-2 px-3 py-2 focus-visible:outline-2 focus-visible:-outline-offset-2`}
            >
              <span className="min-w-0 flex-1">
                <span className="font-medium wrap-break-word" data-condition-name="">
                  {condition.name}
                </span>
                {span && (
                  <span className="text-muted block text-sm" data-condition-since="">
                    {span.charAt(0).toUpperCase() + span.slice(1)}
                  </span>
                )}
              </span>
              <ChevronRight className={`text-faint ${ICON} shrink-0`} aria-hidden="true" />
            </PrefetchLink>
          </li>
        );
      })}
    </List>
  );
}
