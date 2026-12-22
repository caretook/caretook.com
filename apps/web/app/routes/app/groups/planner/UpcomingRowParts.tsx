import type { ContactAction } from "~/lib/providers/contactActions";

import { planner } from "@caretook/data/i18n";
import { actionLinkProps, BUTTON_ICONS } from "~/components/providers";
import { Button } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";

/** What a footer button says (`row.<kind>`); its full name ("Call Dr. Tran, Office") is the action's label. */
const FOOTER_KINDS = { call: "call", map: "directions" } as const;

/**
 * A Planner card's labelled footer actions, above the row's open target:
 * quiet, or for the easy roles outlined and 44px tall. A quiet one's words
 * line up with the card's text (`-ml-2`); an outlined one's edge does.
 */
export function UpcomingRowActions({ actions }: { actions: ContactAction[] }) {
  const t = useText(planner);
  const { easyRole } = useGroup();
  return (
    <ul
      className={`relative z-10 flex min-w-0 flex-wrap items-center ${easyRole ? "gap-2" : "-ml-2 gap-1"}`}
      data-contact-actions
    >
      {actions.map((action) => (
        // The tooltip sits on the item: a `Button` with text takes no `title`.
        <li key={`${action.kind}:${action.href}`} title={action.label}>
          <Button
            href={action.href}
            variant={easyRole ? "outlined" : "ghost"}
            size={easyRole ? "md" : "sm"}
            icon={BUTTON_ICONS[action.kind]}
            aria-label={action.label}
            data-action={action.kind}
            className={easyRole ? "min-h-11 gap-1.5" : "gap-1.5 px-2"}
            {...actionLinkProps(action)}
          >
            <span aria-hidden="true">
              {action.kind === "call" || action.kind === "map" ? t(`row.${FOOTER_KINDS[action.kind]}`) : null}
            </span>
          </Button>
        </li>
      ))}
    </ul>
  );
}
