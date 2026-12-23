import type { LocalProvider, ProviderRow } from "~/lib/providers/providers.sync";

import { MapPin } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { entrySections as sectionText } from "@caretook/data/i18n";
import { TIMELINE_LIMITS } from "@caretook/data/schema";
import { ContactActions } from "~/components/providers";
import { Field } from "~/components/ui";
import { ComboBox } from "~/components/ui/combobox";
import { useGroup } from "~/lib/app-shell/group";
import { placeMapAction, shownPlace } from "~/lib/appointments/entryPlace";
import { useText } from "~/lib/i18n/useText";
import { useLiveQuery } from "~/lib/sync";
import { entryProvidersQuery, providersQuery, toProviders } from "~/lib/providers/providers.sync";
import { EntrySection } from "./EntrySection";
import { usePlaceSuggestions } from "./usePlaceSuggestions";

/** The contacts before the first read: the section waits for them, so "None" never flashes before a contact's address. */
const NOT_READ_YET: ProviderRow[] = [];

type PlaceProps = {
  /** The stored place. */
  place: string | null;
  canWrite: boolean;
  /** Called with the trimmed text (null for empty) to save; resolves to whether it was. */
  onCommit: (place: string | null) => Promise<boolean>;
};

/**
 * The entry page's Going to section (`data-region="place"`, events): where the
 * appointment is, typed or from a linked contact (`EntryPlaceRow`). It starts
 * open when there's a place, so its map action is one tap away. With none, a
 * writer sees "None", closed, and a viewer sees no section. `editRevision`
 * remounts the row alone: the section stays open through an edit.
 */
export function EntryPlaceSection({
  entryId,
  editRevision,
  ...row
}: PlaceProps & { entryId: string; editRevision: number }) {
  const t = useText(sectionText);
  const query = entryProvidersQuery(entryId);
  const rows = useLiveQuery<ProviderRow>(query.sql, query.params, NOT_READ_YET);
  const providers = useMemo(() => toProviders(rows), [rows]);
  const { id: groupId } = useGroup();
  const groupQuery = useMemo(() => providersQuery(groupId), [groupId]);
  const groupRows = useLiveQuery<ProviderRow>(groupQuery.sql, groupQuery.params, NOT_READ_YET);
  const groupProviders = useMemo(() => toProviders(groupRows), [groupRows]);
  const shown = shownPlace(row.place, providers, groupProviders);
  if (!shown && (rows === NOT_READ_YET || groupRows === NOT_READ_YET)) return null;
  return (
    <EntrySection
      region="place"
      title={t("place.title")}
      empty={!shown}
      showEmpty={row.canWrite}
      goesEmpty
      defaultOpen
      summary={shown && <span className="truncate">{shown.text}</span>}
    >
      <EntryPlaceRow key={editRevision} {...row} providers={providers} groupProviders={groupProviders} />
    </EntrySection>
  );
}

/**
 * Where an event is. With
 * nothing typed it shows the first linked provider's place, greyed, "from
 * <provider>". Writers pick from the group's records or type a place (saved on
 * a pick, Enter or leaving; an empty field goes back to the default). A place
 * that arrives meanwhile shows at once and stays, unless something is typed:
 * that wins on leaving. A save that fails is tried again on leaving. Either
 * has a map action. Viewers see the place, or nothing when there's none.
 * A long place wraps, and the field keeps a stored address's line breaks, so
 * saving an edit never runs its lines together.
 */
