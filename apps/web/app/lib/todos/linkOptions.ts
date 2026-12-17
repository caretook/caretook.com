import type { Words } from "@caretook/data/i18n";
import type { ProviderStatus, ProviderType, TimelineEntryKind } from "@caretook/data/schema";
import type { PickableEvent } from "../../routes/app/groups/todos/todoLinks";

import { upcomingTitle } from "../appointments/upcomingLabels";
import { eventWhen } from "../../routes/app/groups/todos/todoLinks";
import { dayNames, linkedEntryName } from "./entryTodoDisplay";
import { dayLabel, foldSearchText } from "@caretook/data/domain";
import { labelWords, todos as todoText } from "@caretook/data/i18n";
import { providerType } from "@caretook/data/labels/providers";
import { activeWords } from "~/lib/i18n/useWords";

// The "Link to…" box's options, pure so web:unit tests them
// (relative imports): what each candidate the link search found says, its
// name and a second line, with what's already linked left out. The search
// itself is `linkSearch.sync.ts`'s.

/** What a todo links to: its provider or medication slot, or an event or a note (a link row; lab results count as a note). */
export type LinkType = "provider" | "medication" | "note" | "event";

/** The box's type chips, in order: All (`null`), then one per type. */
export const linkTypeChips = (
  words: Words = activeWords(),
): readonly { type: LinkType | null; label: string }[] => {
  const t = words.of(todoText);
  return [
    { type: null, label: t("link.chip.all") },
    { type: "provider", label: t("link.chip.provider") },
    { type: "event", label: t("link.chip.event") },
    { type: "medication", label: t("link.chip.medication") },
    { type: "note", label: t("link.chip.note") },
  ];
};

/** The words that name a type when typed first or last (folded: case and accents ignored). */
const TYPE_WORDS: Record<string, LinkType> = {
  provider: "provider",
  providers: "provider",
  doctor: "provider",
  doctors: "provider",
  dr: "provider",
  med: "medication",
  meds: "medication",
  medication: "medication",
  medications: "medication",
  event: "event",
  events: "event",
  appt: "event",
  appts: "event",
  appointment: "event",
  appointments: "event",
  note: "note",
  notes: "note",
};

const typeOfWord = (word: string | undefined): LinkType | null =>
  word === undefined ? null : (TYPE_WORDS[foldSearchText(word).replace(/\.$/, "")] ?? null);

/**
 * A type word typed with the search ("provider lee", "lee meds", "Dr. Lee"):
 * the first word, else the last, when it names a type (`TYPE_WORDS`), with
 * the rest of the text to search. A word alone names its type and leaves
 * nothing to search. No type word: `{ type: null, rest: text }`.
 */
export const linkTypeWord = (text: string): { type: LinkType | null; rest: string } => {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const first = typeOfWord(words[0]);
  if (first) return { type: first, rest: words.slice(1).join(" ") };
  const last = typeOfWord(words.at(-1));
  if (last) return { type: last, rest: words.slice(0, -1).join(" ") };
  return { type: null, rest: text };
};

/** A pick in the box. */
export type LinkPick = { type: LinkType; id: string };

/** A provider as the box shows it. */
export type LinkableProvider = {
  type: ProviderType;
  name: string;
  specialty: string | null;
  status: ProviderStatus;
  /** Its practice's name, when it has a live one. */
  practiceName: string | null;
};

/** A medication as the box shows it. */
export type LinkableMedication = { name: string; strength: string | null; status: string };

/** A note, or lab results, as the box shows it: `text` is its document's (its first line names an untitled one). */
export type LinkableNote = {
  kind: TimelineEntryKind;
  title: string | null;
  occurredAt: string;
  text: string | null;
};

/** One thing the link search found, with the row it shows. */
export type LinkCandidate =
  | { type: "provider"; id: string; provider: LinkableProvider }
  | { type: "medication"; id: string; medication: LinkableMedication }
  | { type: "event"; id: string; event: PickableEvent }
  | { type: "note"; id: string; note: LinkableNote };

