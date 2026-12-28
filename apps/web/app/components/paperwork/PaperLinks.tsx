import type { LocalProvider } from "~/lib/providers/providers.sync";
import type { EntryRow } from "~/lib/timeline/timeline.sync";
import type { LinkedContactRow } from "~/lib/paperwork/paperEvents.sync";

import { entrySections, scan } from "@caretook/data/i18n";
import { DEFAULT_UNITS } from "@caretook/data/schema";
import { CalendarPlus, Check, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { entryChoiceLabel, EventLinkPicker } from "~/components/entry";
import { Button, ChipGroup } from "~/components/ui";
import { ComboBox } from "~/components/ui/combobox";
import { useGroup } from "~/lib/app-shell/group";
import { useLanguage, useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { eventByIdQuery, eventContactsQuery, toSuggestedEvents } from "~/lib/paperwork/paperEvents.sync";
import { visitFor } from "~/lib/paperwork/paperSuggest";
import { pickerOptions } from "~/lib/providers/providerPicker";
import { useLiveRows } from "~/lib/sync/useLiveRows";
import { linkableEventsNearQuery } from "~/lib/timeline/entryEvents.sync";
import { rowDayLabel } from "~/lib/timeline/entryLabels";
import { toTimelineEntry } from "~/lib/timeline/timeline.sync";

const NO_EVENTS: EntryRow[] = [];
const NO_CONTACTS: LinkedContactRow[] = [];

/**
 * One link: what it is, a chip that takes the suggestion or leaves it (a plus until it is taken, a check from then
 * on: a guess never looks chosen), and Change, which opens `picker` in its place. With no suggestion, `add` alone
 * opens it.
 */
function LinkLine({
  kind,
  label,
  choice,
  add,
  taken,
  onTake,
  picker,
}: {
  kind: "about" | "visit";
  label: string;
  choice: { id: string; label: string } | null;
  add?: string;
  taken: boolean;
  onTake: (id: string | null) => void;
  picker: (close: () => void) => React.ReactNode;
}) {
  const t = useText(scan);
  const [changing, setChanging] = useState(false);
  return (
    <div className="space-y-1.5" data-paper-link={kind} data-taken={taken ? "" : undefined}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="text-muted text-sm">{label}</span>
        {choice && (
          <ChipGroup
            label={label}
            actions={[
              {
                ...choice,
                pressed: taken,
                leading: taken ? (
                  <Check aria-hidden="true" className="size-4 shrink-0" />
                ) : (
                  <Plus aria-hidden="true" className="size-4 shrink-0" />
                ),
                onPress: () => onTake(taken ? null : choice.id),
              },
            ]}
          />
        )}
        <Button
          variant="ghost"
          size="sm"
          icon={choice ? undefined : CalendarPlus}
          expanded={changing}
          aria-label={choice ? t("paper.linkChange", { what: label }) : undefined}
          data-paper-link-change=""
          onClick={() => setChanging((now) => !now)}
        >
          {choice ? t("paper.change") : add}
        </Button>
      </div>
      {changing && picker(() => setChanging(false))}
    </div>
  );
}

/**
 * What a paper may be linked to, suggested over its rows: the contact it is about, and the visit it came from. A
 * suggestion is only that: nothing is linked before its tap, and a second tap leaves it. With no contact to suggest
 * there is no line for one; with no visit, its line says "Add a visit" where the group has any event to pick.
 */
export function PaperLinks({
  entryId,
  day,
  suggested,
  contacts,
  about,
  event,
  onChange,
}: {
  /** The stored paper the check is on: what is linked to it already isn't offered. */
  entryId: string | undefined;
  /** The paper's day; null where none was read, and then no visit is suggested. */
  day: string | null;
  suggested: LocalProvider | null;
  contacts: readonly LocalProvider[];
  about: string | null;
  event: string | null;
  onChange: (taken: { about?: string | null; event?: string | null }) => void;
}) {
  const t = useText(scan);
  const sections = useText(entrySections);
  const words = useWords();
  const language = useLanguage();
  const { id: groupId } = useGroup();
  /** The one last picked by hand: it stays on its chip when it is left again. */
  const [picked, setPicked] = useState<{ about?: string; event?: string }>({});
  const [typed, setTyped] = useState("");

  // The middle of the paper's day, or with no day a moment no event is near: nothing is suggested then.
  const at = `${day ?? "1900-01-01"}T12:00:00Z`;
  const near = linkableEventsNearQuery(groupId, entryId ?? "", { at });
  const nearRows = useLiveRows<EntryRow>(near.sql, near.params, NO_EVENTS).rows;
  const ofEvents = eventContactsQuery(nearRows.map(({ id }) => id));
  const linked = useLiveRows<LinkedContactRow>(ofEvents.sql, ofEvents.params, NO_CONTACTS).rows;
  const chosenEvent = event ?? picked.event ?? "";
  const one = eventByIdQuery(groupId, chosenEvent);
  const chosenRows = useLiveRows<EntryRow>(one.sql, one.params, NO_EVENTS).rows;

  const aboutShown = contacts.find(({ id }) => id === (about ?? picked.about)) ?? suggested;
  const visit = useMemo(
    () => visitFor(day, about ?? suggested?.id ?? null, toSuggestedEvents(nearRows, linked)),
    [day, about, suggested, nearRows, linked],
  );
  const visitRow = chosenRows[0] ?? nearRows.find(({ id }) => id === visit?.id);
  const visitShown = visitRow && toTimelineEntry(visitRow);

  /** What the picker lists first: the events near the paper's day, else near today. */
  const [today] = useState(() => new Date().toISOString());
  const pickNear = { at: day ? at : today };

  if (!aboutShown && !visitShown && !nearRows.length) return null;
  return (
    <div className="space-y-2 pb-1" data-paper-links="">
      {aboutShown && (
        <LinkLine
          kind="about"
          label={t("paper.about")}
          choice={{ id: aboutShown.id, label: aboutShown.name }}
          taken={about === aboutShown.id}
          onTake={(id) => onChange({ about: id })}
          picker={(close) => (
            <div className="w-full max-w-sm">
              <ComboBox
                label={t("paper.aboutFind")}
                placeholder={t("paper.aboutFind")}
                options={pickerOptions(contacts, () => true, typed, {}, words)}
                inputValue={typed}
                onInputChange={setTyped}
                onSelect={(id) => {
                  setTyped("");
                  setPicked((was) => ({ ...was, about: id }));
                  onChange({ about: id });
                  close();
                }}
                emptyText={t("paper.aboutNone")}
                onClose={close}
                focusOnMount
              />
            </div>
          )}
        />
      )}
      {(visitShown || nearRows.length > 0) && (
        <LinkLine
          kind="visit"
          label={t("paper.visit")}
          choice={
            visitShown
              ? {
                  id: visitShown.id,
                  label: `${entryChoiceLabel(visitShown, DEFAULT_UNITS, words, true)}, ${rowDayLabel(visitShown.occurredAt, visitShown.timeZone, new Date(), language)}`,
                }
              : null
          }
          add={t("paper.visitAdd")}
          taken={!!visitShown && event === visitShown.id}
          onTake={(id) => onChange({ event: id })}
          picker={(close) => (
            <EventLinkPicker
              label={sections("entryEvents.picker.label")}
              placeholder={sections("entryEvents.picker.placeholder")}
              noMatch={sections("entryEvents.picker.noMatch")}
              none={sections("entryEvents.picker.none")}
              candidates={(match) => linkableEventsNearQuery(groupId, entryId ?? "", pickNear, match)}
              onPick={(id) => {
                setPicked((was) => ({ ...was, event: id }));
                onChange({ event: id });
                close();
              }}
              onClose={close}
            />
          )}
        />
      )}
    </div>
  );
}
