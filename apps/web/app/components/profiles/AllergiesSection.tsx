import type { ActionResult } from "~/lib/core/api";
import type { AllergyState } from "~/lib/medications/allergies";

import { medications, setup } from "@caretook/data/i18n";
import { ChevronRight, Plus, ShieldAlert } from "lucide-react";
import { useFetcher } from "react-router";
import { Button, ICON, List, Message, PRESS_BG, Section, PrefetchLink } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { RichText } from "~/lib/i18n/RichText";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { allergyText } from "~/lib/medications/allergies";
import { ALLERGY_FIELD } from "~/lib/medications/allergyActions";
import { useProfileSheetState } from "~/lib/app-shell/setupFlow";
import { PROFILE_ANCHORS } from "~/lib/profiles/urls";

/**
 * The recipient's allergies, after Basics and before Conditions, for every
 * member: each on file (most severe first, a severe one marked), or "No
 * known allergies", or "Allergies not recorded". For writers each opens its
 * sheet (change or remove it), Add opens an empty one, and while none are on
 * file "No known allergies" is theirs to record (or clear); the profile's
 * action writes it locally, so it works offline. A link to the profile's
 * allergies lands on this band (`PROFILE_ANCHORS`).
 */
export function AllergiesSection({
  groupId,
  state,
  canWrite,
}: {
  groupId: string;
  state: AllergyState;
  canWrite: boolean;
}) {
  const t = useText(setup);
  const profileSheetState = useProfileSheetState();
  const meds = useText(medications);
  const words = useWords();
  const fetcher = useFetcher<ActionResult>();
  const refusal = fetcher.state === "idle" && fetcher.data && !fetcher.data.ok ? fetcher.data.error : null;
  const setNoKnown = (on: boolean) =>
    void fetcher.submit(
      { [ALLERGY_FIELD.intent]: "noKnown", [ALLERGY_FIELD.on]: on ? "1" : "0" },
      { method: "post" },
    );

  return (
    <Section
      id="allergies"
      anchor={PROFILE_ANCHORS.allergies}
      title={t("allergies.title")}
      data-allergies={state.kind}
      actions={
        canWrite && (
          <Button
            to={appUrls.newAllergy(groupId)}
            state={profileSheetState}
            // Loaded ahead, so the sheet opens offline too.
            prefetch="render"
            preventScrollReset
            variant="outlined"
            size="sm"
            icon={Plus}
            data-add-allergy=""
          >
            <RichText of={setup} k="allergies.add" parts={{ hidden: <span className="sr-only" /> }} />
          </Button>
        )
      }
    >
      {state.kind === "recorded" ? (
        <List data-allergy-list="">
          {state.allergies.map((allergy) => {
            const severe = allergy.severity === "severe";
            return (
              <li key={allergy.id} data-allergy={allergy.id} data-severe={severe ? "" : undefined}>
                {canWrite ? (
                  <PrefetchLink
                    to={appUrls.allergy(groupId, allergy.id)}
                    state={profileSheetState}
                    preventScrollReset
                    className={`motion-colors hover:bg-base-200 ${PRESS_BG} flex items-center gap-2 px-3 py-2 focus-visible:outline-2 focus-visible:-outline-offset-2`}
                  >
                    <AllergyLine text={allergyText(allergy, words)} severe={severe} />
                    <ChevronRight className={`text-faint ${ICON} shrink-0`} aria-hidden="true" />
                  </PrefetchLink>
                ) : (
                  <div className="px-3 py-2">
                    <AllergyLine text={allergyText(allergy, words)} severe={severe} />
                  </div>
                )}
              </li>
            );
          })}
        </List>
      ) : state.kind === "none" ? (
        <div className="flex items-center justify-between gap-2" data-no-known-allergies="">
          <p className="font-semibold">{meds("allergies.none")}</p>
          {canWrite && (
            <Button variant="ghost" size="sm" onClick={() => setNoKnown(false)} data-clear-no-known="">
              <RichText of={setup} k="allergies.clear" parts={{ hidden: <span className="sr-only" /> }} />
            </Button>
          )}
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2" data-allergies-not-recorded="">
          <p className="text-muted text-sm">{meds("allergies.notRecorded")}</p>
          {canWrite && (
            <Button variant="outlined" size="sm" onClick={() => setNoKnown(true)} data-record-no-known="">
              {meds("allergies.none")}
            </Button>
          )}
        </div>
      )}
      {refusal && <Message tone="error">{refusal}</Message>}
    </Section>
  );
}

/** An allergy's words, a severe one marked and bold. */
function AllergyLine({ text, severe }: { text: string; severe: boolean }) {
  return (
    <span className="flex min-w-0 flex-1 items-start gap-2">
      {severe && <ShieldAlert className={`text-error-ink mt-0.5 ${ICON} shrink-0`} aria-hidden="true" />}
      <span className={`min-w-0 wrap-break-word ${severe ? "font-semibold" : ""}`}>{text}</span>
    </span>
  );
}
