import type { ReactNode } from "react";
import type { MedicationType, TitledMedication } from "@caretook/data/schema";

import { Link } from "react-router";
import { medications } from "@caretook/data/i18n";
import { ListRow } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { keepUnits } from "~/lib/core/keepUnits";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { useMedicationLinkState } from "~/lib/medications/medicationOrigin";
import { medicationCardText } from "@caretook/data/schema";
import { MedicationTypeIcon } from "./MedicationTypePill";

type DataHooks = { [attr: `data-${string}`]: string | undefined };

/** The name stretched over the card, so a tap anywhere opens it (the card is `relative isolate`). */
const STRETCHED =
  "min-w-0 font-medium wrap-break-word outline-none before:absolute before:inset-0 focus-visible:before:outline-2 focus-visible:before:-outline-offset-2";
/** A card that opens: a quiet fill on hover, deeper while pressed. */
const OPENS =
  "motion-colors hover:bg-base-200 has-[a:active]:bg-base-300/60 has-[button[data-opens-sheet]:active]:bg-base-300/60";

/**
 * One medication as a row of a `List`, the same everywhere it's shown (the
 * list, Schedule, a provider's page, search): its icon (`MedicationIcon`),
 * `label` as a quiet line above the name ("Prescribes"), its name and
 * strength (search marks its matches in them: `mark`), `badge` at the
 * name's right edge (a search result's Stopped), what is in it as the first
 * quiet line where the name doesn't say (`within`: the caller's own words for it, every amount said), `type` coloring the icon,
 * with its sub-pill on the icon's bottom right (the list's; B-2502),
 * `actions` (Given, Log, a menu) at the name's right, `children` as the quiet
 * lines under both, the row's width, with `status` (a dose's state pill) at
 * their bottom right, `trailing` (a link's Remove) at the row's end, and
 * `notes` (a double dose, an error) across the foot. `actions` and `trailing`
 * sit above the stretched name so a tap on them never opens it. A stopped one
 * is muted.
 *
 * `open` says how it opens: left out, the whole card links to its page
 * (carrying where it was opened from); a callback, the name is a button
 * (`data-opens-sheet`; the easy roles' read-only sheet); `null`, a plain
 * name that opens nothing. A `removed` one is greyed "Removed medication" (never its name),
 * with no link, badge or actions (`trailing` stays, so a link to it can
 * still be removed).
 */
export function MedicationCard({
  medication,
  groupId,
  stopped = false,
  removed = false,
  mark = keepUnits,
  open,
  label,
  badge,
  within: givenWithin,
  type,
  actions,
  status,
  trailing,
  notes,
  children,
  ...data
}: {
  medication: TitledMedication & { id: string; type?: MedicationType | null };
  groupId: string;
  stopped?: boolean;
  removed?: boolean;
  /** Draws the name and the ingredients line from their text (search marks its matches). */
  mark?: (text: string) => ReactNode;
  open?: (() => void) | null;
  /** A quiet line above the name. */
  label?: ReactNode;
  badge?: ReactNode;
  /** What is in it, in place of the card's short line (the printed list's, with every amount); null for none. */
  within?: string | null;
  /** Its type (default: the medication's): the icon in the type's color, and a sub-pill on its corner ("Rx", "OTC"). */
  type?: MedicationType | null;
  actions?: ReactNode;
  /** A dose's state pill, at the bottom right of the quiet lines. */
  status?: ReactNode;
  trailing?: ReactNode;
  notes?: ReactNode;
  children?: ReactNode;
} & DataHooks) {
  const shownType = type === undefined ? (medication.type ?? null) : type;
  const t = useText(medications);
  const words = useWords();
  const linkState = useMedicationLinkState();
  const muted = stopped || removed;
  const opens = !removed && open !== null;
  const said = medicationCardText(medication, words);
  const within = removed ? null : givenWithin === undefined ? said.within : givenWithin;
  const name = mark(said.name);
  const nameClass = `${opens ? STRETCHED : "min-w-0 font-medium wrap-break-word"} ${removed ? "text-faint" : muted ? "text-muted" : ""}`;
  return (
    <ListRow
      className={`relative isolate flex flex-wrap items-start gap-x-3 gap-y-1 ${opens ? OPENS : ""}`}
      data-removed={removed ? "" : undefined}
      {...data}
    >
      {/* Room for the type's sub-pill, which overhangs the icon: kept without one, so a list's names line up. */}
      <span className="mt-0.5 mr-2 shrink-0">
        <MedicationTypeIcon type={shownType} muted={muted} removed={removed} />
      </span>
      <div className="min-w-0 flex-1">
        {label && (
          <p className="text-muted text-xs" data-medication-label="">
            {label}
          </p>
        )}
        {/* The actions go under a name whose longest word has no room beside them: a word isn't broken for them. */}
        <div className="flex flex-wrap items-start gap-x-2 gap-y-1">
          <p className="flex w-min max-w-full min-w-0 flex-auto items-start justify-between gap-2">
            {removed ? (
              <span className={nameClass} data-medication-name>
                {t("card.removed")}
              </span>
            ) : open === null ? (
              <span className={nameClass} data-medication-name>
                {name}
              </span>
            ) : open ? (
              <button
                type="button"
                onClick={open}
                className={`cursor-pointer text-left ${nameClass}`}
                data-medication-name
                data-opens-sheet
              >
                {name}
              </button>
            ) : (
              <Link
                to={appUrls.medication(groupId, medication.id)}
                state={linkState}
                className={nameClass}
                data-medication-name
              >
                {name}
              </Link>
            )}
            {!removed && badge}
          </p>
          {!removed && actions && (
            <div className="relative z-10 ml-auto flex shrink-0 items-center gap-1" data-card-actions="">
              {actions}
            </div>
          )}
        </div>
        {within && (
          <p className="text-muted text-sm wrap-break-word" data-medication-ingredients="">
            {mark(within)}
          </p>
        )}
        {!removed && status ? (
          <div className="flex items-end justify-between gap-2">
            <div className="min-w-0 flex-1">{children}</div>
            <div className="flex shrink-0">{status}</div>
          </div>
        ) : (
          children
        )}
      </div>
      {trailing && (
        <div className="relative z-10 flex shrink-0 items-center gap-1 self-center" data-card-trailing="">
          {trailing}
        </div>
      )}
      {notes && <div className="w-full space-y-1 pl-13">{notes}</div>}
    </ListRow>
  );
}
