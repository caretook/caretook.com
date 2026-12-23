import type { EntryPeopleRead, EntryPerson, EntryRole, OpenNeed } from "@caretook/data/domain";
import type { ListChip } from "~/components/ui";
import type { ActionResult } from "~/lib/core/api";
import type { AssignPick } from "~/lib/care-groups/assignOptions";
import type { RoleNames } from "~/lib/timeline/entryMembersText";
import type { StandingHolder } from "~/lib/appointments/standingHolder";
import type { MemberRow } from "~/lib/timeline/timeline.sync";

import { isNoRole, toEntryRole } from "@caretook/data/domain";
import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { Fragment, lazy, Suspense, useEffect, useRef, useState } from "react";
import { Badge, Button, ChipList, Message, toast } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useGroup } from "~/lib/app-shell/group";
import { nameOfHolder } from "~/lib/appointments/standingHolder";
import { pickName } from "~/lib/care-groups/assignOptions";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { getSync } from "~/lib/sync";
import { fromEntryMemberLink, restoreMember, unlinkMember } from "~/lib/timeline/entryMembers.sync";
import { roleNameOf, sayRole, withoutRole } from "~/lib/timeline/entryMembersText";
import { NeedScopeDialog } from "./NeedScopeDialog";
import { personChip } from "./personChip";
import { useClaims } from "./useClaims";
import { sayHolder, useFillScope } from "./useFillScope";
import { usePeopleNames } from "./usePeopleNames";
import { ClaimControl } from "../claim";

const NONE_BARE: readonly EntryRole[] = [];
/** Nothing to save first: the entry is stored. */
const stored = () => Promise.resolve(true);

/** A repeating event's roles on every visit, as this visit's page reads them: those needed, and who has each. */
export type EveryVisitRoles = {
  seriesId: string;
  needed: ReadonlySet<string>;
  /** The current member or saved person with the role on every visit. */
  holders: ReadonlyMap<string, StandingHolder>;
};

/**
 * The roles someone has on every visit (`series.holders`) that the entry's
 * people (`all`) show neither held nor needed on this visit: each a quiet
 * line, which also keeps the section showing them from reading empty.
 */