function EntryPlaceRow({
  place,
  canWrite,
  onCommit,
  providers,
  groupProviders,
}: PlaceProps & {
  /** The event's linked contacts. */
  providers: LocalProvider[];
  /** The group's contacts, for a clinician's places and the suggestions. */
  groupProviders: LocalProvider[];
}) {
  const t = useText(sectionText);
  const fallback = shownPlace(null, providers, groupProviders);

  const stored = place ?? "";
  const [text, setText] = useState(stored);
  // Whether `text` was typed and not yet saved: a pick, or what the store gave, isn't.
  const [dirty, setDirty] = useState(false);
  const row = useRef<HTMLDivElement>(null);
  // The save last made, until another place is stored.
  const [sent, setSent] = useState<{ text: string; failed: boolean } | null>(null);
  const [lastStored, setLastStored] = useState(stored);
  if (stored !== lastStored) {
    setLastStored(stored);
    // Not ours (a draft's own place shows as stored before its save is done): nothing of it to retry.
    if (stored !== sent?.text) setSent(null);
    // Someone else changed it: show theirs unless something is typed.
    if (!dirty) setText(stored);
  }
  // What the place is, or is about to be.
  const current = sent && !sent.failed ? sent.text : stored;

  // Until the text changes, the list offers everything.
  const typed = dirty ? text : "";
  const suggestions = usePlaceSuggestions({ linked: providers, groupProviders, typed });
  const options = suggestions.map((s) => ({ id: s.id, label: s.name, description: s.address }));

  const shown = shownPlace(text, providers, groupProviders);
  const action = placeMapAction(shown);
  const from = shown?.from && (
    <span className="text-faint text-xs">{t("place.from", { provider: shown.from })}</span>
  );

  if (!canWrite) {
    if (!shown) return null;
    return (
      <div className="flex items-center gap-1.5 text-sm" data-place>
        <MapPin className="text-faint size-4 shrink-0" aria-hidden="true" />
        <span className={`min-w-0 break-words ${shown.from ? "text-muted" : ""}`}>
          <span className="sr-only">{t("place.prefix")} </span>
          {shown.text} {from}
        </span>
        {action && <ContactActions actions={[action]} />}
      </div>
    );
  }

  const commit = async (value: string) => {
    const next = value.trim().slice(0, TIMELINE_LIMITS.place);
    setText(next);
    setDirty(false);
    if (next === current && !(sent?.failed && next === sent.text)) return;
    const saving = { text: next, failed: false };
    setSent(saving);
    let saved = false;
    try {
      saved = await onCommit(next || null);
    } finally {
      if (!saved) setSent((last) => (last === saving ? { text: next, failed: true } : last));
    }
  };

  // Leaving the field saves its text and closes the list. Once the event is over: the combo box is still handling it.
  const leave = () => queueMicrotask(() => row.current?.querySelector("textarea")?.blur());

  return (
    <div
      ref={row}
      className="flex items-center gap-1.5"
      data-place
      // Enter with no choice highlighted leaves the field (the field's own keys only: the map link
      // is in here too), rather than breaking the line. Caught on the way down: the combo box keeps
      // its keys from bubbling.
      onKeyDownCapture={(e) => {
        if (e.key !== "Enter" || !(e.target instanceof HTMLTextAreaElement)) return;
        if (e.target.getAttribute("aria-activedescendant")) return;
        e.preventDefault();
        leave();
      }}
    >
      <MapPin className="text-faint size-4 shrink-0" aria-hidden="true" />
      <Field label={t("place.label")} labelHidden className="min-w-0 flex-1">
        {(control) => (
          <ComboBox
            multiline
            label={t("place.label")}
            placeholder={fallback ? fallback.text : t("place.add")}
            options={options}
            inputValue={text}
            onInputChange={(next) => {
              if (next === text) return;
              setText(next);
              setDirty(next !== current);
            }}
            onSelect={(id) => {
              const picked = suggestions.find((s) => s.id === id);
              if (picked) void commit(picked.text);
            }}
            {...(typed.trim() && { onCreate: leave })}
            emptyText={t("place.none")}
            onClose={(reason) => {
              if (reason === "blur" && (dirty || sent?.failed)) void commit(text);
            }}
            control={{
              ...control,
              maxLength: TIMELINE_LIMITS.place,
              enterKeyHint: "done",
              className:
                "textarea textarea-ghost textarea-sm field-sizing-content -ml-1 h-auto min-h-0 w-full resize-none px-1 py-0.5 text-sm",
            }}
          />
        )}
      </Field>
      {!text.trim() && from}
      {action && <ContactActions actions={[action]} />}
    </div>
  );
}
