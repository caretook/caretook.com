import type { MenuEntry } from "~/components/ui";

import { BookOpen, Printer } from "lucide-react";
import { canReadRecipient } from "@caretook/data/domain";
import { medicationPrint } from "@caretook/data/i18n";
import { Button, Menu, PrefetchPage } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useGroup } from "~/lib/app-shell/group";
import { useBookletLinkState } from "~/lib/booklet/bookletLink";
import { useText } from "~/lib/i18n/useText";

/** The booklet sheets a page's Print menu can list one by one, with their names. */
export type NamedSheet = "front" | "routine" | "emergency" | "contacts";

/**
 * A page header's Print, the last of its actions (beside the `+`, as on
 * every page): the care booklet with this page's `sheets` ticked (booklet
 * page ids), an icon button. `each` makes it a menu of one sheet per item
 * (the profile); `items`, the page's own prints (Medications' list and
 * week), make it a menu with the sheets together as its last item. A sheet
 * the member's role doesn't get in the booklet is left out (the emergency
 * sheet, as its booklet page: `canReadRecipient(role, "details")`). The
 * emergency sheet's item opens its own upright page, made to stand alone on a
 * fridge or in a folder; the landscape one comes with the booklet. The easy
 * roles, which get Not found on the booklet, see no Print at all. The
 * booklet's module is fetched now, so it opens offline.
 */
export function PagePrint({
  sheets,
  each = false,
  items = [],
}: {
  sheets: readonly string[];
  each?: boolean;
  items?: readonly MenuEntry[];
}) {
  const group = useGroup();
  const t = useText(medicationPrint);
  const state = useBookletLinkState();
  if (group.easyRole) return null;
  const shown = sheets.filter((id) => id !== "emergency" || canReadRecipient(group.role, "details"));
  if (shown.length === 0 && items.length === 0) return null;
  const together = appUrls.booklet(group.id, shown);

  if (!each && items.length === 0)
    return (
      <Button
        to={together}
        state={state}
        prefetch="render"
        variant="ghost"
        size="sm"
        icon={Printer}
        label={t("controls.print")}
        data-page-print=""
      />
    );

  const entries: MenuEntry[] = each
    ? shown.map((id) => ({
        id,
        label: t(`controls.sheets.${id as NamedSheet}`),
        icon: id === "emergency" ? Printer : BookOpen,
        href: id === "emergency" ? appUrls.profilePrint(group.id) : appUrls.booklet(group.id, [id]),
        state,
      }))
    : [
        ...items,
        shown.length > 0 && {
          id: "booklet",
          label: t("controls.pageSheets"),
          icon: BookOpen,
          href: together,
          state,
        },
      ];
  return (
    <>
      <Menu
        items={entries}
        label={t("controls.print")}
        menuLabel={t("controls.print")}
        variant="ghost"
        size="sm"
        shape="square"
        width="lg"
        data-page-print=""
      >
        <Printer className="size-4" aria-hidden="true" />
      </Menu>
      <PrefetchPage page={appUrls.booklet(group.id)} />
      {each && shown.includes("emergency") && <PrefetchPage page={appUrls.profilePrint(group.id)} />}
    </>
  );
}
