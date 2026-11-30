# Plan: Invite, connect and member nudges (onboarding-3)

> Source PRD: [`plans/onboarding-3-prd.md`](onboarding-3-prd.md). Backlog items B-665, B-858, B-901.

## Status

**From the user:** nothing yet beyond the PRD.

**Landing mode:** run everything through (2026-11-29, the run-through start): start every ready slice, land each green wave, ask only real questions.

**Now:** wave 2 (slice 3) landed 2026-11-29 as 2528de2ef (PR 464, `--no-review`: Codex out of credits; CI components 46327212061 green on 13b92a9b4; app-shell, first-sync and invites browser checks green; not the `--suite`, which the user's memory says to ask for first); docs folded (app-shell's nudge order), slice worktree removed, report filed. Wave 1 landed as d8b8fb3ca. **Wave 3: slices 4 and 5 merged, synced (fba238d33), CI components run and the app-shell, first-sync and invites browser checks requested** 2026-11-29 (boundary done: ingest empty, synced, `fixes-ui` idle and out of the Timeline): slices 4 and 5 (both opus, an agent each). **Next:** merge them in plan order, then `risa ci run` at `risa tier`. app-shell.md is at its budget: trim what you fold in (slice 4: the Welcome's `InviteSomeoneCard` words go). B-665, B-858, B-901 stay claimed; done with their last slice (B-665: slice 4, B-858: 5, B-901: 6).

| Slice | Wave | State  | Merge into `prd/onboarding-3` (slice commits) |
| ----- | ---- | ------ | --------------------------------------------- |
| 1     | 1    | landed | 81281ae0f (b010509dc)                         |
| 2     | 1    | landed | 62ff9d7cb (5018c8a15)                         |
| 3     | 2    | landed | f786fe234 (d4b9ad08b)                         |
| 4     | 3    | merged | c34a9efad (f230472bc)                         |
| 5     | 3    | merged | 6b1cdd2df (e5e1e205c, b77c0716e)              |
| 6     | 4    | —      |                                               |

**Notes for later slices:** `appUrls.inviteMember` carries no `location.state` or hash (the replace drops them), and an arrival that isn't allowed opens nothing later; `useSetupNudges.ts` `OPEN_URLS` is keyed by `OfferedNudge` (the ids in `SETUP_NUDGE_ORDER`), so slice 5's id needs its entry to typecheck; slice 6's separate order must widen `OfferedNudge`; its facts spread `live.facts`, so slice 5 adds `connected` in that memo; look at the contact message at phone width in slice 6.

## Decisions every slice follows

- Nudges only point: no medical facts, never an action's only path. Toasts through `ui/` only.
- Shared routes export no server `loader` or `action`. No migration, no dependency, no new browser check. Test data is fictional.
- The test device and seeds retire every id in `SETUP_NUDGES`, so other tests meet no new nudge.

## How to run this plan

- Wave 1: slices 1 and 2. Wave 2: slice 3. Wave 3: slices 4 and 5 (slice 4 is the Timeline, slice 5 the scheduler). Wave 4: slice 6.
- **Slice 4 is over the file budget on purpose:** deleting the card breaks four component tests at once, and they can't land apart from it. Two only swap which card they watch.
- `fixes-ui` touches the Timeline folder: the orchestrator starts slice 4 when `risa backlog prd list` shows its current wave isn't there.

## Slice 1: The record knows the new nudges

Stack: no · Reads: docs/domain/app-shell.md, docs/domain/data-layer.md, docs/domain/api.md · Tests: unit, integration · Blocked by: none · Check: packages/api/src/app-shell/me.int.test.ts

**User stories:** storage for all. **Blocks:** 3, 5, 6.

**Build:**

- `packages/data/src/db/schema/app-shell/userPreferences.ts` `SETUP_NUDGES`: append `"invite"`, `"connect"` and `"contact"`.
- `apps/web/app/routes/app/groups/layout/useSetupNudges.ts` `MESSAGES`: the new ids' wording, so the record still names every id.
- `packages/data/src/db/seeds/setupDismissed.test.ts` `DONE`: from `SETUP_NUDGES`, so a later id needs no edit.

**Acceptance criteria:**

- [ ] Integration (`me.int.test.ts`): a saved retirement of each new id comes back from `me.get`; an unknown id is still refused.
- [ ] `SETUP_NUDGE_ORDER` is unchanged: no new nudge shows yet.

## Slice 2: Members opens the invite form from its address

Stack: no · Reads: docs/domain/app-shell.md, docs/domain/components.md, docs/domain/care-groups.md · Tests: component · Blocked by: none · Check: apps/web/app/routes/app/groups/settings/members/invites.browser.test.tsx

**User stories:** US 1. **Blocks:** 3.

**Build:**

- `apps/web/app/lib/care-groups/urls.ts`: `inviteMember(groupId)` (new), the Members page with `?invite=1`, in `appUrls`.
- `apps/web/app/routes/app/groups/settings/members/InviteSheet.tsx` `InviteButton`: with `invite=1` in the search params and the form allowed (a role that may invite, online, `enabled`), the sheet starts open and the parameter goes (replace), so reload and Back don't reopen it. The address changing while the page is up opens it too.

**Acceptance criteria:**

- [ ] Component: `?invite=1` as an owner opens the sheet and the address loses it; closing doesn't reopen it.
- [ ] Component: offline, with email invites off, or as a caretaker, no sheet opens.

## Slice 3: The invite nudge

Stack: no · Reads: docs/domain/app-shell.md, docs/domain/components.md · Tests: unit, component · Blocked by: 1, 2 · Check: apps/web/app/routes/app/groups/layout/setupNudges.browser.test.tsx

**User stories:** US 1, 2. **Blocks:** 4, 5.

**Build:**

- `apps/web/app/lib/app-shell/gettingStarted.sync.ts` `FACTS_SQL`: `others` (another member, any role), as `facts.hasOtherMember`.
- `apps/web/app/lib/app-shell/setupNudges.ts`: `SetupNudgeFacts` gains `hasOtherMember`; `SETUP_NUDGE_ORDER` gains invite after entry, done on it.
- `useSetupNudges.ts`: passes the fact; the invite nudge's Open goes to `appUrls.inviteMember`.

**Acceptance criteria:**

- [ ] Unit (`setupNudges.test.ts`, its order assertion extended): invite follows entry; another member ends it; Don't ask again ends it.
- [ ] Component: with help and entry retired, a lone creator gets it and Open lands on Members with `invite=1`; a member syncing in means none shows.

## Slice 4: The Invite someone card leaves the Timeline

Stack: no · Reads: docs/domain/timeline.md, docs/domain/app-shell.md, docs/domain/components.md · Tests: component · Blocked by: 3 · Check: apps/web/app/routes/app/groups/timeline/timelineWelcome.browser.test.tsx

**User stories:** US 3. **Blocks:** 6.

**Build:**

- Delete `apps/web/app/routes/app/groups/timeline/InviteSomeoneCard.tsx`. `TimelineWelcome.tsx` `TimelineWelcome` renders nothing where it rendered the card; `easy` stays for the welcome's type size.
- `scripts/project/check-areas.d/timeline`: its line goes. `apps/web/app/lib/care-groups/members.sync.ts` `otherMembersQuery` goes (only the card used it).
- `newGroup.browser.test.tsx`: the card's `describe` block and the stand-in go. `timelineJump.browser.test.tsx` and `timelineJumpPaging.browser.test.tsx`: the card above the landing becomes the welcome (an invited member's, with an earlier owner in the fixtures), which goes when dismissed in settings instead of when someone joins.

