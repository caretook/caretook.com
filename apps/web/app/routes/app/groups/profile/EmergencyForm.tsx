import type { OutsideContact } from "@caretook/data/schema";
import type { ActionResult, FieldIssue } from "~/lib/core/api";
import type {
  DraftEntry,
  EmergencyDraft,
  EmergencyMemberRow,
  EmergencySave,
} from "~/lib/profiles/emergencyList";

import { careText, profilePages } from "@caretook/data/i18n";
import { CONTACT_LIMITS, DETAILS_LIMITS, PROVIDER_LIMITS } from "@caretook/data/schema";
import { ArrowDown, ArrowUp, ListPlus, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useFetcher, useLoaderData } from "react-router";
import { ADD_ROW_LOOK, AddRow, Button, ChoiceGroup, EmptyState, Field, IconButton } from "~/components/ui";
import {
  addableMembers,
  draftName,
  draftToSave,
  EMERGENCY_FIELD,
  initialDraft,
  membersWithoutPhone,
  moveEntry,
  movedText,
  outsideFieldName,
} from "~/lib/profiles/emergencyList";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { MemberPhoneAdd } from "./MemberPhoneAdd";
import { SheetButtons } from "./SheetButtons";

const NO_PRIMARY = "none";

/** Where focus goes after a change: a row's control (`data-focus` value), once the list has rendered. */
type FocusTarget =
  { key: string; control: "up" | "down" | "remove" | "name" } | { key: null; control: "add" };

/**
 * The emergency list's sheet (owners and admins): the list in order, each
 * row with Move up, Move down and Remove; members with a phone in the group
 * added from a menu, and a number added for one without (`MemberPhoneAdd`,
 * saved at once, the list in hand kept); outside contacts (name, relationship, phone) added and edited
 * in place; and the primary contact (a member on the list, one stored off
 * it, or none). Outside contacts not on the stored list show after it,
 * unnumbered, each with Add to the list (`offListKeys`). Every move, add
 * and removal is announced. It posts the whole draft as JSON
 * (online only, `postedSave`); a save closes the sheet.
 */
