import { dayInZone } from "@caretook/data/domain";
import { formatDate } from "@caretook/data/schema";
import { useGroup } from "~/lib/app-shell/group";

// The header every new booklet page starts with: the page's name, whose it
// is, the group and the day it was printed (in the recipient's zone), so a
// page found loose later says whose and how current it is.

/** The day `now` is where the recipient lives ("Jun 9, 2027"); UTC for a zone this browser doesn't know. */
export const printedOn = (now: Date, timeZone: string | null | undefined) => {
  let day: string;
  try {
    day = dayInZone(now, timeZone || "UTC");
  } catch {
    day = dayInZone(now, "UTC");
  }
  return formatDate(day);
};

export function BookletPageHeader({
  title,
  headingId,
  now,
}: {
  title: string;
  headingId: string;
  now: Date;
}) {
  const group = useGroup();
  return (
    <header className="border-base-300 space-y-0.5 border-b-2 pb-2" data-booklet-header="">
      <h2 id={headingId} className="text-xl font-semibold" data-booklet-field="title">
        {title}
      </h2>
      <p className="text-base-content/70 flex flex-wrap gap-x-4 text-sm">
        <span className="text-base-content font-semibold" data-booklet-field="recipient">
          {group.recipient?.displayName || group.displayName}
        </span>
        <span data-booklet-field="group">{group.name}</span>
        <span data-booklet-field="printed">Printed {printedOn(now, group.recipient?.timeZone)}</span>
      </p>
    </header>
  );
}
