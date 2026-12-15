import type { AuthorAvatars, DaySummaryMode, TimelineView } from "@caretook/data/schema";

import { settings, timelineFilters } from "@caretook/data/i18n";
import { Eye } from "lucide-react";
import { layoutSection } from "~/components/settings";
import { CIRCLE, ICON, Menu } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

/** The day summaries' two choices: on (the `highlights` setting) and off, each named by `view.<word>`. */
const MODES: { id: DaySummaryMode; word: "on" | "off" }[] = [
  { id: "highlights", word: "on" },
  { id: "off", word: "off" },
];

const isMode = (id: string): id is DaySummaryMode => MODES.some((mode) => mode.id === id);

/** The author avatars' two choices, each named by `view.<id>`. */
const AVATAR_CHOICES: readonly AuthorAvatars[] = ["show", "hide"];

const isAvatarChoice = (id: string): id is AuthorAvatars => AVATAR_CHOICES.some((choice) => choice === id);

/**
 * The full timeline's "View options" (an eye icon), at the right end of the
 * filter row (`FilterChips`' `trailing`, the row's circle), at every width: Layout (Condensed or Full, one choice:
 * the shared `layoutSection`, which the providers list uses too) and Day summaries (On, the
 * day's highlights, or Off, the viewer's setting: `useDaySummaryMode`) and Author avatars
 * (Show or Hide, whichever the rows do now: `useAuthorAvatars`). Easy mode's
 * toggle is the page header's button (`EasyModeToggle`), not here.
 */
export function TimelineViewMenu({
  view,
  onViewChange,
  summaryMode,
  onSummaryModeChange,
  authorAvatars,
  onAuthorAvatarsChange,
}: {
  view: TimelineView;
  onViewChange: (view: TimelineView) => void;
  summaryMode: DaySummaryMode;
  onSummaryModeChange: (mode: DaySummaryMode) => void;
  /** Whether the rows show their authors' avatars now (the setting, or the filter while it's unset). */
  authorAvatars: boolean;
  onAuthorAvatarsChange: (choice: AuthorAvatars) => void;
}) {
  const t = useText(timelineFilters);
  const tSettings = useText(settings);
  return (
    <Menu
      label={tSettings("layout.options")}
      variant="ghost"
      size="sm"
      shape="square"
      className={CIRCLE}
      width="md"
      items={[
        layoutSection(view, onViewChange, tSettings),
        {
          type: "section",
          id: "day-summaries",
          title: t("view.daySummaries"),
          items: MODES.map(({ id, word }) => ({
            id,
            label: t(`view.${word}.label`),
            description: t(`view.${word}.description`),
          })),
          selection: { selected: summaryMode, onChange: (id) => isMode(id) && onSummaryModeChange(id) },
        },
        {
          type: "section",
          id: "author-avatars",
          title: t("view.authorAvatars"),
          items: AVATAR_CHOICES.map((id) => ({
            id,
            label: t(`view.${id}.label`),
            description: t(`view.${id}.description`),
          })),
          selection: {
            selected: authorAvatars ? "show" : "hide",
            onChange: (id) => isAvatarChoice(id) && onAuthorAvatarsChange(id),
          },
        },
      ]}
    >
      <Eye className={ICON} aria-hidden="true" />
    </Menu>
  );
}
