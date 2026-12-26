import type { GroupSetupFacts, GroupSetupStep } from "~/lib/app-shell/groupSetup";

import { setup } from "@caretook/data/i18n";
import { CheckCircle2, Circle } from "lucide-react";
import { Link } from "react-router";
import { ICON } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { GROUP_SETUP_STEPS, groupSetupSteps } from "~/lib/app-shell/groupSetup";
import { useText } from "~/lib/i18n/useText";

/**
 * Where the flow is: each step, done (ticked from the group's
 * synced data) or not, the current one marked. Each is a link, so any step
 * can be skipped to.
 */
export function SetupProgress({
  groupId,
  facts,
  current,
}: {
  groupId: string;
  facts: GroupSetupFacts;
  current: GroupSetupStep | null;
}) {
  const t = useText(setup);
  const done = new Map(groupSetupSteps(facts).map((s) => [s.id, s.done]));
  const at = current ? GROUP_SETUP_STEPS.indexOf(current) + 1 : 0;
  return (
    <nav aria-label={t("progress.label")} data-setup-progress="">
      {at > 0 && (
        <p className="text-muted text-sm">{t("progress.step", { at, total: GROUP_SETUP_STEPS.length })}</p>
      )}
      <ol className="flex flex-wrap gap-x-4">
        {GROUP_SETUP_STEPS.map((step) => {
          const isDone = done.get(step) ?? false;
          const Icon = isDone ? CheckCircle2 : Circle;
          return (
            <li key={step} data-setup-step={step} data-done={isDone ? "" : undefined}>
              <Link
                to={appUrls.setup(groupId, step)}
                aria-current={step === current ? "step" : undefined}
                className="inline-flex min-h-11 items-center gap-1.5 text-sm aria-[current=step]:font-semibold"
              >
                <Icon
                  aria-hidden="true"
                  className={`${ICON} shrink-0 ${isDone ? "text-success" : "text-faint"}`}
                />
                {t(`steps.${step}.label`)}
                {isDone && <span className="sr-only"> {t("progress.done")}</span>}
              </Link>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
