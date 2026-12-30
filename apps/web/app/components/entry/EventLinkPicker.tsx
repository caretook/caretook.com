import type { Words } from "@caretook/data/i18n";
import type { UnitChoices } from "@caretook/data/schema";
import type { TimelineEntry } from "~/lib/core/rpc";
import type { EntryMedication } from "~/lib/medications/medicationEntries";
import type { EntryProviderLinkRow } from "~/lib/providers/entryProviders";
import type { LinkableRow } from "~/lib/timeline/entryEvents.sync";
import type { EntryCondition, LocalQuery } from "~/lib/timeline/timeline.sync";

import { parseSearch } from "@caretook/data/domain";
import { entries, entrySections, labelWords, timelineFilters } from "@caretook/data/i18n";
import { entryKind } from "@caretook/data/labels/timeline";
import { ingredientsText, medicationCardText } from "@caretook/data/schema";
import { useMemo, useState, useSyncExternalStore } from "react";
import { ComboBox } from "~/components/ui/combobox";
import { useGroup } from "~/lib/app-shell/group";
import { useCachedSettings } from "~/lib/app-shell/me";
import { formatTime, localTimeZone } from "~/lib/core/format";
import { useLanguage, useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { firstLine } from "~/lib/live-notes/liveEntry";
import {
  entryMedication,
  medicationEntryText,
  medicationLabel,
  nameAwaited,
  withMedication,
} from "~/lib/medications/medicationEntries";
import { useGroupEntryMedications } from "~/lib/medications/medicationTimeline.sync";
import { groupLinksByEntry } from "~/lib/providers/entryProviders";
import { windowLinksQuery } from "~/lib/providers/providers.sync";
import { entryMatchCondition, searchIndexStatus, subscribeSearchIndexStatus } from "~/lib/search/search.sync";
import { useFirstSyncDone } from "~/lib/sync";
import { useLiveRows } from "~/lib/sync/useLiveRows";
import { entrySummary, KIND_META } from "~/lib/timeline/entryDisplay";
import { rowDayLabel } from "~/lib/timeline/entryLabels";
import { toTimelineEntry } from "~/lib/timeline/timeline.sync";

const NO_ROWS: LinkableRow[] = [];
const NO_LINKS: EntryProviderLinkRow[] = [];
/** A condition no entry meets: nothing to search with yet. */
const NO_MATCH: EntryCondition = { sql: "0", params: [] };
const serverStatus = () => "preparing" as const;

/**
 * What an entry says in one line, as a choice: a dose's medication and what
 * happened ("Lisinopril 10 mg: Given 1 tablet"; only what happened while the
 * medication may still arrive, `nameAwaited`), else its heading and
 * readings ("Blood pressure 128/82 mmHg"), else its text's first line, else
 * its kind ("Note").
 */
export const entryChoiceLabel = (
  entry: TimelineEntry & { medication?: EntryMedication | null },
  units: UnitChoices,
  words: Words,
  firstSyncDone: boolean,
) => {
  const text = medicationEntryText(entry, words);
  if (text && !text.standalone && !text.removed) {
    const medication = entryMedication(entry);
    return nameAwaited(medication, firstSyncDone)
      ? text.what
      : `${medicationLabel(medication, words)}: ${text.what}`;
  }
  const { heading, readings, body } = entrySummary(entry, units, words);
  return (
    [heading, ...readings].filter(Boolean).join(" · ") ||
    firstLine(body) ||
    labelWords({ entryKind }, entry.kind, words)
  );
};

/**
 * What tells apart the medications the choices name, by id: what is in one
 * (`within`, as its card says), or each ingredient with its strength where two
 * would read the same. None for one whose name says it all.
 */
export const medicationsWithin = (
  medications: readonly (EntryMedication | null | undefined)[],
  words: Words,
): ReadonlyMap<string, string> => {
  const byId = new Map(medications.flatMap((m) => (m && !m.deletedAt ? [[m.id, m] as const] : [])));
  const said = [...byId.values()].map((m) => {
    const { name, within } = medicationCardText(m, words);
    return { m, within, key: JSON.stringify([name, within]) };
  });
  return new Map(
    said.flatMap(({ m, within, key }) => {
      const alike = said.some((other) => other.m !== m && other.key === key);
      const text = alike ? (ingredientsText(m, words) ?? within) : within;
      return text ? [[m.id, text] as const] : [];
    }),
  );
};

/**
 * A link picker between entries and events, the same on both sides: a combo
 * box over the entries `candidates` gives (the closest in time first, at most
 * 20), each with its kind's icon, the entry in a line and its kind, day and
 * time, after what is in a medication its name doesn't say
 * (`medicationsWithin`). An event says its contact in place of its kind, or
 * its day alone with none: every other choice there is an event too (B-4799). Typing narrows them through the device's search index
 * (while it's being prepared, it says so and lists none). The list opens on
 * focus and stays open after a pick, for the next (`staysOpen`): Escape or
 * leaving the field calls `onClose`. Writers only: the caller decides.
 */
export function EventLinkPicker({
  label,
  placeholder,
  noMatch,
  none,
  candidates,
  onPick,
  onClose,
}: {
  label: string;
  placeholder: string;
  /** Typed text matches nothing. */
  noMatch: string;
  /** There's nothing left to link. */
  none: string;
  /** The live query for the choices, narrowed by `match` (on `e.id`) when there's typed text. */
  candidates: (match: EntryCondition | null) => LocalQuery;
  onPick: (entryId: string) => void;
  onClose: (reason: "blur" | "escape") => void;
}) {
  const group = useGroup();
  const sections = useText(entrySections);
  const filters = useText(timelineFilters);
  const kinds = useText(entries);
  const words = useWords();
  const language = useLanguage();
  const { units } = useCachedSettings(group.userId);
  const medicationOf = useGroupEntryMedications(group.id);
  const firstSyncDone = useFirstSyncDone();
  const status = useSyncExternalStore(subscribeSearchIndexStatus, searchIndexStatus, serverStatus);
  const [text, setText] = useState("");
  const typed = text.trim();
  const match = !typed
    ? null
    : status === "ready"
      ? (entryMatchCondition("e.id", group.id, parseSearch(typed)) ?? NO_MATCH)
      : NO_MATCH;
  const query = candidates(match);
  // The previous choices stay up until the next arrive, so typing never flickers the list.
  const { rows } = useLiveRows<LinkableRow>(query.sql, query.params, NO_ROWS);
  const linksSql = useMemo(() => {
    const events = rows.flatMap((row) => (row.kind === "event" ? [row.id] : []));
    return windowLinksQuery({
      sql: "FROM timeline_entry WHERE id IN (SELECT value FROM json_each(?))",
      params: [JSON.stringify(events)],
    });
  }, [rows]);
  const links = useLiveRows<EntryProviderLinkRow>(linksSql.sql, linksSql.params, NO_LINKS);
  const options = useMemo(() => {
    const now = new Date();
    const choices = rows.flatMap((row) => {
      const base = toTimelineEntry(row);
      return base ? [withMedication({ ...base, body: row.text ?? null }, medicationOf)] : [];
    });
    const contacts = groupLinksByEntry(links.rows.filter((link) => !link.deleted_at));
    /** "Mira Lark, MD", "Mira Lark, MD and 1 more", or none: an event's contacts. */
    const contactsOf = (eventId: string) => {
      const [first, ...more] = contacts.get(eventId) ?? [];
      if (!first || !more.length) return first?.name;
      return sections("linkContacts", { name: first.name, count: more.length });
    };
    const within = medicationsWithin(choices.map(entryMedication), words);
    return choices.map((entry) => {
      const day = rowDayLabel(
        entry.occurredAt,
        entry.allDay ? entry.timeZone : localTimeZone(),
        now,
        language,
      );
      const medication = entryMedication(entry);
      const inIt = medication && within.get(medication.id);
      const contact = entry.kind === "event" ? contactsOf(entry.id) : undefined;
      const what = entry.kind === "event" ? contact : labelWords({ entryKind }, entry.kind, words);
      const when = sections("linkWhen", {
        day,
        time: entry.allDay ? kinds("row.allDay") : formatTime(entry.occurredAt, language),
      });
      const { Icon } = KIND_META[entry.kind];
      return {
        id: entry.id,
        label: entryChoiceLabel(entry, units, words, firstSyncDone),
        description: [inIt, what, when].filter(Boolean).join(" · "),
        // As a mark, a line that tells two of one name apart, or names a contact, wraps rather than being cut.
        ...(inIt || contact ? { mark: <Icon className="text-muted size-4 shrink-0" /> } : { icon: Icon }),
      };
    });
  }, [rows, links.rows, medicationOf, firstSyncDone, units, words, language, sections, kinds]);
  const emptyText =
    typed && status === "preparing"
      ? filters("search.preparing")
      : typed && status === "unavailable"
        ? filters("search.unavailable")
        : typed
          ? noMatch
          : none;
  return (
    <div className="w-full max-w-sm" data-event-link-picker="">
      <ComboBox
        label={label}
        placeholder={placeholder}
        options={options}
        inputValue={text}
        onInputChange={setText}
        onSelect={(id) => {
          setText("");
          onPick(id);
        }}
        emptyText={emptyText}
        onClose={onClose}
        focusOnMount
        staysOpen
      />
    </div>
  );
}