export function EmergencyForm({
  members,
  outside,
  onDone,
  onCancel,
}: {
  members: EmergencyMemberRow[];
  outside: OutsideContact[];
  onDone: () => void;
  onCancel: () => void;
}) {
  const fetcher = useFetcher<ActionResult>();
  const busy = fetcher.state !== "idle";
  const result = busy ? undefined : fetcher.data;
  const issues = result && !result.ok ? result.issues : [];
  const formRef = useRef<HTMLFormElement>(null);
  const [start] = useState(() => initialDraft(members, outside));
  const [unranked] = useState(() =>
    outside.flatMap((c) => (c.emergencyRank == null ? [`outside:${c.id}`] : [])),
  );
  const [draft, setDraft] = useState<EmergencyDraft>(start);
  const [added, setAdded] = useState<readonly string[]>([]);
  const words = useWords();
  const t = useText(profilePages);
  const [announcement, setAnnouncement] = useState("");
  const focusNext = useRef<FocusTarget | null>(null);

  const addable = addableMembers(members, draft, words);
  const [toAdd, setToAdd] = useState("");
  const chosen = addable.find((m) => m.userId === toAdd) ?? addable[0];
  const withoutPhone = membersWithoutPhone(members, words);
  const { userId } = useLoaderData<{ userId: string }>();
  const phoneFetcher = useFetcher<ActionResult>();
  const phoneBusy = phoneFetcher.state !== "idle";
  /** The member whose number is being added, and the results already dealt with. */
  const [phoneFor, setPhoneFor] = useState<{ userId: string; name: string } | null>(null);
  const [phoneHandled, setPhoneHandled] = useState<ActionResult | undefined>(undefined);
  const phoneResult = phoneBusy || phoneFetcher.data === phoneHandled ? undefined : phoneFetcher.data;
  const addButton = useRef<HTMLButtonElement>(null);
  /** A member whose number is saved but not on this device yet: addable once it is. */
  const [arriving, setArriving] = useState<{ userId: string; name: string } | null>(null);
  const [arrived, setArrived] = useState(0);
  if (phoneResult?.ok && phoneFor) {
    setPhoneHandled(phoneResult);
    setPhoneFor(null);
    setArriving(phoneFor);
    setAnnouncement(t("emergency.phoneOnItsWay", { name: phoneFor.name }));
  }
  if (arriving && addable.some((m) => m.userId === arriving.userId)) {
    setArriving(null);
    setArrived(arrived + 1);
    setToAdd(arriving.userId);
    setAnnouncement(t("emergency.phoneSaved", { name: arriving.name }));
  }
  // The fields went with the save: on to the button that adds the member,
  // unless they're filling in something else by now.
  useEffect(() => {
    if (arrived && !document.activeElement?.matches("input, select, textarea")) addButton.current?.focus();
  }, [arrived]);
  const outsideCount = draft.entries.filter((e) => e.kind === "outside").length;
  const outsideFull = outsideCount >= DETAILS_LIMITS.outsideContacts;
  const total = draft.entries.length;
  const offList = offListKeys(draft.entries, unranked, added);

  useEffect(() => {
    if (!result) return;
    if (result.ok) onDone();
    else formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [result, onDone]);

  // After a move, add or removal: focus the control it asked for, or the
  // nearest one still there (a Move up that became disabled at the top).
  useEffect(() => {
    const target = focusNext.current;
    focusNext.current = null;
    if (!target || !formRef.current) return;
    const form = formRef.current;
    const find = (key: string | null, control: string) => {
      const el = form.querySelector<HTMLElement>(
        key ? `[data-draft-entry="${key}"] [data-focus="${control}"]` : `[data-focus="${control}"]`,
      );
      return el?.matches("button, input") ? el : el?.querySelector<HTMLElement>("button, input");
    };
    const fallbacks =
      target.control === "up" ? ["up", "down", "remove"] : target.control === "down" ? ["down", "up"] : [];
    for (const control of [target.control, ...fallbacks]) {
      const el = find(target.key, control);
      if (el && !(el as HTMLButtonElement).disabled) return el.focus();
    }
    find(null, "add")?.focus();
  }, [draft]);

  const move = (index: number, delta: -1 | 1) => {
    const entry = draft.entries[index];
    if (!entry) return;
    const entries = moveEntry(draft.entries, index, delta);
    focusNext.current = { key: entry.key, control: delta < 0 ? "up" : "down" };
    setDraft({ ...draft, entries });
    setAnnouncement(movedText(draftName(entry, words), entries.indexOf(entry) + 1, entries.length, words));
  };

  const remove = (index: number) => {
    const entry = draft.entries[index];
    if (!entry) return;
    const entries = draft.entries.filter((_, i) => i !== index);
    const next = entries[index] ?? entries[index - 1];
    focusNext.current = next ? { key: next.key, control: "remove" } : { key: null, control: "add" };
    const primaryUserId =
      entry.kind === "member" && entry.userId === draft.primaryUserId ? null : draft.primaryUserId;
    setDraft({ entries, primaryUserId });
    setAnnouncement(t("emergency.removed", { name: draftName(entry, words) }));
  };

  const addMember = () => {
    if (!chosen) return;
    const entry: DraftEntry = {
      kind: "member",
      key: `member:${chosen.userId}`,
      userId: chosen.userId,
      name: chosen.name,
      phones: chosen.phones,
    };
    focusNext.current = { key: null, control: "add" };
    setDraft({ ...draft, entries: [...draft.entries, entry] });
    setToAdd("");
    setAnnouncement(t("emergency.added", { name: chosen.name, position: total + 1, total: total + 1 }));
  };

  /** An outside contact off the list put on it, after the last one on it. */
  const addToList = (index: number) => {
    const entry = draft.entries[index];
    if (!entry) return;
    const to = draft.entries.length - offList.size;
    const entries = draft.entries.filter((_, i) => i !== index);
    entries.splice(to, 0, entry);
    focusNext.current = { key: entry.key, control: "up" };
    setAdded([...added, entry.key]);
    setDraft({ ...draft, entries });
    setAnnouncement(t("emergency.added", { name: draftName(entry, words), position: to + 1, total }));
  };

  const addOutside = () => {
    const id = crypto.randomUUID();
    const entry: DraftEntry = {
      kind: "outside",
      key: `outside:${id}`,
      contact: { id, name: "", relationship: "", phone: "" },
    };
    focusNext.current = { key: entry.key, control: "name" };
    setDraft({ ...draft, entries: [...draft.entries, entry] });
    setAnnouncement(t("emergency.newContact", { position: total + 1, total: total + 1 }));
  };

  const editOutside = (key: string, field: "name" | "relationship" | "phone", value: string) =>
    setDraft((d) => ({
      ...d,
      entries: d.entries.map((e) =>
        e.key === key && e.kind === "outside" ? { ...e, contact: { ...e.contact, [field]: value } } : e,
      ),
    }));

  const listedMembers = draft.entries.flatMap((e) => (e.kind === "member" ? [e] : []));
  // A primary contact stored off the list is a choice of its own, so None can clear it.
  const storedPrimary = listedMembers.some((m) => m.userId === start.primaryUserId)
    ? undefined
    : members.find((m) => m.user_id === start.primaryUserId);
  const primaryOptions = [
    { value: NO_PRIMARY, label: t("emergency.primaryNone") },
    ...listedMembers.map((m) => ({ value: m.userId, label: m.name })),
    ...(storedPrimary
      ? [
          {
            value: storedPrimary.user_id,
            label: storedPrimary.name?.trim() || words.of(careText)("emergency.unnamedMember"),
          },
        ]
      : []),
  ];
  const primaryValue = primaryOptions.find((o) => o.value === draft.primaryUserId)?.value ?? NO_PRIMARY;

  return (
    <fetcher.Form method="post" noValidate className="space-y-4" ref={formRef} data-emergency-form="">
      <input type="hidden" name={EMERGENCY_FIELD} value={JSON.stringify(postedSave(draft, start, offList))} />
      <p className="text-muted text-sm">{t("emergency.intro")}</p>

      {draft.entries.length ? (
        <ol className="space-y-2" aria-label={t("emergency.listLabel")} data-emergency-draft="">
          {draft.entries.map((entry, i) => (
            <DraftRow
              key={entry.key}
              entry={entry}
              position={i + 1}
              total={total}
              offList={offList.has(entry.key)}
              onAdd={() => addToList(i)}
              issues={issues}
              onMove={(delta) => move(i, delta)}
              onRemove={() => remove(i)}
              onEdit={(field, value) => editOutside(entry.key, field, value)}
            />
          ))}
        </ol>
      ) : (
        <EmptyState data-emergency-empty="">{t("emergency.none")}</EmptyState>
      )}

      <div className="space-y-2">
        {addable.length > 0 && (
          <div className="flex items-end gap-2">
            <Field kind="select" label={t("emergency.addMember")} className="min-w-0 flex-1">
              {(control) => (
                <select
                  {...control}
                  value={chosen?.userId ?? ""}
                  onChange={(event) => setToAdd(event.target.value)}
                  data-add-member-choice=""
                >
                  {addable.map((m) => (
                    <option key={m.userId} value={m.userId}>
                      {m.name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Button ref={addButton} className="mb-1" onClick={addMember} data-add-member="">
              {t("emergency.add")}
            </Button>
          </div>
        )}
        {withoutPhone.length > 0 && (
          <ul className="space-y-2">
            {withoutPhone.map((member) => (
              <MemberPhoneAdd
                key={member.userId}
                member={member}
                userId={userId}
                open={phoneFor?.userId === member.userId}
                busy={phoneBusy}
                result={phoneFor?.userId === member.userId ? phoneResult : undefined}
                onOpen={() => {
                  setPhoneHandled(phoneFetcher.data);
                  setPhoneFor(member);
                }}
                onCancel={() => setPhoneFor(null)}
                onSave={(form) => void phoneFetcher.submit(form, { method: "post" })}
              />
            ))}
          </ul>
        )}
        <AddRow ruled={draft.entries.length > 0}>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              {...ADD_ROW_LOOK}
              disabled={outsideFull}
              onClick={addOutside}
              data-focus="add"
              data-add-outside=""
            >
              {t("emergency.addOutside")}
            </Button>
            {outsideFull && (
              <span className="text-muted text-sm">
                {t("emergency.outsideMost", { limit: DETAILS_LIMITS.outsideContacts })}
              </span>
            )}
          </div>
        </AddRow>
      </div>

      {primaryOptions.length > 1 && (
        <ChoiceGroup
          label={t("emergency.primary")}
          name="primaryContact"
          options={primaryOptions}
          value={primaryValue}
          onChange={(value) => setDraft({ ...draft, primaryUserId: value === NO_PRIMARY ? null : value })}
          className="[&_[role=radiogroup]]:gap-y-1"
        />
      )}

      <p role="status" aria-live="polite" className="sr-only" data-emergency-status="">
        {announcement}
      </p>
      <SheetButtons busy={busy} result={result} onCancel={onCancel} />
    </fetcher.Form>
  );
}

/**
 * The outside contacts still off the list: those not on the stored list
 * (`unranked`) nor added to it, while they are still last, in the order they
 * opened in (a move or an add after them puts them all on it).
 */
function offListKeys(
  entries: readonly DraftEntry[],
  unranked: readonly string[],
  added: readonly string[],
): ReadonlySet<string> {
  let cut = entries.length;
  while (cut > 0 && unranked.includes(entries[cut - 1]!.key) && !added.includes(entries[cut - 1]!.key)) cut--;
  const tail = entries.slice(cut).map((e) => e.key);
  const kept = unranked.filter((key) => tail.includes(key));
  return new Set(tail.every((key, i) => key === kept[i]) ? tail : []);
}

/**
 * What the sheet posts: the draft, less what the person didn't touch. The
 * outside contacts still off the list (`offListKeys`) stay off the order. A
 * primary contact off the list stays primary until the person picks another.
 */
function postedSave(
  draft: EmergencyDraft,
  start: EmergencyDraft,
  offList: ReadonlySet<string>,
): EmergencySave {
  const save = draftToSave(draft);
  const order = save.order.slice(0, draft.entries.length - offList.size);
  const primaryUserId =
    draft.primaryUserId === start.primaryUserId ? start.primaryUserId : save.primaryUserId;
  return { ...save, order, primaryUserId };
}

/**
 * One row: its place, name (or an outside contact's fields), and Move up, Move
 * down and Remove; off the list, no place and Add to the list.
 */
function DraftRow({
  entry,
  position,
  total,
  offList,
  issues,
  onAdd,
  onMove,
  onRemove,
  onEdit,
}: {
  entry: DraftEntry;
  position: number;
  total: number;
  offList: boolean;
  issues: FieldIssue[];
  onAdd: () => void;
  onMove: (delta: -1 | 1) => void;
  onRemove: () => void;
  onEdit: (field: "name" | "relationship" | "phone", value: string) => void;
}) {
  const t = useText(profilePages);
  const name = draftName(entry, useWords());
  const controls = (
    <div className="flex shrink-0 items-center" data-draft-controls="">
      {offList && <IconButton label={t("emergency.addToList", { name })} icon={ListPlus} onPress={onAdd} />}
      <MoveButton
        label={t("emergency.moveUp", { name })}
        icon="up"
        disabled={position === 1}
        onPress={() => onMove(-1)}
      />
      <MoveButton
        label={t("emergency.moveDown", { name })}
        icon="down"
        disabled={position === total}
        onPress={() => onMove(1)}
      />
      <span data-focus="remove" className="contents">
        <IconButton label={t("emergency.removeFromList", { name })} icon={X} onPress={onRemove} />
      </span>
    </div>
  );

  return (
    <li
      className="border-base-300 rounded-box border p-3"
      data-draft-entry={entry.key}
      data-kind={entry.kind}
    >
      {entry.kind === "member" ? (
        <div className="flex items-center gap-2">
          <span className="text-muted w-5 shrink-0 text-right text-sm tabular-nums">{position}.</span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">{entry.name}</p>
            {entry.phones[0] && <p className="text-muted truncate text-sm">{entry.phones[0].number}</p>}
          </div>
          {controls}
        </div>
      ) : (
        <fieldset>
          <div className="flex items-center gap-2">
            <span className="text-muted w-5 shrink-0 text-right text-sm tabular-nums">
              {offList ? "" : `${position}.`}
            </span>
            <legend className="min-w-0 flex-1 truncate font-medium">{name}</legend>
            {controls}
          </div>
          <OutsideField
            entry={entry}
            field="name"
            label={t("emergency.name")}
            issues={issues}
            onEdit={onEdit}
            required
          />
          <OutsideField
            entry={entry}
            field="relationship"
            label={t("emergency.relationship")}
            issues={issues}
            onEdit={onEdit}
          />
          <OutsideField
            entry={entry}
            field="phone"
            label={t("emergency.phone")}
            issues={issues}
            onEdit={onEdit}
            required
          />
        </fieldset>
      )}
    </li>
  );
}

const MAX_LENGTH = {
  name: CONTACT_LIMITS.name,
  relationship: CONTACT_LIMITS.relationship,
  phone: PROVIDER_LIMITS.phoneNumber,
} as const;

function OutsideField({
  entry,
  field,
  label,
  issues,
  onEdit,
  required,
}: {
  entry: Extract<DraftEntry, { kind: "outside" }>;
  field: "name" | "relationship" | "phone";
  label: string;
  issues: FieldIssue[];
  onEdit: (field: "name" | "relationship" | "phone", value: string) => void;
  required?: boolean;
}) {
  const path = outsideFieldName(entry.contact.id, field);
  const error = issues.find((issue) => issue.path === path)?.message;
  const value = entry.contact[field];
  return (
    <Field kind="input" label={label} error={error} required={required}>
      {(control) => (
        <input
          {...control}
          type={field === "phone" ? "tel" : "text"}
          value={typeof value === "string" ? value : ""}
          onChange={(event) => onEdit(field, event.target.value)}
          maxLength={MAX_LENGTH[field] + 20}
          autoComplete="off"
          data-focus={field === "name" ? "name" : undefined}
          data-outside-field={field}
        />
      )}
    </Field>
  );
}

/** Move up or Move down: an icon button, disabled at the end of the list. */
function MoveButton({
  label,
  icon,
  disabled,
  onPress,
}: {
  label: string;
  icon: "up" | "down";
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <span data-focus={icon} className="contents">
      <IconButton
        label={label}
        icon={icon === "up" ? ArrowUp : ArrowDown}
        disabled={disabled}
        onPress={onPress}
      />
    </span>
  );
}
