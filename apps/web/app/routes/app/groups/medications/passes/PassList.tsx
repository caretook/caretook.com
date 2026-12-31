import type { MenuEntry } from "~/components/ui";
import type { LocalPass } from "~/lib/medications/medicationPasses.sync";
import type { LocalMedication } from "~/lib/medications/medications.sync";

import { clockText } from "@caretook/data/domain";
import { common, medicationPages, medications as medicationsText } from "@caretook/data/i18n";
import { CheckCheck, Clock, Ellipsis, Pencil, Trash2 } from "lucide-react";
import { useFetcher } from "react-router";
import { RecordLink } from "~/components/links";
import {
  MEDICATION_GLYPH,
  MedicationIcon,
  PASS_TONE,
  PassExtraDoseWarnings,
  PassUndoStatus,
  usePassLog,
} from "~/components/medications";
import {
  Badge,
  Button,
  EmptyState,
  List,
  ListRow,
  Menu,
  Message,
  SEPARATOR,
  holdSheets,
} from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useGroup } from "~/lib/app-shell/group";
import { sectionAccent } from "~/lib/app-shell/sectionAccents";
import { keepUnits } from "~/lib/core/keepUnits";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { useMedicationLinkState } from "~/lib/medications/medicationOrigin";
import { PASS_FIELD } from "./passActions";
import type { DuePass } from "@caretook/data/schema";
import {
  givenAllLabel,
  medicationTitle,
  passLoggedText,
  passStateText,
  passTimingText,
} from "@caretook/data/schema";

export type PassWithMedications = { pass: LocalPass; medications: LocalMedication[] };

/** Where the Passes tab's Undo is shown (`PassUndoStatus`'s `place`), so Schedule's line doesn't offer it. */
export const PASSES_UNDO = "passes";

/**
 * The passes as given (by each one's round, then name: `byRound`), each a card in the
 * medication card's style (`MedicationCard`): its name and time (an interval
 * pass's timing) with its controls at their right; under both, the row's
 * width, the current medications in it (links to their pages); last, who
 * logged it so far and, at the right, today's state (`today`, by pass id: its
 * current round). The card itself
 * opens nothing. Writers get, as on Schedule's `PassCard`, **Given all**
 * while any medication in it is open today (every open one, given now;
 * then Undo here), and a ⋯ menu: Edit and Delete (at once, its medications
 * keeping the time or timing, then "Deleted: <name>" with Undo: `deletePass`).
 * Viewers see the state with no controls.
 * The writes are local, so they work offline.
 */
export function PassList({
  groupId,
  passes,
  today,
  timeZone,
  canWrite,
  nameOf,
  onEdit,
}: {
  groupId: string;
  passes: readonly PassWithMedications[];
  /** Today's state of each pass, by pass id (none when nothing in it falls today). */
  today: ReadonlyMap<string, DuePass>;
  /** The recipient's zone, which today's dose times read in. */
  timeZone: string;
  canWrite: boolean;
  /** A user's name as it reads here ("you" for the viewer). */
  nameOf: (userId: string) => string;
  onEdit: (pass: LocalPass) => void;
}) {
  const fetcher = useFetcher();
  const post = (fields: Record<string, string>) =>
    void holdSheets(fetcher.submit(fields, { method: "post" }));
  const { easyRole } = useGroup();
  const t = useText(medicationPages);

  if (!passes.length)
    return (
      <EmptyState {...sectionAccent("medications", { easy: easyRole })} data-passes-empty="">
        {t("passes.none")}
      </EmptyState>
    );

  return (
    <>
      {canWrite && <PassUndoStatus groupId={groupId} place={PASSES_UNDO} />}
      <List data-passes="">
        {passes.map(({ pass, medications }) => (
          <PassRow
            key={pass.id}
            groupId={groupId}
            pass={pass}
            medications={medications}
            today={today.get(pass.id) ?? null}
            timeZone={timeZone}
            canWrite={canWrite}
            nameOf={nameOf}
            onEdit={onEdit}
            onDelete={(deleted) => post({ [PASS_FIELD.intent]: "remove", [PASS_FIELD.passId]: deleted.id })}
          />
        ))}
      </List>
    </>
  );
}

