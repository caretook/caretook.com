import { dayInZone } from "@caretook/data/domain";
import { booklet } from "@caretook/data/i18n";
import { formatDate } from "@caretook/data/schema";
import { PaperText } from "~/components/print/PaperText";
import { sheetType } from "~/components/print/sheetType";
import { useGroup } from "~/lib/app-shell/group";
import { useFormat } from "~/lib/i18n/useFormat";
import { useText } from "~/lib/i18n/useText";

// The header every new booklet page starts with: the page's name, whose it
// is, the group and the day it was printed (in the recipient's zone), so a
// page found loose later says whose and how current it is.

/** The day `now` is where the recipient lives ("Jun 9, 2027"), in `locale`; UTC for a zone this browser doesn't know. */
export const printedOn = (now: Date, timeZone: string | null | undefined, locale?: string) => {
  let day: string;
  try {
    day = dayInZone(now, timeZone || "UTC");
  } catch {
    day = dayInZone(now, "UTC");
  }
  return formatDate(day, locale);
};

/** Whose the booklet is and when it was printed, as every sheet's header and foot say it. */
export function useSheetOwner(now: Date) {
  const group = useGroup();
  const t = useText(booklet);
  const { locale } = useFormat();
  return {
    name: group.recipient?.displayName || group.displayName,
    printed: t("header.printed", { date: printedOn(now, group.recipient?.timeZone, locale) }),
  };
}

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
  const { name, printed } = useSheetOwner(now);
  return (
    <header
      className="border-base-300 space-y-0.5 border-b-2 pb-2 print:space-y-0 print:border-0 print:pb-0"
      data-booklet-header=""
    >
      <h2 id={headingId} className={`text-xl font-semibold ${sheetType.title}`} data-booklet-field="title">
        {title}
      </h2>
      <p className={`text-base-content/70 text-sm print:mt-[0.8mm] ${sheetType.small}`}>
        <span className="text-base-content font-semibold" data-booklet-field="recipient">
          {name}
        </span>
        {" · "}
        <span data-booklet-field="group">{group.name}</span>
        {" · "}
        <span data-booklet-field="printed">
          <PaperText>{printed}</PaperText>
        </span>
      </p>
    </header>
  );
}
