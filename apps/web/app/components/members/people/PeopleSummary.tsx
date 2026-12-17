import type { EntryPeopleRead, EntryPerson, EntryRole, OpenNeed } from "@caretook/data/domain";
import type { ListChip } from "~/components/ui";
import type { ActionResult } from "~/lib/core/api";
import type { RoleNames } from "~/lib/timeline/entryMembersText";
import type { MemberRow } from "~/lib/timeline/timeline.sync";

import { toEntryRole } from "@caretook/data/domain";
import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { Fragment, lazy, Suspense, useEffect, useRef, useState } from "react";
import { Badge, Button, ChipList, Message, toast } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { refuse } from "~/lib/core/api";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { getSync } from "~/lib/sync";
import { fromEntryMemberLink, restoreMember, unlinkMember } from "~/lib/timeline/entryMembers.sync";
import { roleText } from "~/lib/timeline/entryMembersText";
import { NeedScopeDialog } from "./NeedScopeDialog";
import { personChip } from "./personChip";
import { useClaims } from "./useClaims";
import { usePeopleNames } from "./usePeopleNames";
import { ClaimControl } from "../claim";

const NONE_BARE: readonly EntryRole[] = [];

/** A repeating event's roles on every visit, as this visit's page reads them: those needed, and this member's. */
export type EveryVisitRoles = { needed: ReadonlySet<string>; mine: ReadonlySet<string> };

/**
 * The reader's standing roles (`series.mine`) that the entry's people (`all`)
 * show neither held nor needed on this visit: each a quiet "you take it on
 * every visit" line, which also keeps the section showing them from reading empty.
 */
export function strayRoles(all: EntryPeopleRead, series: EveryVisitRoles | undefined): EntryRole[] {
  return [...(series?.mine ?? [])].flatMap((stored) => {
    const role = toEntryRole(stored);
    return role && !all.roles.some((r) => r.role === role) && !all.open.some((n) => n.role === role)
      ? [role]
      : [];
  });
}

/** "Fill it" and its picker, only where writers fill roles: a list's rows never load them. */
const FillNeed = lazy(() => import("./FillNeed").then((m) => ({ default: m.FillNeed })));
const PersonPicker = lazy(() => import("./PersonPicker").then((m) => ({ default: m.PersonPicker })));

/** The every-visit writes, loaded with the first one: they stay out of the app's first load. */
const everyVisit = () => import("~/lib/appointments/seriesRoles.sync");

/**
 * The people on a note or event, as everyone reads them: chips grouped by
 * role, no Add, and no × but on one's own claim, since writers change the
 * people in the People sheet. Every role of member also sees "<Role> needed"
 * for each needed role that nobody fills, with "I'll take it" beside it
 * (`ClaimControl`). Whoever took a role, whatever their own, has an × on that
 * chip, which gives back what they took. The region takes focus when the
 * pressed control has nothing in its place. Nothing when there's no one and
 * nothing open.
 *
 * It runs no query: the caller reads the people (`readEntryPeople`) and the
 * group's members, so a list can show one on every row. Give it no roles and
 * none open until those are read.
 *
 * On a visit of a repeating event (`series`), "I'll take it" on a role
 * needed on every visit asks which visits (`NeedScopeDialog`): every visit
 * is a standing claim, taking each upcoming visit where the role is open
 * (one someone else holds stays theirs, and the toast says so), with Undo of
 * the whole. Their own standing claim has "Stop taking every visit" beside
 * their chip; the chip's × still gives back this visit alone. Where they
 * don't hold it on this visit (they gave it back, or someone else has it),
 * a quiet line says they take it on every visit, with the same control,
 * after the role's chips or its need; a role in neither goes with the part
 * that doesn't `fill` (Caretakers).
 *
 * A list imports it from here, not the folder's index, which has the adder.
 * The entry page shows it in parts, one per section (`part`, given only the
 * roles of that section), with the section's own role unnamed (`bare`): its
 * heading says it.
 *
 * With `fill`, a writer also has "Fill it" beside each open need
 * (`FillNeed`, as in the People sheet's Roles needed), which puts someone
 * else in it, with Undo (`useClaims`' fill, a draft saved first with its
 * `ensureStored`). It asks no scope on a visit: this visit alone.
 */
