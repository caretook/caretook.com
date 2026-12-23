import type { AssignPerson, AssignPick } from "~/lib/care-groups/assignOptions";
import type { ActionResult, FieldIssue } from "~/lib/core/api";
import type { MemberDetailRow } from "~/lib/care-groups/members.sync";
import type { DraftEntry, DraftField, EmergencyDraft } from "~/lib/profiles/emergencyList";
import type { EmergencyContact } from "~/lib/profiles/emergencyMatches";
import type { LocalProvider } from "~/lib/providers/providers.sync";

import { careText, profilePages } from "@caretook/data/i18n";
import { CONTACT_LIMITS, PROVIDER_LIMITS } from "@caretook/data/schema";
import { ArrowDown, ArrowUp, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useFetcher, useLoaderData } from "react-router";
import { AssignBox } from "~/components/members/people/AssignBox";
import {
  ADD_ROW_LOOK,
  AddRow,
  Button,
  ChoiceGroup,
  dismissToast,
  EmptyState,
  Field,
  IconButton,
  toast,
} from "~/components/ui";
import {
  contactDraft,
  draftFieldPath,
  draftName,
  draftToSave,
  EMERGENCY_FIELD,
  emergencyMembers,
  initialDraft,
  memberDraft,
  moveEntry,
  movedText,
  newDraft,
} from "~/lib/profiles/emergencyList";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { MemberPhoneAdd } from "./MemberPhoneAdd";
import { SheetButtons } from "./SheetButtons";

const NO_PRIMARY = "none";

/** Where focus goes after a change: a row's control (`data-focus` value), once the list has rendered. */
type FocusTarget =
  { key: string; control: "up" | "down" | "remove" | "phone" } | { key: null; control: "add" };

type NamedMember = ReturnType<typeof emergencyMembers>[number];

/** The draft with `entry` last, unless they're on it. */
const withLast = (draft: EmergencyDraft, entry: DraftEntry): EmergencyDraft =>
  draft.entries.some((e) => e.key === entry.key) ? draft : { ...draft, entries: [...draft.entries, entry] };

/**
 * The emergency list's sheet (owners and admins): the list in order, each
 * entry one line with Move up, Move down and Remove (with Undo). Add opens the
 * shared people picker (`AssignBox`): a member, a saved person, or a typed
 * name as someone new, asked under their line for a phone and how they're
 * related; a saved person without a phone is asked for one there too. A member
 * the group has no phone for gets the fields for it first (`MemberPhoneAdd`,
 * saved at once, the list in hand kept), and joins the list with it. Then the
 * primary contact (a member on the list, one stored off
 * it, or none). Every move and add is announced, a removal by its toast. It
 * posts the whole draft as JSON (online only); a save closes the sheet.
 */
