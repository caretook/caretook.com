import type { ReactNode } from "react";
import type { UsualSuggestion } from "~/lib/assistant/quickEntryPredictions";

import type { DuePass } from "@caretook/data/schema";

import { jot } from "@caretook/data/i18n";
import { givePassText } from "@caretook/data/schema";
import { ChipGroup } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

/**
 * The suggestions popover's body, for an empty box: first the passes due
 * now as one tap each ("Give evening meds (4)": Given all, with Undo), then
 * what the group usually logs around now and your recent lines, as chips
 * that only fill the box (Save is still yours). Every chip closes the
 * popover once it's done.
 */
export function QuickEntrySuggestions({
  usual,
  recent,
  duePasses = [],
  onFill,
  onGivePass,
  passBusy = false,
  close,
}: {
  usual: readonly UsualSuggestion[];
  recent: readonly string[];
  /** Today's named passes due now, offered first (only with `onGivePass`). */
  duePasses?: readonly DuePass[];
  /** Put this in the box and leave the cursor at its end. */
  onFill: (text: string) => void;
  /** Given all for a pass (its chip saves at once). */
  onGivePass?: (pass: DuePass) => void;
  passBusy?: boolean;
  /** Close the popover. */
  close: () => void;
}) {
  const t = useText(jot);
  const fill = (text: string) => {
    onFill(text);
    close();
  };
  return (
    <div className="space-y-3" data-quick-suggestions>
      {onGivePass && duePasses.length > 0 && (
        <Row caption={t("suggest.due")} data="due">
          <ChipGroup
            label={t("suggest.due")}
            actions={duePasses.map((pass) => ({
              id: pass.key,
              label: givePassText(pass),
              onPress: () => {
                if (passBusy) return;
                onGivePass(pass);
                close();
              },
            }))}
          />
        </Row>
      )}
      {usual.length > 0 && (
        <Row caption={t("suggest.usual")} data="usual">
          <ChipGroup
            label={t("suggest.usual")}
            actions={usual.map((s) => ({ id: s.key, label: s.label, onPress: () => fill(s.fill) }))}
          />
        </Row>
      )}
      {recent.length > 0 && (
        <Row caption={t("suggest.recent")} data="recent">
          <ChipGroup
            label={t("suggest.recent")}
            actions={recent.map((line) => ({ id: line, label: line, onPress: () => fill(line) }))}
          />
        </Row>
      )}
    </div>
  );
}

function Row({ caption, data, children }: { caption: string; data: string; children: ReactNode }) {
  return (
    <div className="space-y-1" data-quick-row={data}>
      <p className="text-muted text-xs" aria-hidden="true">
        {caption}
      </p>
      {children}
    </div>
  );
}
