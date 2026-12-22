import type { TimelineEntry } from "~/lib/core/rpc";

import { Link } from "react-router";
import { Highlight } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useGroup } from "~/lib/app-shell/group";
import { keepUnits } from "~/lib/core/keepUnits";
import { useMedicationLinkState } from "~/lib/medications/medicationOrigin";
import { entryMedication, medicationLabel } from "~/lib/medications/medicationEntries";
import { useFirstSyncDone } from "~/lib/sync";
import type { ParsedSearch } from "@caretook/data/domain";
import { highlightRanges } from "@caretook/data/domain";

/**
 * A dose's or change's heading: the medication ("Lisinopril 10 mg"), a link
 * to its page, then what happened ("Given 1 tablet", "Changed dose 1 tablet →
 * 2 tablets"). The name is text where the row opens on tap (`rowOpens`), so a
 * row has one target, and for the easy roles. A deleted medication is greyed
 * "Removed medication", never a link; its change is one greyed line, "Removed
 * medication changed" (`removed`). A name still on its way holds its place.
 */
export function MedicationHeading({
  entry,
  what,
  standalone = false,
  removed = false,
  rowOpens = false,
  search,
  className = "",
}: {
  entry: TimelineEntry;
  what: string;
  /** `what` is the whole line (a pass's move names no medication). */
  standalone?: boolean;
  /** `what` is the whole line, greyed: a deleted medication's change ("Removed medication changed"). */
  removed?: boolean;
  /** A tap anywhere on the row opens it: the name is no link. */
  rowOpens?: boolean;
  /** Mark the medication's name where the search matches it. */
  search?: ParsedSearch;
  className?: string;
}) {
  // The easy roles can't open a medication's page: the name is text.
  const { id: groupId, easyRole } = useGroup();
  // Its page's Back comes back here.
  const linkState = useMedicationLinkState();
  const firstSyncDone = useFirstSyncDone();
  if (removed)
    return (
      <p className={`text-faint font-semibold break-words ${className}`} data-medication-entry data-removed>
        {what}
      </p>
    );
  if (standalone)
    return (
      <p className={`font-semibold break-words ${className}`} data-medication-entry data-pass-moved>
        <Highlight text={keepUnits(what)} ranges={search ? highlightRanges(what, search) : undefined} />
      </p>
    );
  const medication = entryMedication(entry);
  // Not read yet, or before the first sync is done: it may still arrive.
  const awaited = medication === undefined || (medication === null && !firstSyncDone);
  const label = medicationLabel(medication);
  const shown = (
    <Highlight text={keepUnits(label)} ranges={search ? highlightRanges(label, search) : undefined} />
  );
  return (
    <p className={`font-semibold break-words ${className}`} data-medication-entry>
      {awaited ? (
        <>
          <span className="sr-only">{label}</span>
          <span
            aria-hidden="true"
            className="skeleton inline-block h-[1em] w-24 align-text-bottom"
            data-name-awaited
          />
        </>
      ) : medication && !medication.deletedAt && !easyRole && !rowOpens ? (
        <Link
          to={appUrls.medication(groupId, medication.id)}
          state={linkState}
          className="link link-hover"
          data-medication={medication.id}
        >
          {shown}
        </Link>
      ) : (
        <span className={medication?.deletedAt ? "text-faint" : undefined}>{shown}</span>
      )}
      <span className="font-normal">: {keepUnits(what)}</span>
    </p>
  );
}