export function EmergencyForm({
  members,
  contacts,
  add,
  addMemberId,
  onDone,
  onCancel,
}: {
  members: MemberDetailRow[];
  /** The saved people on the stored list. */
  contacts: readonly EmergencyContact[];
  /** A saved person to put on the list as the sheet opens, or null. */
  add: LocalProvider | null;
  /** The member to put on it: the one that person is, or one nobody saved. */
  addMemberId: string | null;
  onDone: () => void;
  onCancel: () => void;
}) {
  const fetcher = useFetcher<ActionResult>();
  const busy = fetcher.state !== "idle";
  const result = busy ? undefined : fetcher.data;
  const issues = result && !result.ok ? result.issues : [];
  const formRef = useRef<HTMLFormElement>(null);
  const words = useWords();
  const t = useText(profilePages);
  const named = useMemo(() => emergencyMembers(members, words), [members, words]);
  const [start] = useState(() => initialDraft(members, contacts, words));
  /** Who the sheet was opened to add: a member as themselves. */
  const [asked] = useState(() => {
    const member = addMemberId ? named.find((m) => m.userId === addMemberId) : undefined;
    if (member && !member.phones.length) return { needsPhone: member };
    if (member) return { entry: memberDraft(member) };
    return add ? { entry: contactDraft(add, words) } : {};
  });
  const [draft, setDraft] = useState<EmergencyDraft>(() =>
    asked.entry ? withLast(start, asked.entry) : start,
  );
  const [announcement, setAnnouncement] = useState("");
  const focusNext = useRef<FocusTarget | null>(
    asked.entry ? { key: asked.entry.key, control: "phone" } : null,
  );
  /** What the add row shows: the button, the picker, or a member's phone fields. */
  const [adding, setAdding] = useState<"box" | NamedMember | null>(asked.needsPhone ?? null);

  const { userId } = useLoaderData<{ userId: string }>();
  const phoneFetcher = useFetcher<ActionResult>();
  const phoneBusy = phoneFetcher.state !== "idle";
  /** The phone save's results already dealt with. */
  const [phoneHandled, setPhoneHandled] = useState<ActionResult | undefined>(undefined);
  const phoneResult = phoneBusy || phoneFetcher.data === phoneHandled ? undefined : phoneFetcher.data;
  /** A member whose number is saved but not on this device yet: on the list once it is. */
  const [arriving, setArriving] = useState<NamedMember | null>(null);
  const [landed, setLanded] = useState(0);
  const phoneFor = adding === "box" ? null : adding;
  if (phoneResult?.ok && phoneFor) {
    setPhoneHandled(phoneResult);
    setAdding(null);
    setArriving(phoneFor);
    setAnnouncement(t("emergency.phoneOnItsWay", { name: phoneFor.name }));
  }
  const awaited = phoneFor ?? arriving;
  const arrived = awaited && !phoneBusy ? named.find((m) => m.userId === awaited.userId) : undefined;
  if (arrived?.phones.length) {
    if (phoneFor) setAdding(null);
    setArriving(null);
    const next = withLast(draft, memberDraft(arrived));
    setDraft(next);
    announceAdded(arrived.name, next.entries.length);
    setLanded(landed + 1);
  }

  function announceAdded(name: string, total: number) {
    setAnnouncement(t("emergency.added", { name, position: total, total }));
  }

  const focusAdd = () =>
    requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>("[data-focus=add]")?.focus());

  // The fields went with the save: back to Add, unless they're filling in something else by now.
  useEffect(() => {
    if (landed && !document.activeElement?.matches("input, select, textarea"))
      formRef.current?.querySelector<HTMLElement>("[data-focus=add]")?.focus();
  }, [landed]);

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

  // A removal's Undo is of this sheet's draft: it goes with the sheet.
  const undos = useRef<string[]>([]);
  useEffect(() => {
    const shown = undos.current;
    return () => shown.forEach(dismissToast);
  }, []);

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
    const primary = entry.kind === "member" && entry.userId === draft.primaryUserId ? entry.userId : null;
    setDraft({ entries, primaryUserId: primary ? null : draft.primaryUserId });
    const putBack = () => {
      focusNext.current = { key: entry.key, control: "remove" };
      setDraft((d) =>
        d.entries.some((e) => e.key === entry.key)
          ? d
          : {
              entries: [...d.entries.slice(0, index), entry, ...d.entries.slice(index)],
              primaryUserId: d.primaryUserId ?? primary,
            },
      );
    };
    const message = t("emergency.removed", { name: draftName(entry, words) });
    undos.current.push(toast({ message, undo: putBack, data: { "data-emergency-removed": "" } }));
  };

  const addLast = (entry: DraftEntry) => {
    const asksPhone = entry.kind !== "member" && !(entry.kind === "contact" && entry.phones.length);
    focusNext.current = asksPhone ? { key: entry.key, control: "phone" } : { key: null, control: "add" };
    const next = withLast(draft, entry);
    setDraft(next);
    announceAdded(draftName(entry, words), next.entries.length);
  };

  const pick = (picked: AssignPick, person?: AssignPerson) => {
    setAdding(null);
    setArriving(null);
    if ("newPerson" in picked) return addLast(newDraft(crypto.randomUUID(), picked.newPerson.trim()));
    if ("contactId" in picked) return person && addLast(contactDraft(person, words));
    const member = named.find((m) => m.userId === picked.userId);
    if (!member) return;
    if (member.phones.length) return addLast(memberDraft(member));
    setPhoneHandled(phoneFetcher.data);
    setAdding(member);
  };

  const type = (key: string, field: DraftField, value: string) =>
    setDraft((d) => ({
      ...d,
      entries: d.entries.map((e) =>
        e.key !== key || e.kind === "member"
          ? e
          : e.kind === "new"
            ? { ...e, [field]: value }
            : { ...e, phone: value },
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
      <input type="hidden" name={EMERGENCY_FIELD} value={JSON.stringify(draftToSave(draft, start))} />
      <p className="text-muted text-sm">{t("emergency.intro")}</p>

      {draft.entries.length ? (
        <ol className="space-y-2" aria-label={t("emergency.listLabel")} data-emergency-draft="">
          {draft.entries.map((entry, i) => (
            <DraftRow
              key={entry.key}
              entry={entry}
              index={i}
              total={draft.entries.length}
              issues={issues}
              onMove={(delta) => move(i, delta)}
              onRemove={() => remove(i)}
              onType={(field, value) => type(entry.key, field, value)}
            />
          ))}
        </ol>
      ) : (
        <EmptyState data-emergency-empty="">{t("emergency.none")}</EmptyState>
      )}

      <AddRow ruled={draft.entries.length > 0}>
        {adding === null && (
          <Button
            {...ADD_ROW_LOOK}
            aria-label={t("emergency.addSomeone")}
            onClick={() => setAdding("box")}
            data-focus="add"
            data-add-emergency=""
          >
            {t("emergency.add")}
          </Button>
        )}
        {adding === "box" && (
          <AssignBox
            label={t("emergency.find")}
            members={members.map((m) => ({ userId: m.user_id, name: m.name, role: m.role, image: m.image }))}
            without={draft.entries.map((e) =>
              e.kind === "member" ? e.userId : e.kind === "contact" ? e.contactId : e.id,
            )}
            onPick={pick}
            onClose={(reason) => {
              setAdding(null);
              if (reason === "escape") focusAdd();
            }}
            focusOnMount
          />
        )}
        {phoneFor && (
          <MemberPhoneAdd
            key={phoneFor.userId}
            member={phoneFor}
            userId={userId}
            busy={phoneBusy}
            result={phoneResult}
            onCancel={() => {
              setAdding(null);
              focusAdd();
            }}
            onSave={(form) => void phoneFetcher.submit(form, { method: "post" })}
          />
        )}
      </AddRow>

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
 * One row: its place, name and number, with Move up, Move down and Remove;
 * under them what is still asked: a phone, and of someone new how they're
 * related.
 */
function DraftRow({
  entry,
  index,
  total,
  issues,
  onMove,
  onRemove,
  onType,
}: {
  entry: DraftEntry;
  index: number;
  total: number;
  issues: FieldIssue[];
  onMove: (delta: -1 | 1) => void;
  onRemove: () => void;
  onType: (field: DraftField, value: string) => void;
}) {
  const t = useText(profilePages);
  const name = draftName(entry, useWords());
  const phone = entry.kind === "new" ? undefined : entry.phones[0]?.number;
  const relationship = entry.kind === "contact" ? entry.relationship : null;
  return (
    <li
      className="border-base-300 rounded-box border p-3"
      data-draft-entry={entry.key}
      data-kind={entry.kind}
    >
      <div className="flex items-center gap-2">
        <span className="text-muted w-5 shrink-0 text-right text-sm tabular-nums">{index + 1}.</span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium" data-draft-name="">
            {name}
          </p>
          {relationship && <p className="text-muted text-sm">{relationship}</p>}
          {phone && <p className="text-muted truncate text-sm">{phone}</p>}
        </div>
        <div className="flex shrink-0 items-center" data-draft-controls="">
          <MoveButton
            label={t("emergency.moveUp", { name })}
            icon="up"
            disabled={index === 0}
            onPress={() => onMove(-1)}
          />
          <MoveButton
            label={t("emergency.moveDown", { name })}
            icon="down"
            disabled={index === total - 1}
            onPress={() => onMove(1)}
          />
          <span data-focus="remove" className="contents">
            <IconButton label={t("emergency.removeFromList", { name })} icon={X} onPress={onRemove} />
          </span>
        </div>
      </div>
      {entry.kind !== "member" && (entry.kind === "new" || !entry.phones.length) && (
        <div className="grid grid-cols-2 gap-x-2 px-1 pt-2">
          <DraftInput
            field="phone"
            label={t("emergency.phone")}
            value={entry.phone}
            error={issues.find((i) => i.path === draftFieldPath(entry.key, "phone"))?.message}
            onType={onType}
          />
          {entry.kind === "new" && (
            <DraftInput
              field="relationship"
              label={t("emergency.relationship")}
              value={entry.relationship}
              error={issues.find((i) => i.path === draftFieldPath(entry.key, "relationship"))?.message}
              onType={onType}
            />
          )}
        </div>
      )}
    </li>
  );
}

const MAX_LENGTH = { relationship: CONTACT_LIMITS.relationship, phone: PROVIDER_LIMITS.phoneNumber } as const;

function DraftInput({
  field,
  label,
  value,
  error,
  onType,
}: {
  field: DraftField;
  label: string;
  value: string;
  error: string | undefined;
  onType: (field: DraftField, value: string) => void;
}) {
  return (
    <Field kind="input" label={label} error={error} required={field === "phone"}>
      {(control) => (
        <input
          {...control}
          type={field === "phone" ? "tel" : "text"}
          value={value}
          onChange={(event) => onType(field, event.target.value)}
          maxLength={MAX_LENGTH[field] + 20}
          autoComplete="off"
          data-focus={field}
          data-draft-field={field}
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
