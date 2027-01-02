import type { ScannedNutrition } from "@caretook/data/domain";
import type { ComponentProps } from "react";
import type { ReviewSaved, ReviewTable } from "~/components/scan";
import type { MySettings } from "~/lib/app-shell/me";
import type { RecentAction } from "~/lib/app-shell/recentActions";
import type { ReviewRow } from "~/lib/scan/reviewRows";
import type { ScanPicture } from "~/lib/scan/scanFound";
import type { FoodField } from "~/lib/timeline/nutritionCheck";

import { nutritionText, scan, timelineForms } from "@caretook/data/i18n";
import { useState } from "react";
import { flushSync } from "react-dom";
import { IngredientTable } from "~/components/medications/IngredientTable";
import { RetakePhoto, ScanReview } from "~/components/scan";
import { Chevron } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { useCachedSettings } from "~/lib/app-shell/me";
import { formatDay, formatTime } from "~/lib/core/format";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { getSync } from "~/lib/sync";
import { addScannedNutrition } from "~/lib/timeline/addScannedNutrition";
import {
  acceptFood,
  checkedFood,
  foodAsk,
  foodQuestions,
  foodRow,
  foodRules,
  hadWord,
  isNutrient,
  isOffered,
  LATER,
  NUTRIENT_KEYS,
  printedFood,
} from "~/lib/timeline/nutritionCheck";
import { useNutritionTitles } from "~/lib/timeline/nutritionTitles.sync";
import { useFoodList } from "~/lib/timeline/useFoodList";

type Review = ComponentProps<typeof ScanReview<FoodField>>;
const NONE: readonly ScanPicture[] = [];

/**
 * One scanned food or drink's quick check: the shared review (`ScanReview`) with the package as its one row, as a
 * medicine's label has its own (`MedicationLabelCheck`). It asks what it is and how much they had, each with a few
 * answers over the printed row, and any number that wasn't read surely; the panel's numbers stand in the one table of
 * amounts (`IngredientTable`), one serving's as printed. Adding makes one nutrition entry of what was had.
 */
export function NutritionLabelCheck({
  shown,
  ...check
}: Omit<FoodCheckProps, "titles" | "units" | "save"> & {
  /** The screen shows the save's Undo itself (a line in Jot), so there is no toast. */
  shown?: (action: RecentAction) => void;
}) {
  const group = useGroup();
  const { units } = useCachedSettings(group.userId);
  return (
    <FoodCheck
      {...check}
      titles={useNutritionTitles(group.id)}
      units={units}
      save={async (food) => {
        const saved = await addScannedNutrition(getSync(), group.id, food, !!shown);
        if ("failed" in saved) return saved;
        shown?.(saved.action);
        return { ok: true };
      }}
    />
  );
}

type FoodCheckProps = {
  scanned: ScannedNutrition;
  /** The photo of the panel, where there is one: each number's question shows its row. */
  pictures?: readonly ScanPicture[];
  /** That of its front, where it was taken first: the name's question shows its words. */
  front?: ScanPicture;
  /** The foods and drinks the group has logged, by the names it gave them. */
  titles: ReturnType<typeof useNutritionTitles>;
  units: MySettings["units"];
  save: (food: NonNullable<ReturnType<typeof checkedFood>>) => Promise<ReviewSaved>;
  onSaved: () => void;
  /** Its panel is photographed again: the check as it stands, for `retakenFood`. Left out where no camera is. */
  onRetake?: (row: ReviewRow<FoodField>) => void;
} & Pick<Review, "step" | "kept" | "held" | "keep" | "onSkip" | "onCancel" | "readAs">;

/**
 * The check as it is drawn, for no group: `save` does the rest. On its own it is the label check's
 * (routes/dev/scan-check), which shows it and saves no food; `onRows` tells it each change.
 */
