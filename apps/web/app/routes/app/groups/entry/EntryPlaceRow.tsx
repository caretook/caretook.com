import type { ProviderRow } from "~/lib/providers/providers.sync";

import { MapPin } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { entrySections as sectionText } from "@caretook/data/i18n";
import { TIMELINE_LIMITS } from "@caretook/data/schema";
import { ContactActions } from "~/components/providers";
import { ComboBox, Field } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { placeMapAction, shownPlace } from "~/lib/appointments/entryPlace";
import { useText } from "~/lib/i18n/useText";
import { useLiveQuery } from "~/lib/sync";
import { entryProvidersQuery, providersQuery, toProviders } from "~/lib/providers/providers.sync";
import { usePlaceSuggestions } from "./usePlaceSuggestions";

const NO_ROWS: ProviderRow[] = [];

/**
 * The entry header's place region (events): where the appointment is. With
 * nothing typed it shows the first linked provider's place, greyed, "from
 * <provider>". Writers pick from the group's records or type a place (saved on
 * a pick, Enter or leaving; an empty field goes back to the default). Either
 * has a map action. Viewers see the place, or nothing when there's none.
 */
export function EntryPlaceRow({
  entryId,
  place,
  canWrite,
  onCommit,
}: {
  entryId: string;
  /** The stored place. */
  place: string | null;
  canWrite: boolean;
  /** Called with the trimmed text (null for empty) when it differs from `place`. */
  onCommit: (place: string | null) => void;
}) {
  const t = useText(sectionText);
  const query = entryProvidersQuery(entryId);
  const rows = useLiveQuery<ProviderRow>(query.sql, query.params, NO_ROWS);
  const providers = useMemo(() => toProviders(rows), [rows]);
  const { id: groupId } = useGroup();
  const groupQuery = useMemo(() => providersQuery(groupId), [groupId]);
  const groupRows = useLiveQuery<ProviderRow>(groupQuery.sql, groupQuery.params, NO_ROWS);
  const groupProviders = useMemo(() => toProviders(groupRows), [groupRows]);
  const fallback = shownPlace(null, providers, groupProviders);

  const stored = place ?? "";
  const [text, setText] = useState(stored);
  const [editing, setEditing] = useState(false);
  const row = useRef<HTMLDivElement>(null);
  // What was last handed to `onCommit`: a pick followed by leaving saves once.
  const [sent, setSent] = useState(stored);
  // Someone else changed it: show theirs unless we're mid-edit.
  const [lastStored, setLastStored] = useState(stored);
  if (stored !== lastStored) {
    setLastStored(stored);
    setSent(stored);
    if (!editing) setText(stored);
  }

  // Until the text changes, the list offers everything.
  const typed = text === stored ? "" : text;
  const suggestions = usePlaceSuggestions({ linked: providers, groupProviders, typed });
  const options = suggestions.map((s) => ({ id: s.id, label: s.name, description: s.address }));

  const shown = shownPlace(editing ? text : stored, providers, groupProviders);
  const action = placeMapAction(shown);
  const from = shown?.from && (
    <span className="text-faint text-xs">{t("place.from", { provider: shown.from })}</span>
  );

  if (!canWrite) {
    if (!shown) return null;
    return (
      <div className="flex items-center gap-1.5 text-sm" data-place>
        <MapPin className="text-faint size-4 shrink-0" aria-hidden="true" />
        <span className={`min-w-0 ${shown.from ? "text-muted" : ""}`}>
          <span className="sr-only">{t("place.prefix")} </span>
          {shown.text} {from}
        </span>
        {action && <ContactActions actions={[action]} />}
      </div>
    );
  }

  const commit = (value: string) => {
    const next = value.trim().slice(0, TIMELINE_LIMITS.place);
    setText(next);
    setSent(next);
    if (next !== sent) onCommit(next || null);
  };

  // Leaving the field saves its text and closes the list. Once the event is over: the combo box is still handling it.
  const leave = () => queueMicrotask(() => row.current?.querySelector("input")?.blur());

  return (
    <div
      ref={row}
      className="flex items-center gap-1.5"
      data-place
      // The field's own focus and keys only: the map link is in here too.
      onFocus={(e) => {
        if (e.target instanceof HTMLInputElement) setEditing(true);
      }}
      // Enter with no choice highlighted leaves the field. Caught on the way down: the combo box
      // keeps its keys from bubbling.
      onKeyDownCapture={(e) => {
        if (e.key !== "Enter" || !(e.target instanceof HTMLInputElement)) return;
        if (e.target.getAttribute("aria-activedescendant")) return;
        e.preventDefault();
        leave();
      }}
    >
      <MapPin className="text-faint size-4 shrink-0" aria-hidden="true" />
      <Field label={t("place.label")} labelHidden className="min-w-0 flex-1">
        {(control) => (
          <ComboBox
            label={t("place.label")}
            placeholder={fallback ? fallback.text : t("place.add")}
            options={options}
            inputValue={text}
            onInputChange={setText}
            onSelect={(id) => {
              const picked = suggestions.find((s) => s.id === id);
              if (picked) commit(picked.text);
            }}
            {...(typed.trim() && { onCreate: leave })}
            emptyText={t("place.none")}
            onClose={(reason) => {
              if (reason !== "blur") return;
              setEditing(false);
              commit(text);
            }}
            control={{
              ...control,
              maxLength: TIMELINE_LIMITS.place,
              enterKeyHint: "done",
              className: "input input-ghost input-sm -ml-1 h-auto w-full px-1 py-0.5 text-sm",
            }}
          />
        )}
      </Field>
      {!text.trim() && from}
      {action && <ContactActions actions={[action]} />}
    </div>
  );
}
