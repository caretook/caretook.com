import { frame } from "@caretook/data/i18n";
import { ExternalLink } from "lucide-react";
import { ICON_SM, LINK } from "~/components/ui";
import { helpLink } from "~/lib/app-shell/helpLink";
import { useText } from "~/lib/i18n/useText";

/** Each linked page's words; its address is `HELP_PAGES`'. */
const LABELS = {
  invite: "helpPages.invite",
  setup: "helpPages.setup",
  givingMedications: "helpPages.givingMedications",
  medTimes: "helpPages.medTimes",
  messages: "helpPages.messages",
  easyMode: "helpPages.easyMode",
  carePeriods: "helpPages.carePeriods",
  appointment: "helpPages.appointment",
  eventRoles: "helpPages.eventRoles",
  tags: "helpPages.tags",
  booklet: "helpPages.booklet",
  asNeeded: "helpPages.asNeeded",
  undo: "helpPages.undo",
} as const;

/**
 * A screen's link to its page of the help site, which opens outside the app.
 * `onPress` runs first, so a caller under a modal can close it: the "needs a
 * connection" toast would be hidden behind it.
 */
export function HelpPageLink({
  page,
  onPress,
  className = "",
}: {
  page: keyof typeof LABELS;
  onPress?: () => void;
  className?: string;
}) {
  const t = useText(frame);
  const link = helpLink(page);
  return (
    <a
      {...link}
      href={link.href}
      onClick={(event) => {
        onPress?.();
        link.onClick(event);
      }}
      data-help-page={page}
      className={`${LINK} inline-flex min-h-11 items-center gap-1 text-sm ${className}`}
    >
      {t(LABELS[page])}
      <ExternalLink aria-hidden="true" className={`${ICON_SM} shrink-0`} />
    </a>
  );
}
