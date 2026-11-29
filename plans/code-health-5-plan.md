# Plan: Code health 5

> Source PRD: [`plans/code-health-5-prd.md`](code-health-5-prd.md). User-story numbers (US) refer to it. Backlog item B-1060. Topic `code-health-5`.

## Status

**From the user:** none yet.

**Landing mode:** run everything through (dispatcher start, 2026-11-28): start every ready slice, land each green wave, ask only real questions via `risa ask`.

**Models:** slices 1–6 on sonnet (each edit spelled out line by line in the plan).

**Where it stands:** 2026-11-28 wave 1 (slices 1–5) all merged; slice 6 merged (b95236395), every slice in; B-1060 done; full CI requested on c3c707707 (`risa tier`: scripts/eslint/role-guard.mjs, no rule covers it) as the gate for both waves; it braked on static (Format: this plan's Status table, my edit), fixed; dev synced (e417e82cc); full CI green on it (run 46202894111; quarantined emergency.browser.test.tsx failed, already quarantined, passed on the components run); slice worktrees removed; PR #367 opened; care-groups.md folded; Codex review next; wave 1's CI run requested at components (`risa tier`: profileWorld.tsx) on d99fe26dd; slice 6 then reruns it on the tip; wave 1's worktrees stay until green; backlog ingest found nothing new for this topic.

| Slice | Wave | State  | Merge into `prd/code-health-5` (slice commits) |
| ----- | ---- | ------ | ---------------------------------------------- |
| 1     | 1    | merged | 30916aaf3 (367295056)                          |
| 2     | 1    | merged | 49b4ab11d (12652460e)                          |
| 3     | 1    | merged | a21425af3 (7fd05d8f1)                          |
| 4     | 1    | merged | 3abd4f7a8 (5b8e8df3e, 1a91a810c)               |
| 5     | 1    | merged | a8b68ed17 (d6386f472)                          |
| 6     | 2    | merged | b95236395 (817393543)                          |

**Open:** at landing, message prd-fixes-bug ("Capt Saru · prd-fixes-bug"): it holds B-1066 (careGroupService skipGroupMail) until code-health-5 lands in dev.

**Backlog:** claim B-1060 when slice 1 starts; run `risa backlog done B-1060` when slice 6 has merged.

| Item                                     | Slices           |
| ---------------------------------------- | ---------------- |
| B-1060 role-name checks onto role module | 1, 2, 3, 4, 5, 6 |

## Architectural decisions

Durable decisions every slice follows:

- **No behaviour change, no migration, no new dependency.** Every existing test passes unchanged; a role that would gain or lose access means stop and tell the orchestrator. The one visible change is the connector overview's article (slice 4).
- **Only comparisons move.** A role named as data stays: a model filter's `value: "owner"`, an insert or invite made with role `"owner"`, the system's `"owner" as const`, an audit's `role: "owner"`.
- **The checks come from the role module:** `isOwnerRole`, `isManagerRole`, `isWriterRole`, imported the way the file's package already does (`../constants` inside `packages/data`, `@caretook/data/permissions` elsewhere). No new export.
- **Slices 1–5 leave the guard's list alone**; slice 6 empties its "swept by code-health-5" entries. Until then their files are exempt, so a slice checks by search: no `===`/`!==` comparison of a role with a group role's name left in its files.
- **Comments say what the code does.** No new comment names a slice, a PRD or this plan.
- **Loops don't edit AGENTS.md or existing docs.** The orchestrator folds the docs at landing.

## How to run this plan

- **Waves:** (1, 2, 3, 4, 5) → 6. Slice 6 removes the exempt entries, so it needs every sweep merged.
- **Gates:** the tier the check plan proposes (it runs the services', connectors' and screens' other tests); no browser checks (no flow across the server and sync changes).
- **Shared files inside a wave:** none. Each slice's files are in its _What to build_.
- **Docs at landing (the orchestrator):** `docs/domain/care-groups.md`: the guard's exempt list holds only the staff-role files.
- **When it's done:** set `code-health-5` done.

---

## Slice 1: Member and invite services

Stack: no · Reads: docs/domain/care-groups.md · Tests: integration · Model: sonnet · Check: packages/data/src/services/careGroupMember.int.test.ts

**Backlog:** B-1060. **User stories:** 1.

**What to build** (PRD _The swaps_)

- `packages/data/src/services/careGroupMemberService.ts`: `actorIsOwner` returns `isOwnerRole(role)`; `create`'s `data.role === "owner"` → `isOwnerRole(data.role)`; `updateRole`'s `target.role === "owner" || role === "owner"` → `isOwnerRole(target.role) || isOwnerRole(role)` and its `target.role === "owner"` → `isOwnerRole(target.role)`; `remove`'s `target.role === "owner"` → `isOwnerRole(target.role)`.
- `packages/data/src/services/careGroupInviteService.ts`: `ensureMayInviteRole`'s `role !== "owner"` → `!isOwnerRole(role)` and `mine === "owner"` → `isOwnerRole(mine)`; the link invite's `mine !== "owner" && mine !== "admin"` → `!isManagerRole(mine)`; `isStaffOwnerInvite`'s `invite.role === "owner"` → `isOwnerRole(invite.role)`. `actorRole`'s `"owner" as const` stays (data).

**Acceptance criteria**

- [ ] No role-name comparison left in either file.
- [ ] `careGroupMember.int.test.ts` passes unchanged (the invite tests run at the gate).

**Blocks:** 6.

## Slice 2: Group and staff-admin services

Stack: no · Reads: docs/domain/care-groups.md, docs/domain/admin.md · Tests: integration · Model: sonnet · Check: packages/api/src/admin/groupsAdmin.int.test.ts

**Backlog:** B-1060. **User stories:** 1.

**What to build** (PRD _The swaps_)

- `packages/data/src/services/careGroupService.ts`: both `role !== "owner"` (connectors owner-only, delete owner-only) → `!isOwnerRole(role)`.
- `packages/data/src/services/groupAdminService.ts`: both `membership.role === "owner"` (the former owner on a role change and on removal) → `isOwnerRole(membership.role)`. The owners filter, `role: "owner"` on promote and on the staff owner invite, and its audit stay (data).

**Acceptance criteria**

- [ ] No role-name comparison left in either file.
- [ ] `groupsAdmin.int.test.ts` passes unchanged (group deletion and connector grants run at the gate).

**Blocks:** 6.

## Slice 3: Assistant-request and calendar-setting services

Stack: no · Reads: docs/domain/connectors.md, docs/domain/calendars.md · Tests: integration · Model: sonnet · Check: packages/api/src/connectors/assistantRequest.int.test.ts

**Backlog:** B-1060. **User stories:** 1.

**What to build** (PRD _The swaps_)

- `packages/data/src/services/assistantRequestService.ts`: `role === "owner"` (an owner can't ask) → `isOwnerRole(role)`. The owners filter stays (data).
- `packages/data/src/services/calendarSettingService.ts`: `role !== "owner"` (details owner-only) → `!isOwnerRole(role)`.

**Acceptance criteria**

- [ ] No role-name comparison left in either file.
- [ ] `assistantRequest.int.test.ts` passes unchanged (the calendar settings' tests run at the gate).

**Blocks:** 6.

## Slice 4: The connector consent page and overview

Stack: no · Reads: docs/domain/connectors.md · Tests: integration · Model: sonnet · Check: packages/api/src/connectors/mcp.int.test.ts

**Backlog:** B-1060. **User stories:** 1, 4.

**What to build** (PRD _The swaps_)

- `packages/api/src/connectors/connect.ts` `offGroups`: `group.role !== "owner"` → `!isOwnerRole(group.role)`.
- `packages/api/src/connectors/tools/groupOverview.ts`: the "You are a/an" article is `an` when `ctx.role` starts with a vowel (`/^[aeiou]/`), else `a`; the role's name in the text stays.

**Acceptance criteria**

- [ ] `mcp.int.test.ts`'s overview test asserts the owner's text contains `You are an owner;`.

**Blocks:** 6.

## Slice 5: The group details page and the profile test world

Stack: no · Reads: docs/domain/components.md, docs/domain/profiles.md · Tests: component · Model: sonnet · Check: apps/web/app/routes/app/groups/profile/profile.browser.test.tsx

**Backlog:** B-1060. **User stories:** 3, 5.

**What to build** (PRD _The swaps_)

- `apps/web/app/routes/app/groups/settings/details/route.tsx`: both `group.role === "owner"` (the details-shared-outside and delete-group cards) → `isOwnerRole(group.role)`.
- `apps/web/app/routes/app/groups/profile/profileWorld.tsx`: drop the local `isWriter`; `rowsFor` uses `isWriterRole(role)` for the writers-only recipient details.

**Acceptance criteria**

- [ ] No role-name comparison left in `route.tsx`.
- [ ] `profile.browser.test.tsx` passes unchanged (the world's other users, in the profile and medications folders, and the settings tests run at the gate).

**Blocks:** 6.

## Slice 6: The guard exempts only staff roles

Stack: no · Reads: docs/domain/care-groups.md · Tests: unit · Model: sonnet · Blocked by: 1, 2, 3, 4, 5 · Check: scripts/eslint/rules.test.mjs

**Backlog:** B-1060. **User stories:** 2.

**What to build** (PRD _The guard_)

- `scripts/eslint/role-guard.mjs` `ROLE_NAMES_ALLOWED`: remove the nine "swept by code-health-5" entries; the reason's type and the doc comment name "staff roles" alone.
- `scripts/eslint/rules.test.mjs`: the reason assertion accepts only "staff roles".

**Acceptance criteria**

- [ ] `rules.test.mjs` passes; `pnpm lint` is clean (the nine files now pass the guard).

**Blocks:** none.