/** One option in the box: its name, a second line, and for the icon a provider's type or a note's kind. */
export type LinkOption = {
  id: string;
  type: LinkType;
  label: string;
  description: string;
  providerType?: ProviderType;
  entryKind?: TimelineEntryKind;
};

type Where = { locale?: string; timeZone?: string };

const joined = (parts: readonly (string | null | undefined | false)[]) => parts.filter(Boolean).join(" · ");

const optionOf = (candidate: LinkCandidate, now: Date, where: Where, words: Words): LinkOption => {
  const t = words.of(todoText);
  switch (candidate.type) {
    case "provider": {
      const p = candidate.provider;
      return {
        id: candidate.id,
        type: "provider",
        label: p.name,
        description: joined([
          p.specialty?.trim() || labelWords({ providerType }, p.type, words),
          p.practiceName,
          p.status === "past" && t("link.past"),
        ]),
        providerType: p.type,
      };
    }
    case "medication": {
      const m = candidate.medication;
      return {
        id: candidate.id,
        type: "medication",
        label: m.name,
        description:
          joined([m.strength?.trim(), m.status !== "current" && t("link.stopped")]) || t("link.medication"),
      };
    }
    case "event":
      return {
        id: candidate.id,
        type: "event",
        label: upcomingTitle(candidate.event),
        description: eventWhen(candidate.event, now, where, words),
      };
    case "note": {
      const n = candidate.note;
      const zone = where.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
      return {
        id: candidate.id,
        type: "note",
        label: linkedEntryName(n, n.text, words),
        description: dayLabel(n.occurredAt, zone, now, where.locale ?? words.locale, dayNames(words)),
        entryKind: n.kind,
      };
    }
  }
};

/**
 * The box's options for the link search's candidates, in their order, each
 * named and with its second line: an event's when ("Tomorrow 10:30 AM"), a
 * provider's specialty or type, its practice, and "Past"; a medication's
 * strength ("Stopped" once stopped); a note's day. The ids in `linked`
 * (what the todo links already) are left out.
 */
export const linkOptions = (
  candidates: readonly LinkCandidate[],
  now: Date,
  { linked = [], ...where }: Where & { linked?: readonly string[] } = {},
  words: Words = activeWords(),
): LinkOption[] => {
  const skip = new Set(linked);
  return candidates.filter((c) => !skip.has(c.id)).map((c) => optionOf(c, now, where, words));
};

// --- Suggestions (B-947) -----------------------------------------------------

/** How many upcoming events the empty box suggests. */
export const SUGGESTED_UPCOMING = 3;
/** How many recently viewed records the empty box suggests. */
export const SUGGESTED_RECENT = 5;

/**
 * What the empty box suggests, in order: the record it was opened from
 * (`cameFrom`: the page the sheet came from), then the next
 * `SUGGESTED_UPCOMING` of the `upcoming` events (soonest first), then the
 * last `SUGGESTED_RECENT` of the `recent`ly viewed (newest first). Each
 * once (where it first comes), what's `linked` already left out, and only
 * the chip's `type` when one is on; the counts are of what's left.
 */
export const linkSuggestions = ({
  cameFrom = null,
  upcoming = [],
  recent = [],
  linked = [],
  type = null,
}: {
  cameFrom?: LinkPick | null;
  upcoming?: readonly LinkPick[];
  recent?: readonly LinkPick[];
  linked?: readonly string[];
  type?: LinkType | null;
}): LinkPick[] => {
  const seen = new Set(linked);
  const take = (picks: readonly LinkPick[], limit: number) => {
    const kept: LinkPick[] = [];
    for (const pick of picks) {
      if (kept.length >= limit) break;
      if (seen.has(pick.id) || (type !== null && pick.type !== type)) continue;
      seen.add(pick.id);
      kept.push({ type: pick.type, id: pick.id });
    }
    return kept;
  };
  return [
    ...take(cameFrom ? [cameFrom] : [], 1),
    ...take(upcoming, SUGGESTED_UPCOMING),
    ...take(recent, SUGGESTED_RECENT),
  ];
};
