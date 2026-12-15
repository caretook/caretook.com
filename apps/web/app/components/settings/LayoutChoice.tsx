import type { TimelineView } from "@caretook/data/schema";
import type { MenuSection } from "~/components/ui";
import type { TFunction } from "i18next";

import { settings } from "@caretook/data/i18n";
import { Eye, LayoutList, List } from "lucide-react";
import { CIRCLE, ICON, Menu } from "~/components/ui";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";

/** The two list layouts, named by `layout.<id>`. */
const LAYOUTS: { id: TimelineView; icon: typeof List }[] = [
  { id: "rows", icon: List },
  { id: "cards", icon: LayoutList },
];

const isLayout = (id: string): id is TimelineView => LAYOUTS.some((v) => v.id === id);

/**
 * A View options menu's Layout section: Condensed or Full, one choice. Each
 * list keeps its own setting (the timeline's `timelineView`, the providers
 * list's `providersView`); this is only the choice. `t` is the
 * language in use unless given (a component's own follows a switch).
 */
export const layoutSection = (
  view: TimelineView,
  onChange: (view: TimelineView) => void,
  t: TFunction<"settings"> = textOf(settings),
): MenuSection => ({
  type: "section",
  id: "layout",
  title: t("layout.title"),
  items: LAYOUTS.map(({ id, icon }) => ({ id, icon, label: t(`layout.${id}`) })),
  selection: { selected: view, onChange: (id) => isLayout(id) && onChange(id) },
});

/** A list's "View options" (an eye icon) with only the Layout section. */
export function LayoutMenu({
  view,
  onChange,
}: {
  view: TimelineView;
  onChange: (view: TimelineView) => void;
}) {
  const t = useText(settings);
  return (
    <Menu
      label={t("layout.options")}
      variant="ghost"
      size="sm"
      shape="square"
      className={CIRCLE}
      width="md"
      items={[layoutSection(view, onChange, t)]}
    >
      <Eye className={ICON} aria-hidden="true" />
    </Menu>
  );
}