export function PeopleSummary({
  entryId,
  read,
  members,
  roleNames,
  compact = false,
  part,
  bare = NONE_BARE,
  scope,
  whole,
  series,
  fill,
  onGone,
}: {
  entryId: string;
  read: EntryPeopleRead;
  members: readonly MemberRow[];
  /** The names of the group's own roles, for those on the entry. */
  roleNames?: RoleNames;
  /** A list row's size. */
  compact?: boolean;
  /** Which part of the entry page's people this is (`data-entry-people`). */
  part?: string;
  /** Roles whose chips show without the role's name before them. */
  bare?: readonly EntryRole[];
  /** Focus after a claim may go past it, in this ancestor (a selector): the entry page's other section. */
  scope?: string;
  /** All the entry's people, when this shows a part: a claim shows in another part, and is seen there. */
  whole?: EntryPeopleRead;
  /** The roles of the visit's repeating event, when it's a visit still on one. */
  series?: EveryVisitRoles;
  /**
   * Writers may fill an open need with someone (the entry page's Needs
   * someone): `ensureStored` saves a draft first, resolving true once it's stored.
   */
  fill?: { ensureStored: () => Promise<boolean> };
  /** It goes with the focus in it, after a claim or giving one back: a list whose filter drops the row moves focus on. */
  onGone?: (region: HTMLElement, role: EntryRole) => void;
}) {
  const { canWrite } = useGroup();
  const t = useText(entryMembersText);
  const { meId, nameOf, nameOfMember } = usePeopleNames(members);
  const words = useWords();
  const roleWord = (role: EntryRole) => roleText(role, roleNames, words);
  const {
    region,
    acted,
    error,
    act,
    write,
    attempt,
    claim,
    release,
    fill: fillWith,
  } = useClaims({
    entryId,
    read: whole ?? read,
    meId,
    roleWord,
    scope,
    onGone,
    ...(fill && { ensureStored: fill.ensureStored }),
  });
  const [asking, setAsking] = useState<OpenNeed | null>(null);
  const fills = !!fill && canWrite;
  const [picking, setPicking] = useState<EntryRole | null>(null);
  // Filled or unmarked meanwhile (on another device): open again, its picker is closed.
  if (picking && !(fills && read.open.some(({ role }) => role === picking))) setPicking(null);
  // Escape puts focus back on "Fill it" once the picker has gone.
  const refocus = useRef<EntryRole | null>(null);
  useEffect(() => {
    if (picking || !refocus.current) return;
    const role = refocus.current;
    refocus.current = null;
    region.current?.querySelector<HTMLElement>(`[data-open-need=${role}] [data-fill-need]`)?.focus();
  }, [picking, region]);
  /**
   * Take `role` on every visit, or stop (`taking` false), with Undo of the
   * whole: one move when they hold it here (`here`); else this visit's rows
   * never show it, so focus goes to "I'll take it", or the region.
   */
  const every = (role: EntryRole, taking: boolean, here = true) => {
    act();
    const run = (claimed: boolean, writes: () => Promise<ActionResult>) =>
      here ? write(role, claimed, writes) : attempt(writes);
    if (!here) {
      const claimNext = region.current?.querySelector<HTMLElement>(`[data-open-need=${role}] [data-claim]`);
      (claimNext ?? region.current)?.focus({ preventScroll: true });
    }
    /** A refusal naming who holds the role says so (as Undo of a stop does, when someone took it since). */
    const named = (res: ActionResult): ActionResult => {
      const holder = !res.ok && res.issues.find(({ path }) => path === "holder");
      return holder ? refuse(t("claim.every.holder", { name: holder.message })) : res;
    };
    void run(taking, async (): Promise<ActionResult> => {
      const { takeEveryVisit, releaseEveryVisit, undoEveryVisit } = await everyVisit();
      const db = getSync();
      const res = taking
        ? await takeEveryVisit(db, entryId, role)
        : { ...(await releaseEveryVisit(db, entryId, role)), taken: 0, held: { count: 0, names: [] } };
      if (!res.ok) return named(res);
      const { taken: count, held } = res;
      const [name, ...more] = held.names;
      toast({
        message: !taking
          ? t("claim.every.stopped", { role: roleWord(role) })
          : !held.count
            ? t("claim.every.taken", { count })
            : name && !more.length
              ? t("claim.every.takenHeld", { count, name, held: String(held.count) })
              : t("claim.every.takenHeldOthers", { count, held: String(held.count) }),
        undo: () => void run(!taking, async () => named(await undoEveryVisit(db, res.change))),
        data: { "data-every-visit": taking ? "taken" : "stopped" },
      });
      return { ok: true };
    });
  };
  const { roles, open, links, needed } = read;
  const all = whole ?? read;
  /** The reader's standing roles shown on neither part: with the part that doesn't fill. */
  const strays = fill ? [] : strayRoles(all, series);
  // Once used, it stays though empty, to hold focus and an error.
  if (!roles.length && !open.length && !strays.length && !acted && !error) return null;

  /** Their rows, if they're this member, that they claimed themselves. */
  const ownClaims = (person: EntryPerson) =>
    person.type === "member" && person.userId === meId
      ? links.filter(({ id, claimed }) => claimed && person.linkIds.includes(id))
      : [];
  /** Taken off, not released: Undo puts the rows back. */
  const remove = async (role: EntryRole, person: EntryPerson, own: EntryPeopleRead["links"]) => {
    const db = getSync();
    const linkIds = own.map(({ id }) => id);
    if (!(await write(role, false, () => unlinkMember(db, linkIds)))) return;
    const rows = own.map((link) => fromEntryMemberLink(entryId, link));
    toast({
      message: t("remove.removed", { name: nameOf(person) }),
      undo: () => void write(role, true, () => restoreMember(db, entryId, rows)),
      data: { "data-person-removed": "" },
    });
  };
  /** A writer's own claim is removed, not released, where Undo couldn't claim it again. */
  const giveBack = (role: EntryRole, person: EntryPerson) => {
    const own = ownClaims(person);
    if (!canWrite || own.some((link) => needed.stored.has(link.role))) return release(role);
    act();
    // The × pressed goes with the chip, and nothing takes its place.
    region.current?.focus({ preventScroll: true });
    void remove(role, person, own);
  };
  /** "You take <role> on every visit" and its stop, where they don't hold it on this visit. */
  const standing = (role: EntryRole) => (
    <div className="flex w-full flex-wrap items-center gap-1.5" data-every-visit-mine={role}>
      <span className="text-muted text-sm">{t("claim.every.yours", { role: roleWord(role) })}</span>
      <Button variant="ghost" size="xs" onClick={() => every(role, false, false)} data-stop-every="">
        {t("claim.every.stop")}
      </Button>
    </div>
  );
  const chipOf = (role: EntryRole, person: EntryPerson): ListChip => {
    const label = nameOf(person);
    return {
      ...personChip(person, label, members),
      ...(ownClaims(person).length > 0 && {
        removeLabel: t("remove.label", { name: label, role: roleWord(role) }),
        onRemove: () => giveBack(role, person),
      }),
    };
  };

  return (
    <div
      ref={region}
      tabIndex={-1}
      className="flex max-w-full flex-wrap items-center gap-1.5 outline-none"
      data-entry-people={part ?? ""}
    >
      {roles.map(({ role, people }) => {
        const holdsHere = people.some((person) => ownClaims(person).length > 0);
        return (
          <Fragment key={role}>
            <div className="flex flex-wrap items-center gap-1.5" data-people-role={role}>
              {!bare.includes(role) && <span className="text-muted text-sm">{roleWord(role)}</span>}
              <ChipList label={roleWord(role)} chips={people.map((person) => chipOf(role, person))} />
              {series?.mine.has(role) && holdsHere && (
                <Button variant="ghost" size="xs" onClick={() => every(role, false)} data-stop-every="">
                  {t("claim.every.stop")}
                </Button>
              )}
            </div>
            {series?.mine.has(role) && !holdsHere && standing(role)}
          </Fragment>
        );
      })}
      {open.map(({ role, stored }) => (
        <Fragment key={role}>
          <div className="flex flex-wrap items-center gap-1.5" data-open-need={role}>
            <Badge tone="info">{t("need.open", { role: roleWord(role) })}</Badge>
            <ClaimControl
              label={roleWord(role)}
              open
              mine={null}
              compact={compact}
              onClaim={() =>
                series?.needed.has(role) ? setAsking({ role, stored }) : claim({ role, stored })
              }
              onRelease={() => release(role)}
            />
            {fills && (
              <Suspense fallback={null}>
                <FillNeed
                  need={role}
                  roleName={roleWord(role)}
                  picking={picking === role}
                  onOpen={() => setPicking(role)}
                >
                  <PersonPicker
                    roleName={roleWord(role)}
                    members={members}
                    meId={meId}
                    there={(whole ?? read).roles.find((r) => r.role === role)?.people ?? []}
                    nameOfMember={nameOfMember}
                    onPick={(person) => {
                      setPicking(null);
                      fillWith(role, person, "userId" in person ? nameOfMember(person.userId) : person.name);
                    }}
                    onClose={(reason) => {
                      refocus.current = reason === "escape" ? role : null;
                      setPicking(null);
                    }}
                  />
                </FillNeed>
              </Suspense>
            )}
          </div>
          {series?.mine.has(role) && !all.roles.some((r) => r.role === role) && standing(role)}
        </Fragment>
      ))}
      {strays.map((role) => (
        <Fragment key={role}>{standing(role)}</Fragment>
      ))}
      {error && <Message tone="error">{error}</Message>}
      {series && (
        <NeedScopeDialog
          open={!!asking}
          asks="take"
          onChoose={(scope) => {
            setAsking(null);
            if (!asking) return;
            if (scope === "every") every(asking.role, true);
            else claim(asking);
          }}
          onClose={() => setAsking(null)}
        />
      )}
    </div>
  );
}