export function strayRoles(all: EntryPeopleRead, series: EveryVisitRoles | undefined): EntryRole[] {
  return [...(series?.holders.keys() ?? [])].flatMap((stored) => {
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
 * people in the People sheet. A saved person's chip opens their page. Every role of member also sees "<Role> needed"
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
 * that doesn't `fill` (Caretakers). Another member's or a saved person's standing claim has the
 * same quiet line for everyone ("Maria: every visit"), and writers can stop it there.
 *
 * A list imports it from here, not the folder's index, which has the adder.
 * The entry page shows it in parts, one per section (`part`, given only the
 * roles of that section), with the section's own role unnamed (`bare`): its
 * heading says it.
 *
 * With `fill`, a writer also has "Fill it" beside each open need
 * (`FillNeed`, as in the People sheet's Roles needed), which puts someone
 * else in it, with Undo (`useClaims`' fill, a draft saved first with its
 * `ensureStored`). On a visit of a repeating event someone picked for a
 * built-in role asks which visits too (`useFillScope`).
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
  /** Roles the section's heading says already: chips without the role's name before them, a need with no role as "Anyone". */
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
  const { id: groupId, canWrite, easyRole } = useGroup();
  const t = useText(entryMembersText);
  const { meId, nameOf, nameOfMember } = usePeopleNames(members);
  const words = useWords();
  const roleWord = (role: EntryRole) => roleNameOf(role, roleNames, words);
  const listLabel = (role: EntryRole) => roleWord(role) ?? t("sections.assigned");
  const {
    region,
    acted,
    error,
    act,
    write,
    attempt,
    claim,
    release,
    fillMove,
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
  const isMine = (holder: StandingHolder | undefined) =>
    !!holder && "userId" in holder && holder.userId === meId;
  /** Whether they may stop `holder`: given to the saved person linked to them, it's a writer's to take off. */
  const mayStop = (holder: StandingHolder | undefined) => canWrite || !(holder && "contactId" in holder);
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
  const scopes = useFillScope({
    entry: { id: entryId, seriesId: series?.seriesId },
    members,
    ensureStored: fill?.ensureStored ?? stored,
    roleWord,
    nameOfMember,
  });
  /** Fill `role` with whoever was picked, on this visit or every one. */
  const pick = async (role: EntryRole, person: AssignPick) => {
    // The question, if it's asked, opens with "Fill it" focused, and Cancel goes back to it.
    refocus.current = role;
    setPicking(null);
    const name = pickName(person, nameOfMember);
    const roles = await scopes.ask([role], person, name);
    if (!roles) return;
    if (roles.length) await scopes.put({ roles, person, name, move: fillMove(role) });
    else fillWith(role, person, name);
  };
  /**
   * What stopping someone else says. A saved person's visits put on one at a
   * time go too (`releaseEveryVisit`), but not those they're on in another
   * role (`otherRoles`): only a sentence that names the role is true then.
   * Nor a visit edited alone that they have it on (`stillOn`): then they only
   * no longer have every visit, as a member.
   */
  const stoppedText = (
    holder: StandingHolder,
    role: string | null,
    left: { otherRoles?: boolean; stillOn?: boolean },
  ) => {
    const name = nameOfHolder(holder, nameOfMember);
    if ("userId" in holder || left.stillOn) return sayRole(t, "fill.every.stopped", role, { name });
    return role === null && left.otherRoles
      ? t("noRole.stoppedButRoles", { name })
      : sayRole(t, "fill.every.stoppedAll", role, { name });
  };
  /**
   * Take `role` on every visit, or stop (`taking` false; a writer may stop
   * `holder`, someone else), with Undo of the whole: one move when they hold
   * it here (`here`); else this visit's rows never show it, so focus goes to
   * "I'll take it", or the region.
   */
  const every = (
    role: EntryRole,
    taking: boolean,
    here = true,
    holder: StandingHolder = { userId: meId },
  ) => {
    act();
    const run = (claimed: boolean, writes: () => Promise<ActionResult>) =>
      here ? write(role, claimed, writes) : attempt(writes);
    if (!here) {
      const claimNext = region.current?.querySelector<HTMLElement>(`[data-open-need=${role}] [data-claim]`);
      (claimNext ?? region.current)?.focus({ preventScroll: true });
    }
    void run(taking, async (): Promise<ActionResult> => {
      const { putOnEveryVisit, releaseEveryVisit, undoEveryVisit } = await everyVisit();
      const db = getSync();
      const res = taking
        ? { otherRoles: false, stillOn: false, ...(await putOnEveryVisit(db, entryId, role, holder)) }
        : {
            ...(await releaseEveryVisit(db, entryId, role, holder)),
            taken: 0,
            held: { count: 0, names: [] },
          };
      if (!res.ok) return sayHolder(res);
      const { taken: count, held } = res;
      const [name, ...more] = held.names;
      toast({
        message: !taking
          ? isMine(holder)
            ? sayRole(t, "claim.every.stopped", roleWord(role))
            : stoppedText(holder, roleWord(role), res)
          : !held.count
            ? t("claim.every.taken", { count })
            : name && !more.length
              ? t("claim.every.takenHeld", { count, name, held: String(held.count) })
              : t("claim.every.takenHeldOthers", { count, held: String(held.count) }),
        undo: () => void run(!taking, async () => sayHolder(await undoEveryVisit(db, res.change))),
        data: { "data-every-visit": taking ? "taken" : "stopped" },
      });
      return { ok: true };
    });
  };
  const { roles, open, links, needed } = read;
  const all = whole ?? read;
  /** The standing roles shown on neither part: with the part that doesn't fill. */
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
  /**
   * Who has `role` on every visit, and its stop: the reader's own where they
   * don't hold it on this visit (else the stop is beside their chip), anyone
   * else's always, the stop only for writers. `named`: nothing beside it says the role.
   */
  const standing = (role: EntryRole, { holdsHere = false, named = false } = {}) => {
    const holder = series?.holders.get(role);
    if (!holder || (isMine(holder) && holdsHere)) return null;
    if (isMine(holder))
      return (
        <div className="flex w-full flex-wrap items-center gap-1.5" data-every-visit-mine={role}>
          <span className="text-muted text-sm">{sayRole(t, "claim.every.yours", roleWord(role))}</span>
          {mayStop(holder) && (
            <Button variant="ghost" size="xs" onClick={() => every(role, false, false)} data-stop-every="">
              {t("claim.every.stop")}
            </Button>
          )}
        </div>
      );
    const name = nameOfHolder(holder, nameOfMember);
    return (
      <div className="flex w-full flex-wrap items-center gap-1.5" data-every-visit-holder={role}>
        {named && roleWord(role) && <span className="text-muted text-sm">{roleWord(role)}</span>}
        <span className="text-muted text-sm">{t("fill.every.holds", { name })}</span>
        {canWrite && (
          <Button
            variant="ghost"
            size="xs"
            aria-label={sayRole(t, "fill.every.stopLabel", roleWord(role), { name })}
            onClick={() => every(role, false, false, holder)}
            data-stop-every=""
          >
            {t("fill.every.stop")}
          </Button>
        )}
      </div>
    );
  };
  const chipOf = (role: EntryRole, person: EntryPerson): ListChip => {
    const label = nameOf(person);
    return {
      ...personChip(person, label, members),
      // An easy role has no providers' pages to open.
      ...(person.type === "contact" &&
        person.contact &&
        !easyRole && { to: appUrls.provider(groupId, person.contactId) }),
      ...(person.type === "member" && !easyRole && { to: appUrls.memberPage(groupId, person.userId) }),
      ...(ownClaims(person).length > 0 && {
        removeLabel: sayRole(t, "remove.label", roleWord(role), { name: label }),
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
      {roles.map(({ role, people: held }) => {
        // Someone also in a role shows there alone, but for a claim of the reader's own, which has its ×.
        const nameless = isNoRole(role) && withoutRole(held, roles);
        const people = nameless
          ? held.filter((person) => nameless.includes(person) || ownClaims(person).length > 0)
          : held;
        if (!people.length) return <Fragment key={role}>{standing(role)}</Fragment>;
        const holdsHere = people.some((person) => ownClaims(person).length > 0);
        return (
          <Fragment key={role}>
            <div className="flex flex-wrap items-center gap-1.5" data-people-role={role}>
              {!bare.includes(role) && roleWord(role) && (
                <span className="text-muted text-sm">{roleWord(role)}</span>
              )}
              <ChipList label={listLabel(role)} chips={people.map((person) => chipOf(role, person))} />
              {isMine(series?.holders.get(role)) && holdsHere && mayStop(series?.holders.get(role)) && (
                <Button variant="ghost" size="xs" onClick={() => every(role, false)} data-stop-every="">
                  {t("claim.every.stop")}
                </Button>
              )}
            </div>
            {standing(role, { holdsHere })}
          </Fragment>
        );
      })}
      {open.map(({ role, stored }) => (
        <Fragment key={role}>
          <div
            className={`flex flex-wrap items-center gap-1.5 ${picking === role ? "w-full" : ""}`}
            data-open-need={role}
          >
            <Badge tone="info">
              {bare.includes(role) ? t("noRole.anyone") : sayRole(t, "need.open", roleWord(role))}
            </Badge>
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
                    there={(whole ?? read).roles.find((r) => r.role === role)?.people ?? []}
                    onPick={(person) => void pick(role, person)}
                    onClose={(reason) => {
                      refocus.current = reason === "escape" ? role : null;
                      setPicking(null);
                    }}
                  />
                </FillNeed>
              </Suspense>
            )}
          </div>
          {!all.roles.some((r) => r.role === role) && standing(role)}
        </Fragment>
      ))}
      {strays.map((role) => (
        <Fragment key={role}>{standing(role, { named: true })}</Fragment>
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
      {series && fills && <NeedScopeDialog {...scopes.dialog} />}
    </div>
  );
}
