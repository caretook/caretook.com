import type { QuickEntryKind, ActionPreview } from "@caretook/data/schema";
import type { LucideIcon } from "lucide-react";
import type { KindChip } from "~/lib/timeline/entryDisplay";
import type { QuickEntryCard as Card } from "./quickEntryCards";

import { common, jot, labelWords } from "@caretook/data/i18n";
import { quickEntryKind } from "@caretook/data/labels/assistant";
import { Contact, ListTodo, Pencil, PillBottle, X } from "lucide-react";
import { Badge, Button, ChipGroup, IconButton, IconChip } from "~/components/ui";
import { keepUnits } from "~/lib/core/keepUnits";
import { useMessageText } from "~/lib/i18n/errorText";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { KIND_META, TODO_CHIP } from "~/lib/timeline/entryDisplay";
import { QuickEntrySymptomDefault } from "./QuickEntrySymptomDefault";

/**
 * The chip of a card that isn't a timeline entry: a todo (the Todos
 * section's icon), a new medication (the medication list's change chip) or
 * a new contact (the Contacts section's icon).
 */
const OTHER_CHIPS: Record<"todo" | "medication" | "provider", { Icon: LucideIcon } & KindChip> = {
  todo: { Icon: ListTodo, ...TODO_CHIP },
  medication: { Icon: PillBottle, accent: "teal", look: "soft" },
  provider: { Icon: Contact, accent: "indigo", look: "soft" },
};
const chipOf = (kind: QuickEntryKind) =>
  kind === "todo" || kind === "medication" || kind === "provider" ? OTHER_CHIPS[kind] : KIND_META[kind];

/**
 * One part of the line, as it will be saved: its kind, what it says and
 * when, its warnings (red ones stop Save; the answers to one that asks stand
 * right under it, B-4795), the other ways to read it as
 * buttons ("Make it a note"), Edit (the usual sheet, filled in) and Remove.
 * The reading itself is the primary button: it saves as Enter does (every
 * card, "Save all" with several); the chips only switch the reading.
 */
export function QuickEntryCard({
  card,
  preview,
  draftLine,
  error,
  onChoose,
  onSymptomChoice,
  onEdit,
  onRemove,
  onSave,
  canSave,
  count,
}: {
  card: Card;
  preview: ActionPreview;
  /** A card that opens as the draft says so: "Opens to finish · Dr. Elena Alvarez · Wed, Nov 25". */
  draftLine?: string | null;
  error?: string;
  onChoose: (index: number) => void;
  /** A symptom card's answer (`card.symptomDefault`): the catalog's name, or null for "Add new". */
  onSymptomChoice?: (use: string | null) => void;
  onEdit: () => void;
  onRemove: () => void;
  /** What Enter does: saves every card. */
  onSave: () => void;
  /** False while any card blocks or a save is busy. */
  canSave: boolean;
  /** How many cards the line has: with several, the button is "Save all". */
  count: number;
}) {
  const t = useText(jot);
  const c = useText(common);
  const words = useWords();
  const said = useMessageText();
  const { kind } = card.reading;
  const label = labelWords({ quickEntryKind }, kind, words);
  const { Icon, accent, look } = chipOf(kind);
  const blocked = card.blocking.length > 0 || !!error;
  const headingId = `quick-card-${card.key.replace(/[^\w-]/g, "_")}`;
  const chip = ({ index, label }: { index: number; label: string }) => ({
    id: String(index),
    label,
    onPress: () => onChoose(index),
  });
  const saveName =
    count === 1
      ? t("card.add", { label, title: preview.title })
      : t("card.addAll", { count, label, title: preview.title });
  return (
    <li
      className={`rounded-box bg-base-100 border p-3 ${blocked ? "border-error" : "border-base-300"}`}
      data-quick-card={kind}
      aria-labelledby={headingId}
    >
      <div className="flex items-start gap-2">
        <button
          type="button"
          className="rounded-field hover:bg-primary/10 active:bg-primary/15 -m-1 flex min-w-0 flex-1 cursor-pointer items-start gap-2 p-1 text-start disabled:cursor-default disabled:hover:bg-transparent"
          onClick={onSave}
          disabled={!canSave}
          aria-label={saveName}
          data-quick-save-card=""
        >
          <IconChip icon={Icon} accent={accent} look={look} />
          <span className="block min-w-0 flex-1">
            <span id={headingId} className="block text-sm">
              <Badge data-quick-kind="">{label}</Badge>
              {preview.when && <span className="text-muted"> · {preview.when}</span>}
            </span>
            <span className="block font-medium break-words" data-quick-title>
              {keepUnits(preview.title)}
            </span>
            {preview.detail && (
              <span className="text-muted block text-sm break-words" data-quick-detail>
                {keepUnits(preview.detail)}
              </span>
            )}
            {draftLine && (
              <span className="text-muted block text-sm break-words" data-quick-opens-draft>
                {draftLine}
              </span>
            )}
          </span>
        </button>
        <IconButton label={c("kit.remove", { label: `"${card.text}"` })} icon={X} onPress={onRemove} />
      </div>

      {(card.blocking.length > 0 || error) && (
        <ul className="text-error-ink mt-2 space-y-0.5 text-sm" data-quick-blocking>
          {[...card.blocking, ...(error ? [error] : [])].map((m) => (
            <li key={m}>{said(m)}</li>
          ))}
        </ul>
      )}
      {card.answers.length > 0 && (
        <ChipGroup
          label={card.blocking.map(said).join(" ")}
          className="mt-2"
          actions={card.answers.map(chip)}
        />
      )}
      {card.symptomDefault && onSymptomChoice && (
        <QuickEntrySymptomDefault symptom={card.symptomDefault} onChoose={onSymptomChoice} />
      )}
      {card.notices.length > 0 && (
        <ul className="border-warning mt-2 space-y-0.5 border-s-4 ps-2 text-sm" data-quick-notice>
          {card.notices.map((m) => (
            <li key={m}>{said(m)}</li>
          ))}
        </ul>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-2">
        {(card.kindChoices.length > 0 || card.alternatives.length > 0) && (
          <ChipGroup
            label={t("card.otherWays", { text: card.text })}
            actions={[
              // The other amount first: it was one of the question's answers.
              ...card.alternatives.filter((a) => a.amount),
              ...card.kindChoices,
              ...card.alternatives.filter((a) => !a.amount),
            ].map(chip)}
          />
        )}
        <Button
          variant="outlined"
          size="sm"
          icon={Pencil}
          className="ms-auto"
          onClick={onEdit}
          aria-label={t("card.edit", { text: card.text })}
        >
          {c("actions.edit")}
        </Button>
      </div>
    </li>
  );
}