function PassRow({
  groupId,
  pass,
  medications,
  today,
  timeZone,
  canWrite,
  nameOf,
  onEdit,
  onDelete,
}: {
  groupId: string;
  pass: LocalPass;
  medications: readonly LocalMedication[];
  today: DuePass | null;
  timeZone: string;
  canWrite: boolean;
  nameOf: (userId: string) => string;
  onEdit: (pass: LocalPass) => void;
  onDelete: (pass: LocalPass) => void;
}) {
  const t = useText(medicationPages);
  const { easyRole } = useGroup();
  const shared = useText(common);
  const meds = useText(medicationsText);
  const words = useWords();
  const { givenAll, busy, error } = usePassLog(groupId);
  const linkState = useMedicationLinkState();
  const logged = today && passLoggedText(today, nameOf, words);
  const menu: MenuEntry[] = [
    { id: "edit", label: shared("actions.edit"), icon: Pencil, onAction: () => onEdit(pass) },
    SEPARATOR,
    {
      id: "delete",
      label: shared("actions.delete"),
      icon: Trash2,
      tone: "danger",
      onAction: () => onDelete(pass),
    },
  ];

  return (
    <ListRow
      className="flex flex-wrap items-start gap-x-3 gap-y-1"
      data-pass={pass.id}
      data-pass-state={today?.state}
    >
      <span className="mt-0.5 shrink-0">
        <MedicationIcon glyph={Clock} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-2">
          <p className="min-w-0 flex-1 font-medium wrap-break-word">
            <span data-pass-name>{pass.name}</span>
            <span className="text-muted font-normal">
              {" · "}
              {pass.timing ? (
                <span data-pass-timing>{passTimingText(pass.timing, words)}</span>
              ) : (
                <time data-pass-time dateTime={pass.time}>
                  {clockText(pass.time, words)}
                </time>
              )}
            </span>
          </p>
          {canWrite && (
            <div className="flex shrink-0 items-center gap-1" data-card-actions="">
              {today && today.open.length > 0 && (
                <Button
                  variant="primary"
                  size="sm"
                  icon={CheckCheck}
                  disabled={busy}
                  aria-label={givenAllLabel(today, words)}
                  data-given-all=""
                  onClick={() => void givenAll(today, { place: PASSES_UNDO })}
                >
                  {meds("pass.givenAll")}
                </Button>
              )}
              <Menu
                label={t("passes.actions", { pass: pass.name })}
                items={menu}
                variant="ghost"
                size="sm"
                shape="square"
                className="shrink-0"
              >
                <Ellipsis className="size-5" aria-hidden="true" />
              </Menu>
            </div>
          )}
        </div>
        {medications.length ? (
          <ul className="text-sm" aria-label={t("passes.inPass", { pass: pass.name })} data-pass-medications>
            {medications.map((m, i) => (
              <li key={m.id} className="inline">
                <RecordLink
                  to={appUrls.medication(groupId, m.id)}
                  state={linkState}
                  icon={MEDICATION_GLYPH}
                  accent={sectionAccent("medications", { easy: easyRole })?.accent}
                  comma={i < medications.length - 1}
                  data-pass-medication={m.id}
                >
                  {keepUnits(medicationTitle(m))}
                </RecordLink>{" "}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted text-sm" data-pass-medications-none>
            {t("passes.noMedications")}
          </p>
        )}
        {(logged || today) && (
          <div className="flex items-end justify-between gap-2">
            {logged && (
              <p className="text-muted min-w-0 text-sm" data-pass-logged>
                {logged}
              </p>
            )}
            {today && (
              <Badge tone={PASS_TONE[today.state]} className="ms-auto shrink-0" data-pass-badge="">
                {passStateText(today, words)}
              </Badge>
            )}
          </div>
        )}
        {today && <PassExtraDoseWarnings pass={today} timeZone={timeZone} className="mt-1" />}
      </div>
      {error && (
        <Message tone="error" className="w-full pl-11">
          {error}
        </Message>
      )}
    </ListRow>
  );
}
