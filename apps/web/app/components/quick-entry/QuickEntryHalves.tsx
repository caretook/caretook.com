import type { QuickEntrySize } from "./QuickEntryBox";
import type { useQuickEntry } from "./useQuickEntry";

import { jot } from "@caretook/data/i18n";
import { ChipGroup } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

/**
 * A question for each half typed or said after a reading ("172 and a half"), under the field: is it 172.5? Save
 * waits for the answer, so unlike the microphone's questions these aren't muted. Either answer changes the line.
 */
export function QuickEntryHalves({
  q,
  size,
}: {
  q: Pick<ReturnType<typeof useQuickEntry>, "halves" | "answerHalf">;
  size: QuickEntrySize;
}) {
  const t = useText(jot);
  if (!q.halves.length) return null;
  return (
    <div className={`space-y-2 ${size === "lg" ? "text-base" : "text-sm"}`}>
      {q.halves.map((asked) => {
        const label = t("heard.isThat", { name: asked.half });
        return (
          <div key={`${asked.start}:${asked.heard}`} className="space-y-1.5" data-quick-doubt="half">
            <p>{label}</p>
            <ChipGroup
              label={label}
              actions={[
                {
                  id: "half",
                  label: t("heard.yes", { name: asked.half }),
                  onPress: () => q.answerHalf(asked, asked.half),
                },
                {
                  id: "whole",
                  label: t("heard.no", { name: asked.whole }),
                  onPress: () => q.answerHalf(asked, asked.whole),
                },
              ]}
            />
          </div>
        );
      })}
    </div>
  );
}
