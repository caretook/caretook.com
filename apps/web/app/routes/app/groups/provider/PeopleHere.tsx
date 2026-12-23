import type { ActionResult } from "~/lib/core/api";
import type { LocalProvider, ProviderRow } from "~/lib/providers/providers.sync";

import { providers } from "@caretook/data/i18n";
import { canBeAt, PROVIDER_LIMITS } from "@caretook/data/schema";
import { Plus } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { ProviderCard } from "~/components/providers";
import { useGroupRecordTags } from "~/components/tags";
import { Button, List, Message, Section, toast } from "~/components/ui";
import { ComboBox } from "~/components/ui/combobox";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { mayEditContact } from "~/lib/providers/contactAccess";
import { compareNames } from "~/lib/providers/providerDirectory";
import { canAddPicked, pickerOptions } from "~/lib/providers/providerPicker";
import { addPersonHere, linkPersonHere, unlinkPersonHere } from "~/lib/providers/peopleHere.sync";
import { peopleHereQuery, providersQuery, toProviders } from "~/lib/providers/providers.sync";
import { getSync, useLiveQuery } from "~/lib/sync";

const NO_ROWS: ProviderRow[] = [];

/**
 * The people (and labs) who work at this place, live, A to Z with past ones
 * last, each its condensed `ProviderCard` with its tags (one live query for
 * the region, never one per row). Writers add someone saved, or a typed name
 * as a new person here, with Undo. With no one here a reader sees nothing.
 */
export function PeopleHere({ place, canWrite }: { place: LocalProvider; canWrite: boolean }) {
  const t = useText(providers);
  const query = peopleHereQuery(place.groupId, place.id);
  const rows = useLiveQuery<ProviderRow>(query.sql, query.params, NO_ROWS);
  const people = useMemo(
    () =>
      toProviders(rows).sort(
        (a, b) => Number(a.status === "past") - Number(b.status === "past") || compareNames(a, b),
      ),
    [rows],
  );
  const tags = useGroupRecordTags(place.groupId, "provider");
  if (people.length === 0 && !canWrite) return null;
  return (
    <Section title={t("peopleHere.title")} id="people" data-people-here="">
      {people.length > 0 && (
        <List>
          {people.map((p) => (
            <ProviderCard key={p.id} provider={p} look="condensed" tags={tags.get(p.id)} />
          ))}
        </List>
      )}
      {canWrite && <AddHere place={place} here={people.map((p) => p.id)} />}
    </Section>
  );
}

/** Add, then in its place the search for who; a pick saves at once and brings the button back. */
function AddHere({ place, here }: { place: LocalProvider; here: readonly string[] }) {
  const t = useText(providers);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const button = useRef<HTMLDivElement>(null);
  const close = (refocus: boolean) => {
    setOpen(false);
    // The box took focus with it: back to Add, once it's there.
    if (refocus) requestAnimationFrame(() => button.current?.querySelector("button")?.focus());
  };
  const report = (res: ActionResult) => setError(res.ok ? null : res.error);

  const save = async (
    name: string,
    write: () => Promise<ActionResult & { undo?: () => Promise<ActionResult> }>,
  ) => {
    close(true);
    const res = await write();
    report(res);
    if (!res.ok) return;
    const { undo } = res;
    toast({
      message: t("peopleHere.added", { name }),
      ...(undo && { undo: () => void undo().then(report) }),
      data: { "data-person-here-added": "" },
    });
  };
  return (
    <div ref={button} className="space-y-2">
      {open ? (
        <FindPerson
          place={place}
          here={here}
          onPick={(person) =>
            void save(person.name, async () => {
              const res = await linkPersonHere(getSync(), person.id, place.id);
              return res.ok ? { ...res, undo: () => unlinkPersonHere(getSync(), person.id, place.id) } : res;
            })
          }
          onCreate={(name) => void save(name, () => addPersonHere(getSync(), place, name))}
          onClose={(reason) => close(reason === "escape")}
        />
      ) : (
        <Button
          variant="outlined"
          size="sm"
          icon={Plus}
          aria-label={t("peopleHere.addName")}
          onClick={() => setOpen(true)}
          data-add-person-here=""
        >
          {t("peopleHere.add")}
        </Button>
      )}
      {error && <Message tone="error">{error}</Message>}
    </div>
  );
}

/** The search: everyone saved who could work here, doesn't yet and is yours to edit, then the typed name as a new person. */
function FindPerson({
  place,
  here,
  onPick,
  onCreate,
  onClose,
}: {
  place: LocalProvider;
  here: readonly string[];
  onPick: (person: LocalProvider) => void;
  onCreate: (name: string) => void;
  onClose: (reason: "blur" | "escape") => void;
}) {
  const t = useText(providers);
  const words = useWords();
  const { role, userId } = useGroup();
  const [text, setText] = useState("");
  const query = providersQuery(place.groupId);
  const rows = useLiveQuery<ProviderRow>(query.sql, query.params, NO_ROWS);
  const everyone = useMemo(() => toProviders(rows), [rows]);
  const fits = (type: string) => canBeAt(type, place.type);
  const mine = everyone.filter((p) => mayEditContact(role, userId, p));
  const options = pickerOptions(mine, fits, text, { exclude: [place.id, ...here] }, words);
  return (
    <ComboBox
      label={t("peopleHere.find")}
      placeholder={t("peopleHere.find")}
      options={options}
      inputValue={text}
      onInputChange={setText}
      onSelect={(id) => {
        const person = everyone.find((p) => p.id === id);
        if (person) onPick(person);
      }}
      emptyText={t("peopleHere.none")}
      {...(text.trim().length <= PROVIDER_LIMITS.name &&
        canAddPicked(everyone, fits, text) && {
          onCreate: (typed: string) => onCreate(typed.trim()),
          createLabel: (typed: string) => t("peopleHere.create", { name: typed }),
        })}
      onClose={onClose}
      focusOnMount
    />
  );
}
