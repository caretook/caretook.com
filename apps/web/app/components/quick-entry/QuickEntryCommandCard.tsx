import type { QuickEntryCommand } from "@caretook/data/domain";

import { CalendarDays, ExternalLink, SquareArrowRight } from "lucide-react";
import { jot } from "@caretook/data/i18n";
import { Badge, IconChip } from "~/components/ui";
import { inNewTab } from "~/lib/assistant/runCommand";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { commandTarget } from "./quickEntryText";

/**
 * A line that is a command (`readCommand`): what Go will do, a page or the
 * timeline on a day, here or in a new tab. It saves nothing; a day ahead is blocked.
 */
export function QuickEntryCommandCard({ command }: { command: QuickEntryCommand }) {
  const t = useText(jot);
  const words = useWords();
  const ahead = command.kind === "day" && command.ahead;
  const newTab = inNewTab(command);
  return (
    <div
      className={`rounded-box bg-base-100 flex items-start gap-2 border p-3 ${ahead ? "border-error" : "border-base-300"}`}
      data-quick-command={command.kind === "page" ? command.page : "day"}
      data-quick-goto={command.kind === "day" ? command.day : undefined}
      data-quick-new-tab={newTab ? "" : undefined}
    >
      <IconChip
        icon={newTab ? ExternalLink : command.kind === "day" ? CalendarDays : SquareArrowRight}
        shape="rounded"
      />
      <div className="min-w-0 flex-1">
        <p className="text-sm">
          <Badge>{t("command.goTo")}</Badge>
        </p>
        <p className="font-medium">{commandTarget(command, words)}</p>
        {newTab && <p className="text-muted text-sm">{t("command.inNewTab")}</p>}
        {ahead && (
          <p className="text-error-ink mt-2 text-sm" data-quick-blocking>
            {t("command.ahead")}
          </p>
        )}
      </div>
    </div>
  );
}