**Acceptance criteria:**

- [ ] Component: a lone owner's full and easy timelines have neither card; an admin who dismisses the welcome sees nothing in its place.
- [ ] The jump tests still cover a card arriving above the landing and one leaving (B-779).
- [ ] `grep -r "invite-card\|InviteSomeone" apps scripts` finds nothing.

## Slice 5: The connect-assistant nudge

Stack: no · Reads: docs/domain/app-shell.md, docs/domain/connectors.md, docs/domain/components.md · Tests: unit, component · Blocked by: 3 · Check: apps/web/app/routes/app/groups/layout/connectNudge.browser.test.tsx

**User stories:** US 4. **Blocks:** 6.

**Build:**

- `apps/web/app/routes/app/groups/layout/useConnected.ts` (new): while enabled, reads `rpc.connector.listMine()` on enabling and on window focus; true or false by whether a grant has this `groupId`; null until answered and on any failure.
- `setupNudges.ts`: `SetupNudgeFacts` gains `connected: boolean | null`; connect is last in the order, done unless it is `false`. A pure `wantsConnected` says when to read: the setter, settings known, opened, every earlier nudge done or retired, connect not retired.
- `useSetupNudges.ts`: the hook and the fact; Open goes to `appUrls.groupSettings(id, "assistants")`.

**Acceptance criteria:**

- [ ] Unit (`setupNudges.test.ts`): connect is last; unknown and connected show none; `wantsConnected`'s cases.
- [ ] Component (`connectNudge.browser.test.tsx`, new, with `apiCalls`): no grant for this group shows it and Open reaches Assistants; a grant for it, offline, and a refused read show none; with an earlier nudge waiting, `connector.listMine` isn't called.

## Slice 6: Invited members' nudges by role

Stack: no · Reads: docs/domain/app-shell.md, docs/domain/care-groups.md, docs/domain/components.md · Tests: unit, component · Blocked by: 4, 5 · Check: apps/web/app/routes/app/groups/layout/memberNudges.browser.test.tsx

**User stories:** US 5 to 8. **Blocks:** none.

**Build:**

- `gettingStarted.sync.ts` `FACTS_SQL`: `has_contact` (the caller's `care_group_member` row has a relationship, or shares any field by its `shared_fields`) and `own_entry` (a live, not system-written `timeline_entry` with `created_by` the caller), as `facts.hasContact` and `facts.hasOwnEntry`.
- `setupNudges.ts`: `memberNudgeOrder(role)` (new): contact for owner, admin, caretaker and viewer; entry (done on `hasOwnEntry`) for roles that can log, easy helper included, by the permissions helpers; `[]` for an easy viewer, an unknown role or none. `nextSetupNudge` uses it in place of returning none for a non-setter; every other rule (known settings, `setupDismissed`, retired, the hourly slot) is shared.
- `useSetupNudges.ts`: the facts; contact's Open goes to `appUrls.groupSettings(id, "members")`; the entry wording stays for both.

**Acceptance criteria:**

- [ ] Unit (`setupNudges.test.ts`, its "anyone who doesn't set the group up" case replaced): each of the six roles' order; the setter's order is unchanged; none before the welcome is dismissed; someone else's entry doesn't end the member's.
- [ ] Component (`memberNudges.browser.test.tsx`, new): a caretaker who has dismissed the welcome gets contact, Open reaches Members, and after Don't ask again the entry nudge follows; with details shared, entry comes first; an Easy helper gets only entry; a viewer only contact; an Easy viewer none.
