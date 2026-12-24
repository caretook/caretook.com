import type { LabKey, ScanRow } from "@caretook/data/domain";
import type { LabFlag } from "@caretook/data/schema";
import type { ReviewRules } from "~/lib/scan/reviewRows";
import type { LiveEntry } from "./useLiveEntry";

import { dayStart } from "@caretook/data/domain";
import { common, entrySections, scan, vitalText } from "@caretook/data/i18n";
import { isLabResultsDetails, labTestKey } from "@caretook/data/schema";
import { useState } from "react";
import { ScanReview, ScanScreen } from "~/components/scan";
import { recordAction } from "~/lib/app-shell/recentActions";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { getSync } from "~/lib/sync";
import { updateEntry } from "~/lib/timeline/timeline.sync";
import { numberMarks } from "./labResultsForm";
import { checkLabRows, isLabHere, labReader, labReviewFields, planLabSave } from "./labScan";

type Listed = { found: ScanRow<LabKey>[]; pages?: { read: number; pages: number } };

/**
 * The scan of a lab report into this entry's values: a PDF or pasted text on the website, a photo too in the
 * apps. What was found is checked row by row, each with its printed line; Save adds the ticked rows after the
 * values the entry has, and a new entry takes the report's day. One Undo puts the values back as they were;
 * the entry stays. Nothing is saved before Save. Loaded only when it opens.
 */
export default function LabReportScan({
  live,
  groupId,
  onDone,
}: {
  live: Pick<LiveEntry, "entry" | "isNew" | "commitResults" | "changeSchedule">;
  groupId: string;
  /** Saved or called off: the scan is over. */
  onDone: () => void;
}) {
  const said = useText(scan);
  const t = useText(entrySections);
  const kit = useText(common);
  const flags = useText(vitalText);
  const { locale } = useWords();
  const [marks] = useState(() => numberMarks(locale));
  const [listed, setListed] = useState<Listed | null>(null);
  const { entry } = live;
  // As the review opened: what it calls "already here" doesn't change under the person.
  const [results] = useState(() => (isLabResultsDetails(entry.details) ? entry.details.results : []));
  const flagWord = (flag: LabFlag) => flags(`lab.${flag}`);

  if (!listed)
    return (
      <ScanScreen
        readers={[labReader]}
        words={{ title: said("labs.title"), how: said("labs.how"), nothing: said("labs.nothing") }}
        onDone={({ readings, pages }) => {
          const first = readings[0];
          if (first?.rows !== "many") return onDone();
          setListed({ found: checkLabRows(first.found, marks), pages });
        }}
        onCancel={onDone}
      />
    );

  const rules: ReviewRules<LabKey> = {
    name: "name",
    isHere: (values) => (isLabHere(values, results) ? "here" : false),
    same: ({ name, day }) => (name?.trim() ? `${labTestKey(name)}\n${day ?? ""}` : ""),
  };
  return (
    <ScanReview
      found={listed.found}
      pages={listed.pages}
      rules={rules}
      fields={labReviewFields((field) => t(`labResults.${field}`), flagWord)}
      words={{
        title: said("labs.found"),
        add: (count) => said("labs.save", { count }),
        summary: ({ name }) => name ?? "",
        detail: ({ result, unit, low, high, rangeText, flag }) =>
          [
            [result, unit].filter(Boolean).join(" "),
            low || high
              ? said("labs.range", { range: [low, high].filter(Boolean).join(" – ") })
              : rangeText && said("labs.range", { range: rangeText }),
            (flag === "low" || flag === "high" || flag === "abnormal") && flagWord(flag),
          ]
            .filter(Boolean)
            .join(" · ") || null,
      }}
      save={async (rows) => {
        const plan = planLabSave({
          ticked: rows,
          entry: { isNew: live.isNew, results },
          marks,
          words: {
            thousands: t("labResults.thousands"),
            notNumber: t("labResults.notNumber"),
            generic: kit("errors.generic"),
            tooMany: said("labs.tooMany"),
          },
        });
        if ("failed" in plan) return plan;
        if (plan.day)
          live.changeSchedule({
            occurredAt: new Date(dayStart(plan.day, entry.timeZone)).toISOString(),
            endsAt: null,
            allDay: true,
          });
        // The save's one Undo is recorded here: the field save's own would be a second line.
        if (!(await live.commitResults(plan.mine, { undo: false })))
          return { failed: said("review.refused") };
        recordAction({
          groupId,
          label: said("labs.added", { count: plan.added }),
          toastData: { "data-labs-scanned": String(plan.added) },
          undo: () =>
            updateEntry(
              getSync(),
              entry.id,
              { details: results.length ? { results } : null },
              { detach: true },
            ),
        });
        return { ok: true };
      }}
      onSaved={onDone}
      onCancel={onDone}
    />
  );
}