export function FoodCheck({
  scanned,
  pictures: panel = NONE,
  front,
  titles,
  units,
  save,
  onSaved,
  onRetake,
  ...walk
}: FoodCheckProps & Pick<Review, "onRows">) {
  const t = useText(scan);
  const named = useText(nutritionText);
  const form = useText(timelineForms);
  const words = useWords();
  const around = { titles, listed: useFoodList(), units, words };
  // One list for good: its pieces are cut once.
  const [pictures] = useState(() => (front ? [...panel, front] : panel));
  const [found] = useState(() => [foodRow(scanned, new Date())]);
  const nameOf = (key: FoodField) => (isNutrient(key) ? named(`nutrient.${key}`) : "");
  /** The nutrients the scan never saw have lines too, to add one. */
  const [restOpen, setRestOpen] = useState(false);
  /** Their lines come in over the one tapped: it stays under the finger (the iPhone holds no scroll by itself). */
  const turnRest = (tapped: HTMLElement) => {
    const was = tapped.getBoundingClientRect().top;
    flushSync(() => setRestOpen(!restOpen));
    const scroller = tapped.closest<HTMLElement>("[data-scan-scroll]");
    if (scroller) scroller.scrollTop += tapped.getBoundingClientRect().top - was;
  };
  /** A name within a sentence: Spanish writes it small. */
  const inList = (name: string) =>
    words.language === "es" ? name.charAt(0).toLowerCase() + name.slice(1) : name;
  const inTable = (key: FoodField) => scanned.panel && !scanned.unread && isNutrient(key);

  const table = (row: ReviewRow<FoodField>, at: ReviewTable<FoodField>) => {
    const { values: opened, unsure: asked } = found[0]!.reading;
    const left = NUTRIENT_KEYS.filter((key) => row.unsure.includes(key)).length;
    /**
     * A small panel leaves some out: no line stands for what it never showed, until the person wants to add it. One
     * being asked stays, folded too: its box may hold what nobody confirmed yet.
     */
    const isSeen = (key: FoodField) =>
      !!row.values[key] ||
      !!opened[key] ||
      asked.includes(key) ||
      row.unsure.includes(key) ||
      at.asking?.key === key;
    const notSeen = NUTRIENT_KEYS.filter((key) => !isSeen(key) && !scanned.insignificant?.includes(key));
    const underOf = (key: FoodField) => {
      const value = row.values[key];
      if (row.unsure.includes(key)) return t(value ? "check.table.notSure" : "check.table.notRead");
      if (value !== opened[key]) {
        const how = isOffered(scanned, row, key, around) ? "picked" : "typed";
        return t(value ? `check.table.${how}` : "check.table.left");
      }
      return value || !asked.includes(key) ? undefined : t("check.table.notRead");
    };
    return (
      <>
        <div className="flex items-center gap-1">
          <button
            type="button"
            className="motion-colors hover:bg-base-200 rounded-field flex min-h-12 min-w-0 grow items-center gap-2 text-start"
            aria-expanded={at.open}
            disabled={at.disabled}
            data-scan-table-fold=""
            onClick={at.onToggle}
          >
            <span className="min-w-0 grow">
              {t("food.table", { count: NUTRIENT_KEYS.filter((key) => row.values[key]).length })}
              {left > 0 && <span className="text-muted">{` · ${t("review.toCheck", { count: left })}`}</span>}
            </span>
            <Chevron open={at.open} closed="down" />
          </button>
          {onRetake && (
            <RetakePhoto first={!panel.length} disabled={at.disabled} onPress={() => onRetake(row)} />
          )}
        </div>
        {at.open && (
          <IngredientTable
            className="pb-2"
            heads={{ name: t("food.nutrient"), amount: t("food.perServing") }}
            disabled={at.disabled}
            onTap={(key) => at.onAsk(key as FoodField)}
            lines={NUTRIENT_KEYS.filter((key) => restOpen || isSeen(key)).map((key) => ({
              key,
              name: nameOf(key),
              amount: row.values[key] ?? "",
              thing: `value-${key}`,
              under: underOf(key),
              look: row.unsure.includes(key),
              ...(at.asking?.key === key && { open: at.asking.card }),
            }))}
          />
        )}
        {at.open && notSeen.length > 0 && (
          <button
            type="button"
            className="motion-colors hover:bg-base-200 rounded-field text-muted flex min-h-11 w-full items-center gap-2 py-2 text-start text-sm"
            aria-expanded={restOpen}
            disabled={at.disabled}
            data-scan-not-seen={notSeen.length}
            onClick={(e) => turnRest(e.currentTarget)}
          >
            <span className="min-w-0 grow">
              {t("food.notSeen", { names: notSeen.map((key) => inList(nameOf(key))).join(", ") })}
            </span>
            <Chevron open={restOpen} closed="down" />
          </button>
        )}
      </>
    );
  };

  return (
    <ScanReview
      {...walk}
      found={found}
      rules={foodRules}
      accept={acceptFood}
      one={{
        also: (fields) => t("check.also", { fields }),
        here: () => null,
        doubt: t("check.doubt"),
        from: t("check.from"),
        questions: (row) => foodQuestions(scanned, row, around),
        later: LATER,
        table: {
          holds: (_, key) => inTable(key),
          ask: (row, key) => (inTable(key) ? foodAsk(scanned, row, key, around) : null),
          show: table,
          pictures,
          printed: printedFood(scanned).map((row) => ({
            ...row,
            ...(row.key === "name" && { apart: true as const }),
            ...(pictures.length > 1 && { photo: row.key === "name" ? pictures.length - 1 : 0 }),
          })),
        },
      }}
      fields={[
        { key: "had", label: t("food.had"), say: (value) => hadWord(value, words) },
        { key: "name", label: t("food.name") },
        { key: "serving", label: named("serving") },
        { key: "calories", label: t("food.calories"), input: "number" },
        { key: "volume", label: t("food.volume"), shows: ({ item, volume }) => item === "drink" && !!volume },
        {
          key: "item",
          label: form("fields.item"),
          options: (["food", "drink"] as const).map((value) => ({ value, label: named(`item.${value}`) })),
        },
        {
          key: "at",
          label: t("food.at"),
          input: "moment",
          say: (value) => `${formatDay(value)}, ${formatTime(value)}`,
        },
      ]}
      words={{
        title: t("food.title"),
        add: () => form("actions.addToTimeline"),
        summary: ({ name, had }) =>
          [name ?? form("fields.item"), had && hadWord(had, words)].filter(Boolean).join(" · "),
        note: () => (scanned.unread === "columns" ? t("food.columns") : null),
      }}
      save={async ([row]) => {
        const food = row && checkedFood(row);
        if (!food) return { failed: t("review.refused") };
        return save(food);
      }}
      onSaved={onSaved}
    />
  );
}
