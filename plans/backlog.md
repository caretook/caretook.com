# Backlog tracker

Agents keep this file; you review it. **Add new things in [inbox.md](inbox.md)**, not here. Each item below came from an inbox line (or an agent), and has an id, a status, the PRD it belongs to, and notes.

**Statuses:** inbox (new, not triaged) → triaged (a PRD proposed: check it) → in-progress (claimed) → ready (done in its PRD branch) → landed (in `dev`) → staging → live, or dropped.

## PRDs

The PRD registry: **row order is the priority**. Edit it only with `pnpm backlog prd` (`add`, `set`, `move`); `pnpm backlog prd list` shows each topic's state (to-write, planned, running, idle, hold, done), worked out from git and the items. At most three PRD orchestrators run at once.

`Flags`: `hold` (waits on the user), `done`, `standing` (never finishes; runs while it has waiting items), `alone` (nothing else runs beside it). `After`: the topics it comes after. `Hot files`: repo path prefixes it shares.

| PRD | Flags | After | Hot files | Doc and notes |
| --- | ----- | ----- | --------- | ------------- |
| `fixes-bug` | standing | — | — | plan: plans/fixes-bug-plan.md, rules: plans/fixes-rules.md |
| `fixes-ui` | standing | — | — | plan: plans/fixes-ui-plan.md, rules: plans/fixes-rules.md |
| `marketing-3` | done | — | `apps/web/app/routes/marketing/sections/`, `apps/web/app/routes/marketing/home/`, `apps/web/app/routes/marketing/features/`, `apps/web/app/routes/marketing/layout/`, `apps/web/app/routes/marketing/accessibility/`, `apps/web/app/routes/marketing/contact/route.tsx`, `apps/web/app/routes/marketing/site/pages.ts`, `apps/web/app/routes/marketing/routes.ts`, `scripts/browser-checks/marketing.spec.mjs`, `docs/research/` | to write: marketing copy and site refresh (B-887, B-888, B-855, B-836, B-563, B-829); split from the held marketing topic 2026-11-28 by the user |
| `account-security` | done | — | `packages/auth/`, `packages/api/src/rateLimit.ts`, `packages/api/src/procedures.ts`, `packages/api/src/connectors/http.ts`, `packages/api/src/calendars/feed.ts`, `packages/api/src/marketing/publicForms.ts`, `packages/data/src/services/careGroupMemberService.ts`, `packages/data/src/services/careGroupInviteService.ts`, `packages/data/src/services/joinRequestService.ts`, `packages/data/src/services/connectorGrantService.ts`, `packages/data/src/services/groupAdminService.ts`, `packages/data/src/services/accountAdminService.ts`, `packages/data/src/services/adminAuditService.ts`, `packages/data/src/db/roles/`, `packages/notifications/`, `scripts/browser-checks/session-end.spec.mjs`, `scripts/browser-checks/roundtrip.spec.mjs` | to write (B-85: two-factor required for owners, admins and staff; breached-password check) · Depends on: `invites` (done); B-80 (the Devices page) first (soft) · Hot files: `packages/auth`, account settings, group settings Members, `careGroupService` and the access-code and invite flows (owners must enrol) |
| `free-limits` | done | — | `packages/data/src/services/careGroupService.ts`, `packages/data/src/services/groupLimitService.ts`, `packages/data/src/db/schema/admin/appSettings.ts`, `packages/data/src/db/schema/admin/staffRules.ts`, `packages/data/src/db/schema/admin/adminAudit.ts`, `packages/data/src/db/schema/auth/user.ts`, `packages/data/src/db/migrations/`, `packages/data/src/permissions/auth.ts`, `packages/api/src/admin/usersAdmin.ts`, `apps/web/app/routes/admin/user/` | — |
| `onboarding-2` | done | — | `apps/web/app/routes/app/groups/setup/`, `apps/web/app/lib/app-shell/groupSetup`, `apps/web/app/lib/app-shell/setupNudges`, `apps/web/app/lib/app-shell/gettingStarted`, `apps/web/app/lib/app-shell/me.ts`, `apps/web/app/routes/app/groups/layout/`, `apps/web/app/components/ui/toastQueue.ts`, `apps/web/app/routes/app/groups/timeline/GettingStartedCard.tsx`, `apps/web/app/routes/app/groups/timeline/WelcomeCard.tsx`, `apps/web/test/device.tsx`, `packages/data/src/db/schema/app-shell/userPreferences.ts`, `packages/data/src/services/userService.ts`, `packages/data/src/db/seeds/setupDismissed`, `packages/api/src/app-shell/me.ts`, `scripts/browser-checks/first-sync.spec.mjs`, `scripts/browser-checks/invites.spec.mjs`, `apps/web/app/components/providers/` | — |
| `shared-displays` | done | `todo-subtasks-3`, `tags-3` | `apps/web/app/routes/app/groups/search/`, `apps/web/app/components/entry/`, `apps/web/app/components/medications/MedicationCard.tsx`, `apps/web/app/components/medications/index.ts`, `apps/web/app/components/providers/`, `apps/web/app/components/todos/TodoRow.tsx`, `apps/web/app/components/todos/LinkToBox.tsx`, `apps/web/app/routes/app/groups/planner/`, `apps/web/app/routes/app/groups/providers/ProviderListItem.tsx`, `apps/web/app/routes/app/groups/provider/ProviderMedications.tsx`, `apps/web/app/routes/app/groups/medication/MedicationProviders.tsx`, `apps/web/app/routes/app/groups/todo/TodoLinks.tsx`, `apps/web/app/routes/app/groups/todo/TodoEntryLinks.tsx`, `apps/web/app/lib/tags/tagPicker.ts` | — |
| `connectors-3` | done | `planner-3` | `packages/api/src/connectors/tools/`, `packages/api/src/connectors/links`, `packages/api/src/connectors/readTools.int.test.ts`, `packages/api/src/connectors/mcp.int.test.ts`, `packages/api/src/connectors/protocol.test.ts`, `packages/data/src/db/schema/medications/doseRecord`, `packages/data/src/db/schema/medications/dueDoses.ts`, `packages/data/src/db/schema/medications/index.ts`, `packages/data/src/services/assistantActionService.ts`, `packages/data/src/services/medicationService.ts`, `packages/data/src/db/schema/assistant/quickEntryNewItem.ts`, `apps/web/app/components/quick-entry/quickEntryCards.ts` | to write (B-252: a connector tool to read the dosing schedule beyond today; B-253: `add_todo` can make a repeating todo) · Depends on: B-253 after `planner-2` in `dev` (last item B-248); B-252 has none · Hot files: `packages/api/src/connectors/tools/` (`todaysDoses.ts` or a new schedule tool, `writes.ts`), the server instructions |
| `orchestration-split-4` | done | `orchestration-split-3` | `scripts/loops/`, `scripts/ci/`, `scripts/project/project-data.test.mjs`, `vitest.config.ts`, `docs/agents/project-config.md` | Stage 1d of B-543, before the Risa move: the core's tests stand alone in a copy holding only the core files |
| `orchestration-split-3` | done | `orchestration-split-2` | `scripts/loops/`, `scripts/backlog/`, `scripts/ci/`, `scripts/project/`, `scripts/deploy/workflows`, `.githooks/`, `package.json`, `vitest.config.ts`, `.github/workflows/`, `docs/`, `apps/web/test/`, `risa.json` | — |
| `todo-subtasks-2` | done | `todo-subtasks` | `apps/web/app/lib/todos/todoList.ts`, `apps/web/app/lib/todos/plannerTodos.ts`, `apps/web/app/lib/todos/todoStrip.ts`, `apps/web/app/components/todos/`, `apps/web/app/routes/app/groups/todos/`, `apps/web/app/routes/app/groups/planner/`, `apps/web/app/routes/app/groups/timeline/` | — |
| `fixes-nit` | standing | — | — | plan: plans/fixes-nit-plan.md, rules: plans/fixes-rules.md |
| `test-time-gates` | done | `orchestration-split-2` | `scripts/loops/check-`, `scripts/loops/metrics`, `scripts/loops/land.test.mjs`, `scripts/loops/recover.test.mjs`, `scripts/loops/rotate.test.mjs`, `scripts/loops/dispatch.test.mjs`, `scripts/project/check-body`, `scripts/ci/`, `.github/workflows/ci.yml`, `vitest.config.ts`, `risa.json` | to write (B-837): time limit gates for component tests, unit tests and the local quick check (aim 5 min, warn past 5, fail past 6, slowest files on a breach), with B-772 (trim slow component tests), B-781 (check time apart from waits) and B-370 (guards the quick check always runs). Cut from fixes-tooling by the user 2026-11-26 to run first |
| `test-time-gates-2` | done | `test-time-gates` | `.github/workflows/ci.yml`, `scripts/ci/tiers`, `scripts/ci/component-durations.json`, `scripts/ci/ci.test.mjs`, `scripts/ci/shards.test.mjs`, `scripts/ci/verdict.test.mjs`, `scripts/ci/browser-job.test.mjs`, `scripts/deploy/workflows.test.mjs`, `scripts/loops/time-gate`, `scripts/loops/recover.test`, `scripts/loops/recover-`, `scripts/loops/rotate.test`, `scripts/loops/rotate-` | — |
| `tags` | done | `symptom-catalog` | `packages/data/src/db/schema/tags/`, `packages/data/src/services/todoService.ts`, `packages/api/src/syncRegistry.ts`, `powersync/sync-config.yaml`, `apps/web/app/lib/sync/schema.ts`, `apps/web/app/lib/tags/`, `apps/web/app/lib/timeline/timelineFilters.ts`, `apps/web/app/lib/timeline/timeline.sync.ts`, `apps/web/app/routes/app/groups/timeline/FilterSheet.tsx`, `apps/web/app/routes/app/groups/timeline/TimelineFilters.tsx`, `apps/web/app/routes/app/groups/timeline/TimelineEntryRow.tsx`, `apps/web/app/routes/app/groups/entry/`, `apps/web/app/routes/app/groups/todo/`, `apps/web/app/routes/app/groups/todos/`, `apps/web/app/components/todos/`, `apps/web/app/routes/app/groups/planner/`, `apps/web/app/routes/app/groups/providers/`, `apps/web/app/routes/app/groups/medications/`, `apps/web/app/routes/app/groups/search/`, `scripts/browser-checks/sync-matrix.mjs` | to write (B-548): group-wide tags on every record, filterable on each list and in search; adds a migration |
| `todo-subtasks` | done | `planner-3`, `tags` | `packages/data/src/db/schema/todos/`, `packages/data/src/services/todoService.ts`, `packages/api/src/syncRegistry.ts`, `packages/api/src/connectors/tools/listTodos.ts`, `powersync/sync-config.yaml`, `apps/web/app/lib/sync/schema.ts`, `apps/web/app/lib/todos/`, `apps/web/app/lib/app-shell/unsavedChanges.ts`, `apps/web/app/components/todos/`, `apps/web/app/routes/app/groups/todo/`, `apps/web/app/routes/app/groups/todos/`, `scripts/browser-checks/sync-matrix.mjs` | **On hold 2026-11-24: planning paused by the user to save credits while away (nothing wrong with the topic).** to write (B-550): nested todos, 3 levels in code, parent auto-completes |
| `tags-2` | done | `todo-subtasks` | `packages/data/src/db/schema/tags/`, `packages/data/src/services/tagService.ts`, `packages/data/src/db/seeds/tags`, `packages/api/src/syncRegistry.ts`, `powersync/sync-config.yaml`, `apps/web/app/lib/sync/schema.ts`, `apps/web/app/lib/tags/`, `apps/web/app/components/tags/`, `apps/web/app/components/ui/tagLook`, `apps/web/app/routes/app/groups/entry/EntryPageHeader.tsx`, `apps/web/app/routes/app/groups/todo/`, `apps/web/app/routes/app/groups/todos/edit/`, `apps/web/app/routes/app/groups/provider/`, `apps/web/app/routes/app/groups/providers/edit/`, `apps/web/app/routes/app/groups/medication/MedicationHeader.tsx`, `apps/web/app/routes/app/groups/medications/MedicationTags.tsx`, `apps/web/app/routes/app/groups/timeline/TimelineEntry`, `apps/web/app/routes/app/groups/timeline/edit/` | — |
| `todo-subtasks-3` | done | `todo-subtasks-2` | `packages/data/src/db/schema/todos/`, `packages/data/src/services/todoService.ts`, `packages/data/src/services/calendarFeedService.ts`, `packages/data/src/services/calendarSyncService.ts`, `packages/api/src/connectors/tools/upcoming.ts`, `apps/web/app/lib/todos/`, `apps/web/app/components/todos/`, `apps/web/app/routes/app/groups/todos/`, `apps/web/app/routes/app/groups/todo/`, `apps/web/app/routes/app/groups/planner/` | Subtask rework: nested view on the Todos page and the todo's page, + quick add at any level, due-date rules (B-941, B-942, B-943). Held 2026-11-27: the user approves a summary of its plan before it starts; plan by hand (pnpm prd plan), then release. |
| `todo-links` | done | `todo-subtasks-3` | `apps/web/app/lib/todos/`, `apps/web/app/components/todos/`, `apps/web/app/routes/app/groups/todos/`, `apps/web/app/routes/app/groups/todo/`, `apps/web/app/routes/app/groups/entry/EntryTodos.tsx`, `apps/web/app/routes/app/groups/entry/route.tsx`, `apps/web/app/routes/app/groups/provider/route.tsx`, `apps/web/app/routes/app/groups/medication/route.tsx`, `apps/web/app/lib/core/recentlyViewed.ts`, `apps/web/app/lib/auth/forgetUserData.ts`, `apps/web/app/lib/search/search.sync.ts`, `apps/web/app/lib/search/searchTables.sync.ts`, `packages/data/src/db/schema/search/searchDocument.ts` | Todo link picker on site search (one box, type chips and typed type, richer matching, smart empty state) and quick add todos/subtasks from linkable pages; reuses B-942's quick add |
| `fixes-tooling` | standing | `test-gates` | `apps/web/app/routes/app/groups/timeline/`, `apps/web/app/components/`, `apps/web/app/routes/app/groups/settings/`, `apps/web/app/routes/app/groups/planner/`, `apps/web/app/routes/app/groups/profile/`, `apps/web/app/routes/app/groups/todos/`, `apps/web/app/routes/app/groups/todo/`, `apps/web/app/routes/admin/`, `apps/web/app/routes/account/`, `apps/web/app/routes/app/layout/`, `apps/web/app/routes/app/settings/`, `apps/web/app/routes/app/home/`, `apps/web/app/routes/app/groups/layout/`, `apps/web/app/routes/app/groups/entry/`, `apps/web/app/routes/app/groups/search/`, `apps/web/app/routes/app/groups/providers/`, `apps/web/app/routes/app/groups/provider/`, `apps/web/app/routes/app/groups/setup/`, `apps/web/app/routes/app/groups/period/`, `apps/web/app/routes/app/groups/new/`, `apps/web/app/routes/connectors/`, `apps/web/app/routes/dev/`, `apps/web/app/routes/marketing/`, `apps/web/app/routes/sign-in` | plan: plans/fixes-tooling-plan.md, rules: plans/fixes-rules.md. **On hold 2026-11-24: paused by the user after wave 6 so UI fixes can run (only one fixes topic at a time).** Its tool items moved to Risa with B-543 (2026-11-27); it keeps Caretook's own tests, flakes and check rules. |
| `fixes-perf` | standing | — | `apps/web/vite.config.ts`, `scripts/build/chunks`, `scripts/build/budget.json`, `scripts/ci/shards`, `scripts/ci/component-durations.json`, `scripts/ci/tiers.json`, `packages/api/src/sync`, `packages/data/src/db/client.ts`, `packages/data/src/services/providerService.ts` | plan: plans/fixes-perf-plan.md, rules: plans/fixes-rules.md |
| `sync-safety-2` | done | `sync-safety` | `packages/data/src/services/medicationService.ts`, `packages/data/src/services/medicationPassService.ts`, `packages/data/src/services/recipientConditionService.ts`, `packages/data/src/services/timelineEntryService.ts`, `packages/data/src/services/todoService.ts`, `packages/data/src/models/todo`, `packages/data/src/db/schema/medications/medication.ts`, `packages/api/src/syncRegistry.ts`, `apps/web/app/lib/todos/`, `apps/web/app/lib/auth/`, `apps/web/app/routes/sign-in.tsx`, `apps/web/app/lib/sync/index.ts` | planned 2026-11-25 (B-295, B-296, B-383, B-384, B-387, B-730; B-805 answered): change-entry times, repeating-todo races, sign-ins and tabs; held after two skeptic send-backs (the user split B-294 off to sync-safety-3); lift with flags=- once the assumed rows are read |
| `data-rights` | done | — | `packages/data/src/db/schema/core/scrub`, `packages/data/src/db/migrations/`, `packages/data/src/services/careGroupService`, `packages/data/src/services/careGroupInviteService`, `packages/data/src/services/joinRequestService`, `packages/data/src/services/todoService.ts`, `packages/data/src/db/schema/care-groups/careGroupConsent`, `packages/data/src/db/schema/auth/legalAcceptance`, `packages/data/src/db/schema/admin/adminAudit`, `packages/api/src/care-groups/`, `apps/web/app/lib/providers/`, `apps/web/app/lib/medications/`, `apps/web/app/lib/profiles/`, `apps/web/app/lib/todos/`, `apps/web/app/lib/timeline/entryDisplay`, `apps/web/app/lib/appointments/visitPrep`, `apps/web/app/components/entry/`, `apps/web/app/components/providers/`, `apps/web/app/routes/app/groups/entry/`, `apps/web/app/routes/app/groups/periods/`, `apps/web/app/routes/app/groups/provider/`, `apps/web/app/routes/app/groups/medication/`, `apps/web/app/routes/app/groups/profile/`, `apps/web/app/routes/app/groups/todo/`, `apps/web/app/routes/app/groups/todos/`, `apps/web/app/routes/app/groups/timeline/pass/`, `apps/web/app/routes/app/groups/settings/details/`, `scripts/browser-checks/roundtrip.spec.mjs`, `scripts/browser-checks/app-shell.spec.mjs` | plans/data-rights-prd.md; held after two plan send-backs (s49, s51), user chose the carve-out (a243) |
| `data-rights-2` | hold | `data-rights`, `account-security-2` | `packages/data/src/services/accountDeletionService.ts`, `packages/data/src/services/exportService.ts`, `packages/data/src/services/careGroupMemberService.ts`, `packages/data/src/errors/care-groups.ts`, `packages/data/src/db/schema/admin/adminAudit.ts`, `packages/api/src/app-shell/`, `packages/api/src/router.ts`, `apps/web/app/routes/app/settings/account/` | Follow-on of data-rights: ownership hand-over and account deletion (B-565, B-53's account half; the user answered a239: block a last owner until hand-over or group delete), export, staff tooling, legal text and change notice, inactive-group scrub, retention sweep, Google calendar removal on delete |
| `account-security-2` | done | `account-security` | `packages/data/src/models/careGroupMember/`, `packages/data/src/services/groupAdminService.ts`, `packages/data/src/services/joinRequestService.ts`, `packages/data/src/services/careGroupInviteService.ts`, `packages/data/src/services/inviteMaker.ts`, `packages/auth/src/limits.ts`, `packages/auth/src/emails.ts`, `packages/auth/src/auth.ts`, `packages/api/src/procedures.ts`, `packages/api/src/rateLimit.ts`, `packages/api/src/callLimits`, `docs/domain/api.md` | — |
| `tags-3` | done | `tags-2` | `apps/web/app/components/tags/`, `apps/web/app/components/todos/TodoRow.tsx`, `apps/web/app/routes/app/groups/planner/UpcomingList.tsx`, `apps/web/app/routes/app/groups/providers/ProviderListItem.tsx`, `apps/web/app/routes/app/groups/medications/MedicationListItem.tsx`, `apps/web/app/components/entry/EntryActions.tsx`, `apps/web/app/lib/care-groups/urls.ts`, `apps/web/app/routes/app/groups/settings/`, `apps/web/app/routes/app/settings/account/AvatarCard.tsx`, `apps/web/app/lib/tags/`, `apps/web/app/lib/search/search.sync.ts`, `apps/web/app/routes/app/groups/search/` | — |
| `symptom-catalog-2` | done | `tags-3` | `packages/data/src/db/schema/timeline/symptomType.ts`, `packages/data/src/models/symptomType/`, `packages/data/src/services/symptomTypeService.ts`, `packages/api/src/timeline/`, `powersync/sync-config.yaml`, `apps/web/app/lib/sync/schema.ts`, `apps/web/app/lib/timeline/symptomTypes.sync.ts`, `apps/web/app/lib/timeline/symptomCatalogPage.sync.ts`, `apps/web/app/components/quick-entry/`, `apps/web/app/routes/app/groups/timeline/`, `apps/web/app/routes/app/groups/settings/`, `apps/web/app/lib/care-groups/urls.ts` | — |
| `symptom-catalog-3` | done | `symptom-catalog-2` | `packages/data/src/db/schema/timeline/symptomCatalog.ts`, `packages/data/src/services/symptomTypeService.ts`, `packages/data/src/services/timelineEntryService.ts`, `packages/data/src/services/assistantActionService.ts`, `packages/api/src/timeline/`, `apps/web/app/lib/timeline/symptomTypes.sync.ts`, `apps/web/app/lib/timeline/timeline.sync.ts`, `apps/web/app/lib/assistant/quickEntry.sync.ts`, `apps/web/app/routes/app/groups/timeline/`, `apps/web/app/routes/app/groups/settings/symptoms/` | — |
| `push-notifications` | hold | `calendars-2` | `packages/notifications/`, `apps/web/app/lib/app-shell/serviceWorker`, `scripts/build/service-worker`, `apps/web/app/routes/app/groups/settings/calendar/`, `apps/web/app/lib/calendars/`, `apps/web/app/lib/auth/session`, `apps/web/app/lib/sync/client`, `apps/web/app/routes/marketing/privacy/`, `apps/web/app/routes/marketing/health-data-privacy/`, `packages/data/src/db/schema/auth/legalRules`, `packages/data/src/db/schema/calendars/`, `packages/data/src/db/schema/notifications/`, `packages/data/src/services/calendar`, `packages/api/src/calendars/`, `packages/auth/src/authUser`, `ops/runbook.md` | to write (B-377): push notifications for event reminders; cut from calendars-2 to keep it small. Its planner asks about a web-push dependency and the push vendors. Builds on calendars-2 slice 3 (the outbox expiry) |
| `code-health` | done | `check-speed`, `orchestration-2` | `packages/data/src/db/schema/`, `packages/data/src/domain/`, `packages/data/src/services/`, `packages/data/src/db/`, `packages/data/package.json`, `package.json`, `apps/web/package.json`, `packages/*/package.json`, `pnpm-lock.yaml`, `apps/web/app/lib/profiles/`, `apps/web/app/routes/app/groups/settings/calendar/`, `scripts/project/check-areas.d/`, `scripts/build/` (slice 6`, `later: import lines across apps/web/app and packages/api)` | [PRD](code-health-prd.md), [plan](code-health-plan.md) (B-361, B-365, B-366, B-367): 6 slices, waves (1, 2, 3, 5) → 4 → 6: exact pins and a test refusing ranges, unused exports removed, the backlog lock held once and a knobs page, tests on pr/ready/review/land, pure logic moved to @caretook/data/domain, then every importer switched (slice 6, alone, after simple-mode lands; it touches import lines across apps/web/app and packages/api). No behaviour change, no migration. Follow-ons: code-health-2, code-health-3 |
| `code-health-2` | done | `code-health`, `simple-mode`, `sync-safety` | `packages/data/src/models/`, `packages/data/src/services/upserted.ts`, `packages/data/src/services/providerService.ts`, `packages/data/src/services/recipientAllergyService.ts`, `packages/data/src/services/recipientConditionService.ts`, `packages/data/src/services/carePeriodService.ts`, `packages/data/src/services/medicationService.ts`, `packages/data/src/services/medicationPassService.ts`, `packages/data/src/services/appointmentSeriesService.ts`, `packages/data/src/services/serviceLayout.test.ts` | plans/code-health-2-prd.md (B-362: soft-delete model factory, create-if-absent upsert); B-363 moved to code-health-4, the device half to code-health-3 (B-1055) |
| `code-health-3` | done | `code-health-2`, `data-rights` | `packages/data/src/models/base/`, `packages/data/test/statements.ts`, `packages/api/src/sync.ts`, `packages/api/src/syncStatements`, `apps/web/app/libLayout.test.ts`, `apps/web/app/lib/sync/schema.ts`, `apps/web/app/lib/care-periods/`, `apps/web/app/routes/app/groups/period/`, `apps/web/app/lib/core/api.ts`, `apps/web/app/lib/core/refusals`, `apps/web/app/lib/timeline/timeline.sync.ts`, `apps/web/app/lib/providers/providers.sync.ts`, `packages/data/src/services/invalid.ts`, `packages/data/src/services/serviceLayout.test.ts`, `packages/data/src/services/carePeriodService.ts`, `packages/data/src/services/providerService.ts`, `scripts/build/planRefs` | **On hold 2026-11-21: planning was burning too much Fable usage (nothing wrong with the topic; B-477).** to write (B-364, B-368, B-369), cut from code-health by its planner, 2026-11-21: device row types derived from the device schema and the layout guard refusing SQL outside *.sync.ts (17 files today), the list count only on request and the sync PATCH's round trips (that slice after sync-safety-2), plan-pointing comments (a count that may only fall, then a sweep) |
| `code-health-6` | done | `code-health-3` | `apps/web/app/libLayout.test.ts`, `apps/web/app/lib/live-notes/notes.sync.ts`, `apps/web/app/lib/tags/tags.sync.ts`, `apps/web/app/routes/app/groups/provider/loadProvider.ts`, `apps/web/app/components/todos/useLinkSearch.ts`, `apps/web/app/routes/app/groups/search/loadSearch.ts`, `apps/web/app/routes/app/groups/search/useEasyOpened.ts`, `apps/web/app/routes/app/groups/search/useSearchPage.ts`, `apps/web/app/lib/search/searchPage.sync.ts`, `apps/web/app/routes/app/groups/planner/`, `apps/web/app/lib/appointments/upcomingQueries.sync`, `apps/web/app/routes/app/groups/entry/loadEntry.ts`, `apps/web/app/routes/app/groups/entry/EntryCancelledBanner.tsx`, `apps/web/app/routes/app/groups/entry/EntryWithRow.tsx`, `apps/web/app/routes/app/groups/entry/useLiveEntry.ts`, `apps/web/app/lib/timeline/entryPage.sync.ts`, `apps/web/app/routes/app/groups/timeline/daySummary`, `apps/web/app/routes/app/groups/timeline/easy`, `apps/web/app/routes/app/groups/timeline/useTimelineData.ts`, `apps/web/app/routes/app/groups/timeline/timelineRows.ts`, `apps/web/app/routes/app/groups/timeline/removeLast.ts`, `apps/web/app/routes/app/groups/timeline/useEasyTiles.ts`, `apps/web/app/routes/app/groups/timeline/RemoveLastEntry.tsx`, `apps/web/app/routes/app/groups/timeline/edit/route.tsx`, `apps/web/app/lib/timeline/daySummary.sync.ts`, `apps/web/app/lib/timeline/easyEntries.sync.ts`, `apps/web/app/lib/timeline/timelineDays.ts`, `apps/web/app/lib/timeline/timeline.sync.ts`, `apps/web/app/routes/app/groups/todo/loadTodo.ts`, `apps/web/app/routes/app/groups/todos/new/route.tsx`, `apps/web/app/lib/todos/todos.sync.ts` | — |
| `code-health-7` | hold | `code-health-3`, `contract-migrations`, `code-health-6` | `apps/web/app/lib/core/refusals.test.ts`, `apps/web/app/lib/appointments/appointments.sync.ts`, `apps/web/app/lib/appointments/series.sync.ts`, `apps/web/app/lib/care-periods/carePeriods.sync.ts`, `apps/web/app/lib/assistant/quickEntry.sync.ts`, `apps/web/app/lib/profiles/conditions.sync.ts`, `apps/web/app/lib/todos/entryTodos.sync.ts`, `apps/web/app/lib/tags/tags.sync.ts`, `apps/web/app/lib/todos/todos.sync.ts`, `packages/data/src/services/upserted.ts`, `packages/data/src/services/upserted.int.test.ts`, `packages/data/src/services/todoService.ts`, `packages/data/src/services/serviceLayout.test.ts` | — |
| `code-health-8` | done | `code-health-3` | `scripts/build/planRefs.test.mjs` | — |
| `code-health-12` | — | `code-health-8` | — | packages/ half of the plan-reference comment sweep (B-1090) |
| `code-health-4` | done | `simple-mode` | `packages/data/src/constants/roles.ts`, `packages/data/src/constants/roleCopies.test.ts`, `packages/data/src/domain/todos/todoRules.ts`, `packages/data/scripts/googleSmoke.ts`, `packages/notifications/src/templates/groupInvite.tsx`, `packages/notifications/src/templates/joinRequests.tsx`, `packages/notifications/src/templates/staffGroupChange.tsx`, `apps/web/app/lib/app-shell/groupSetup.ts`, `apps/web/app/routes/app/groups/layout/setupRedirect.ts`, `apps/web/app/routes/app/groups/settings/assistants/assistants.ts`, `apps/web/app/routes/app/groups/settings/groupSettings.ts`, `apps/web/app/routes/app/groups/settings/members/invites.ts`, `apps/web/app/routes/app/groups/timeline/InviteSomeoneCard.tsx`, `apps/web/app/routes/admin/group/`, `apps/web/app/routes/connectors/connect/ConnectConsent.tsx`, `scripts/eslint/`, `eslint.config.js` | to write (B-363), cut from code-health-2 by its planner, 2026-11-28; the planner's findings are in plans/code-health-2-prd.md Notes. The call-site sweep touches data-rights' and account-security-2's hot files: that part waits for both. |
| `code-health-5` | done | `code-health-4`, `data-rights`, `account-security-2` | `packages/data/src/services/careGroupMemberService.ts`, `packages/data/src/services/careGroupInviteService.ts`, `packages/data/src/services/careGroupService.ts`, `packages/data/src/services/groupAdminService.ts`, `packages/data/src/services/assistantRequestService.ts`, `packages/data/src/services/calendarSettingService.ts`, `packages/api/src/connectors/connect.ts`, `packages/api/src/connectors/tools/groupOverview.ts`, `packages/api/src/connectors/mcp.int.test.ts`, `apps/web/app/routes/app/groups/settings/details/route.tsx`, `apps/web/app/routes/app/groups/profile/profileWorld.tsx`, `scripts/eslint/role-guard.mjs`, `scripts/eslint/rules.test.mjs` | The services' and API's role-name sweep (B-1060), cut from code-health-4 |
| `contract-migrations` | done | `data-rights` | `packages/data/src/db/migrations/`, `packages/data/src/services/todoService.ts`, `packages/data/src/services/entryTodoService.ts`, `packages/data/src/services/timelineEntryService.ts`, `packages/data/src/services/appointmentSeriesService.ts`, `packages/data/src/db/schema/appointments/appointmentSeries.ts`, `packages/data/src/db/schema/care-groups/`, `packages/data/src/permissions/care-groups.ts`, `packages/data/src/db/roles/rolesSql.ts`, `packages/api/src/syncRegistry.ts`, `powersync/sync-config.yaml` | **On hold 2026-11-21: planning was burning too much Fable usage (nothing wrong with the topic; B-477).** Contract steps tracked from fixes-nit (B-379): B-455, B-456, B-457. Migrations: run alone in its wave. To write. |
| `contract-migrations-2` | hold (2026-11-28: starts only once contract-migrations is on origin/staging (a column drop waits a deploy)) | `contract-migrations`, `code-health-4` | — | — |
| `contract-migrations-3` | hold (2026-11-28: starts only once contract-migrations-2 is on origin/staging) | `contract-migrations-2` | — | — |
| `marketing-2` | done | — | `apps/web/app/routes/marketing/`, `apps/web/public/og-default.png` | Light copy wave before sharing the link (B-417) |
| `planner-3` | done | `simple-mode` | `packages/data/src/db/schema/todos/`, `packages/data/src/db/schema/assistant/`, `packages/data/src/permissions/todos.ts`, `packages/data/src/services/entryTodoService.ts`, `packages/data/src/services/todoService.ts`, `packages/api/src/syncRegistry.ts`, `packages/api/src/connectors/tools/listTodos.ts`, `powersync/sync-config.yaml`, `apps/web/app/lib/sync/schema.ts`, `apps/web/app/lib/todos/`, `apps/web/app/lib/timeline/timeline.sync.ts`, `apps/web/app/lib/appointments/`, `apps/web/app/lib/assistant/quickEntry.sync.ts`, `apps/web/app/components/todos/`, `apps/web/app/components/quick-entry/`, `apps/web/app/routes/app/groups/entry/`, `apps/web/app/routes/app/groups/todo/`, `apps/web/app/routes/app/groups/todos/`, `apps/web/app/routes/app/groups/timeline/TimelineEntryRow.tsx`, `scripts/browser-checks/sync-matrix.mjs` | Replanned 2026-11-23: entries and todos many to many (B-245) and quick entry repeats (B-254). |
| `inbox-agent` | done | `orchestration-3` | `scripts/backlog/`, `scripts/loops/lib.sh`, `scripts/loops/prd.sh`, `scripts/loops/prompt.sh`, `scripts/loops/tidy`, `scripts/loops/queue`, `scripts/loops/session.sh`, `scripts/loops/sessions.mjs`, `scripts/loops/rotate`, `scripts/loops/bye`, `scripts/loops/dispatch`, `scripts/loops/session`, `scripts/loops/keep-alive`, `scripts/loops/open-session` | Replanned 2026-11-23 (16d3b807): inbox agent on fast Opus, origin/dev writes, duplicate checks, auto archive, always-on session, bye for every role (B-425, B-435, B-474, B-515, B-551). Next up (B-406) dropped; priority stays with the backlog session. |
| `test-gates` | done | — | `.github/workflows/`, `.github/actions/`, `scripts/ci/`, `scripts/deploy/workflows`, `vitest.config.ts`, `scripts/loops/land`, `scripts/loops/check-plan`, `scripts/loops/lib.sh`, `scripts/loops/dispatch`, `scripts/loops/prd.sh`, `scripts/loops/status-extra`, `scripts/backlog/registry` | CI test tiers 0-2, dev red, quarantine, rapid gate, modes (plans/test-gates-prd.md) |
| `agent-autonomy` | done | `test-gates` | `scripts/loops/land`, `scripts/loops/lib.sh`, `scripts/loops/check-`, `scripts/loops/prompt.sh`, `scripts/loops/prd.sh` | [PRD](agent-autonomy-prd.md), [plan](agent-autonomy-plan.md) (B-503 to B-506, B-516 to B-518): 10 slices, waves (1, 2) → 3 → (4, 5) → 6 → 7 → (8, 9, 10): questions that take their recommendation after 30 minutes (planners' too), a notice board, a machine claim for a landing's full check, the flake rule, flakes filed by the check, a Checked: trailer and a full pass that carries over a dev sync, landing on an unsynced tip, landing notices and the hold. Tooling only. Follow-on: agent-autonomy-2. While test-health runs (its word, 2026-11-22): land no change to what quick or full means (check-plan.mjs, lib.sh checked_ok) or what land accepts in the middle of a test-health landing, only between its waves; never touch scripts/eslint/ or eslint.config.js. |
| `agent-autonomy-2` | done | — | `scripts/loops/session`, `scripts/loops/context`, `scripts/loops/prompt.sh`, `scripts/loops/rotate`, `scripts/loops/open-session`, `scripts/loops/recover`, `scripts/loops/tidy`, `scripts/loops/end-session`, `scripts/loops/request` | [PRD](agent-autonomy-2-prd.md), [plan](agent-autonomy-2-plan.md) (B-507, B-508, B-509): 2 slices in 2 waves: a context hook that tells a session past 160k to rotate, sizes in status, the dispatcher's follow-up. Cut from agent-autonomy by its planner. Tooling only |
| `test-gates-2` | done | `test-gates` | `.github/workflows/ci.yml`, `.github/actions/`, `scripts/ci/`, `scripts/deploy/workflows`, `scripts/loops/browser.sh`, `scripts/loops/serve.sh`, `scripts/loops/check-plan`, `scripts/loops/check-areas.d/`, `scripts/loops/prd.sh`, `vitest.config.ts`, `ops/runbook.md` | CI tiers 3-4: staging candidate, CI browser suites, staging to main gate, required checks (plans/test-gates-prd.md) |
| `test-health-2` | done | `test-gates`, `test-gates-2`, `sync-safety` | `apps/web/app/lib/sync/uploader`, `apps/web/test/fixtures.ts`, `apps/web/test/database.ts`, `apps/web/app/lib/sync/index.ts`, `scripts/browser-checks/roundtrip.spec.mjs`, `scripts/browser-checks/sync-matrix.mjs`, `scripts/loops/sync-matrix.test.mjs`, `packages/api/src/router.int.test.ts`, `vitest.config.ts` | Test coverage follow-ups: device-to-server round trip per table, a second time zone, role gaps, an uploadData error test (B-371, B-372, B-373, B-374) |
| `worker-watch` | done | `test-gates`, `agent-autonomy-2`, `agent-autonomy-3` | `scripts/loops/prompt.sh`, `scripts/loops/prd.sh`, `scripts/loops/check-times`, `scripts/loops/check-run`, `scripts/loops/check-body`, `scripts/loops/land.sh`, `scripts/loops/review.sh`, `scripts/loops/browser.sh`, `scripts/loops/new.sh`, `scripts/loops/rm.sh`, `scripts/loops/status-extra`, `scripts/loops/dispatch`, `scripts/loops/context`, `scripts/loops/skeptic`, `scripts/loops/ask` | To write. Run metrics in one summary, then stuck workers handled against usual times (B-434, B-408). Cut from orchestration-3 |
| `agent-autonomy-3` | done | `agent-autonomy`, `agent-autonomy-2` | `scripts/loops/ask`, `scripts/loops/skeptic`, `scripts/loops/prompt.sh`, `scripts/loops/land`, `scripts/loops/prd.sh`, `scripts/loops/dispatch`, `scripts/loops/open-session`, `scripts/backlog/registry` | To write. A Fable skeptic before every ask, before risky landings (a forced landing, a flaky pass, a declined Codex finding), and as the final check on Opus planners, with a registry flag that keeps a design topic's planner on Fable (B-511, B-512, B-513). Filed into agent-autonomy after its plan landed; builds on its defaulting asks and flake rule |
| `self-recovery` | done | `test-gates`, `agent-autonomy`, `agent-autonomy-2` | `scripts/loops/recover`, `scripts/loops/land.sh`, `scripts/loops/lib.sh`, `scripts/loops/session`, `scripts/loops/open-session`, `scripts/loops/dispatch`, `scripts/loops/prd.sh`, `scripts/loops/inventory`, `scripts/loops/down.sh`, `scripts/loops/new.sh`, `scripts/loops/status-extra`, `scripts/loops/prompt.sh` | To write. launchd recovery, draining before a usage limit, step-in-progress markers, cost records, records for every session kind, headless sessions (B-407, B-433, B-437, B-438). Cut from orchestration-3; its planner cuts headless out if over six slices |
| `ui-kit-3` | done | `ui-kit-2` | `apps/web/app/app.css`, `apps/web/app/components/ui/`, `apps/web/app/routes/dev/ui/`, `apps/web/app/lib/timeline/entryDisplay.ts`, `apps/web/app/components/entry/KindIcon.tsx`, `apps/web/app/components/quick-entry/QuickEntryCard.tsx`, `apps/web/app/lib/app-shell/` | **On hold 2026-11-21: planning was burning too much Fable usage (nothing wrong with the topic; B-477).** to write (B-398, B-269, B-448 and overlay motion): every remaining area swept onto the kit, one area per slice; then the lint guard. Cut from ui-kit-2 to keep it at six slices; starts after ui-kit-2 so the sweeps copy its final Button, header and motion contracts; before test-health waves 5 to 7; never beside i18n. Hot files when planned: most route and component folders, one area per slice |
| `ui-kit-4` | done | `ui-kit-3` | `eslint.config.js`, `scripts/eslint/`, `apps/web/app/routes/app/groups/medication/`, `apps/web/app/routes/app/groups/medications/`, `apps/web/app/routes/app/groups/provider/`, `apps/web/app/routes/app/groups/providers/`, `apps/web/app/routes/app/groups/profile/`, `apps/web/app/routes/app/groups/period/`, `apps/web/app/routes/app/groups/periods/`, `apps/web/app/routes/app/groups/planner/`, `apps/web/app/routes/app/groups/todo/`, `apps/web/app/routes/app/groups/todos/`, `apps/web/app/routes/app/groups/search/`, `apps/web/app/components/medications/`, `apps/web/app/components/schedule/`, `apps/web/app/components/providers/`, `apps/web/app/components/contact/`, `apps/web/app/components/todos/`, `apps/web/app/components/visitPrep/`, `apps/web/app/components/repeat/` | — |
| `ui-kit-5` | done | `ui-kit-4`, `quick-entry-2` | `scripts/eslint/`, `apps/web/app/components/ui/Menu.tsx`, `apps/web/app/components/ui/FilterMenu.tsx`, `apps/web/app/components/ui/overlayMotion.browser.test.tsx`, `apps/web/app/routes/dev/ui/sections/MenuSection.tsx`, `apps/web/app/routes/dev/mail/`, `apps/web/app/routes/app/groups/timeline/`, `apps/web/app/routes/app/groups/entry/`, `apps/web/app/routes/app/groups/new/`, `apps/web/app/components/entry/`, `apps/web/app/components/notes/`, `apps/web/app/components/quick-entry/`, `apps/web/app/components/connectors/`, `apps/web/app/routes/admin/`, `apps/web/app/routes/account/`, `apps/web/app/routes/connectors/`, `apps/web/app/routes/marketing/`, `apps/web/app/routes/app/layout/`, `apps/web/app/routes/app/home/` | — |
| `quick-entry-2` | done | — | `packages/data/src/db/schema/assistant/quickEntry`, `apps/web/app/components/quick-entry/`, `apps/web/app/routes/app/groups/timeline/timelineQuickEntry` | to write (B-300 to B-303), from the 2026-11-21 code review: negated doses, typed counts, wrong times, the stuck card · Depends on: `planner-2` in `dev` (it edits quick entry's future note; last item B-248) · Hot files: `db/schema/assistant/quickEntry.ts`, `quickEntryTime.ts`, `components/quick-entry/` |
| `dose-accuracy` | done | — | `packages/data/src/db/schema/medications/dueDoses.ts`, `packages/data/src/db/schema/medications/duePasses.ts`, `apps/web/app/lib/medications/medications.sync.ts`, `apps/web/app/lib/medications/dueDoses.sync.ts`, `apps/web/app/lib/appointments/visitPrep`, `packages/data/src/services/timelineEntryService.ts`, `packages/data/src/services/assistantActionService.ts`, `packages/api/src/connectors/tools/todaysDoses.ts` | to write (B-297 to B-299), from the 2026-11-21 code review: a dose answers only its own day's slot, deterministic dose ids, visit prep's missed doses per schedule epoch · Hot files: `db/schema/medications/dueDoses.ts`, `medications.sync.ts` (`logDoses`), `visitPrep.ts` |
| `symptom-catalog` | done | `quick-entry-2`, `dose-accuracy` | `packages/data/src/db/schema/timeline/`, `packages/data/src/services/timelineEntryService.ts`, `packages/api/src/syncRegistry.ts`, `powersync/sync-config.yaml`, `apps/web/app/lib/sync/schema.ts`, `apps/web/app/lib/timeline/timelineFilters.ts`, `apps/web/app/lib/timeline/timeline.sync.ts`, `apps/web/app/routes/app/groups/timeline/SymptomFields.tsx`, `apps/web/app/routes/app/groups/timeline/FeelingFields.tsx`, `apps/web/app/routes/app/groups/timeline/FilterSheet.tsx`, `apps/web/app/routes/app/groups/timeline/TimelineFilters.tsx`, `apps/web/app/routes/app/groups/timeline/daySummary`, `apps/web/app/lib/appointments/visitPrep`, `apps/web/app/lib/assistant/quickEntryPredictions`, `apps/web/app/components/quick-entry/` | to write (B-549): symptoms as a catalog type with a default set, quick add with a similar-name check, a multi-symptom filter; adds a migration |
| `onboarding` | done | — | `apps/web/app/routes/account/join/`, `apps/web/app/routes/account/invite/`, `packages/auth/src/tickets.ts`, `packages/api/src/care-groups/`, `packages/data/src/services/careGroupInviteService.ts`, `apps/web/app/routes/app/groups/timeline/`, `apps/web/app/root.tsx`, `apps/web/public/site.webmanifest`, `apps/web/app/routes/marketing/layout/`, `packages/data/src/db/schema/app-shell/userPreferences.ts`, `apps/web/app/lib/app-shell/me.ts`, `scripts/browser-checks/invites.spec.mjs` | to write (B-31): guided onboarding for new users, the real requirement; a demo group is one idea to refine; may point at the connect guide · Depends on: invites (done) · Hot files: seeds, careGroupService, /app home |
| `assistant-access` | done | — | `packages/data/src/db/schema/care-groups/careGroup.ts`, `packages/data/src/db/schema/connectors/connectorRules`, `packages/data/src/services/connectorGrantService.ts`, `packages/data/src/services/careGroupService.ts`, `packages/api/src/care-groups/careGroup.ts`, `packages/api/src/connectors/protocol.ts`, `packages/api/src/connectors/connect.ts`, `packages/api/src/connectors/connector.ts`, `packages/api/src/connectors/tools/groupOverview.ts`, `powersync/sync-config.yaml`, `apps/web/app/lib/sync/schema.ts`, `apps/web/app/lib/care-groups/assistantsSwitch.sync.ts`, `apps/web/app/routes/app/groups/settings/assistants/`, `apps/web/app/routes/connectors/connect/`, `apps/web/app/routes/app/settings/devices/ConnectedAssistants.tsx` | Owner chooses read/write or read only for a group's assistants (B-558) |
| `sync-safety` | done | — | `packages/api/src/sync`, `apps/web/app/lib/sync/`, `apps/web/app/lib/auth/session`, `apps/web/app/routes/sign-out.tsx`, `apps/web/app/routes/app/layout/SyncIndicator.tsx`, `apps/web/app/routes/app/layout/UserMenu.tsx`, `packages/data/src/services/`, `apps/web/app/lib/medications/medications.sync.ts`, `apps/web/app/lib/providers/providers.sync.ts`, `scripts/browser-checks/roundtrip.spec.mjs`, `scripts/browser-checks/signout-wipe.spec.mjs`, `scripts/browser-checks/session-end.spec.mjs` | to write (B-285 to B-296, B-382 to B-384, B-387: repeating-todo upload bugs Codex found, moved from `planner-2`), from the 2026-11-21 code review (findings not re-verified): refused sync changes shown to the user, an upload queue that can't wedge, offline edits that don't revert a co-member's change, replayed PUTs, global client-chosen ids, the sign-out wipe and unsent writes, then the column-agreement test and one generic upload handler · Depends on: (none); `test-health` shares the upload tests (B-371, B-374) · Hot files: `packages/api/src/sync.ts`, `lib/sync/client.ts`, `SyncIndicator`, `session.ts`, `sign-out.tsx`, `medications.sync.ts`, `providers.sync.ts`, the services' `upsert`s |
| `demo-site` | hold | — | — | Shared demo site with generic logins and nightly reset; separate environment |
| `calendars-2` | done | — | `packages/data/src/google/`, `packages/data/src/services/calendar`, `packages/data/src/db/schema/calendars/`, `packages/data/src/db/schema/notifications/`, `packages/data/src/db/schema/appointments/repeatRule`, `packages/data/src/db/schema/appointments/seriesVisits`, `packages/notifications/`, `apps/web/app/lib/appointments/repeatChoice`, `apps/web/app/lib/calendars/`, `apps/web/app/components/repeat/`, `apps/web/app/routes/app/groups/settings/calendar/` | [PRD](calendars-2-prd.md), [plan](calendars-2-plan.md) (B-304 to B-309): 7 slices, waves (1, 3, 5, 6) → (2, 4) → 7: Google deletes leave started items and todos alone; Google sync looks a year ahead with a daily catch-up; reminders expire at the event's start; deleted providers leave pushes; a stale consent goes generic and asks again; times name their zone; monthly on the last day. Two additive migrations (waves 1 and 3), no deps, no stack. Push notifications (B-377) are calendars-3 |
| `orchestration` | done | — | — | [PRD](orchestration-prd.md), [plan](orchestration-plan.md): **done** (`94e6b80`) |
| `live-notes-ux` | done | — | — | [PRD](live-notes-ux-prd.md), [plan](live-notes-ux-plan.md): **done** |
| `quick-fixes` | done | — | — | [plan](quick-fixes-plan.md) (no PRD: one slice per fix): slices 1–46 in `dev` (44–46: B-135, B-134, B-157 in `2d57e70`); wave 13 (slices 47–51: B-184 to B-190) in `dev` (`bf0891df`); wave 14 (slices 52–57: B-192, B-198, B-201, B-191, B-174, B-175) in `dev`; wave 15 (B-180, B-182, B-225, B-211) in `dev` (`2152bbed`; B-207 landed as hotfix `fc373a34`); wave 16 (B-228, B-230, B-232 to B-235, B-237, B-238) in `dev` (`5a47c18f`, PR #20); the next wave is **running**; new fixes append as the next slice · Hot files: varies by slice; none now |
| `app-shell` | done | — | — | [PRD](app-shell-prd.md), [plan](app-shell-plan.md): **done** |
| `timeline-polish` | done | — | — | [PRD](timeline-polish-prd.md), [plan](timeline-polish-plan.md): **done** |
| `search` | done | — | — | [PRD](search-prd.md), [plan](search-plan.md): **done** (`a5f3d4d`) |
| `providers` | done | — | — | [PRD](providers-prd.md), [plan](providers-plan.md): **done** (`7c075d1`) |
| `medications` | done | — | — | [PRD](medications-prd.md), [plan](medications-plan.md): **done** (`8ff8354`) |
| `medications-2` | done | — | — | [PRD](medications-2-prd.md), [plan](medications-2-plan.md): **done** (`a6738b4`) |
| `assistant` | done | — | — | [PRD](assistant-prd.md), [plan](assistant-plan.md): **done** (`7f3ec10`) |
| `connectors` | done | — | — | [PRD](connectors-prd.md), [plan](connectors-plan.md): **done** (`a08af6bd`) |
| `providers-2` | done | — | — | [PRD](providers-2-prd.md), [plan](providers-2-plan.md): **done** (`df4d0c05`) |
| `appointments-2` | done | — | — | [PRD](appointments-2-prd.md), [plan](appointments-2-plan.md): **done** (`f49aa958`) |
| `connectors-2` | done | — | — | [PRD](connectors-2-prd.md), [plan](connectors-2-plan.md): **done** (`017a9b29`) |
| `medications-3` | done | — | — | [PRD](medications-3-prd.md), [plan](medications-3-plan.md): **done** (`82221a92`) |
| `list-filters` | done | — | — | [PRD](list-filters-prd.md), [plan](list-filters-plan.md): **done** (`9d6a7439`, PRs #18 and #21); the Planner part (B-284) moved to `planner-2` |
| `medications-tabs` | done | — | — | [PRD](medications-tabs-prd.md), [plan](medications-tabs-plan.md): **done** (`07a6b59a`, PR #14) |
| `conditions` | done | — | — | [PRD](conditions-prd.md), [plan](conditions-plan.md): **done** (`a95acb73`) |
| `github-review` | done | — | — | [PRD](github-review-prd.md), [plan](github-review-plan.md): **done** (`63e225fb`, PR #12); follow-ups B-239 to B-242, B-244 |
| `routing` | done | — | — | [PRD](routing-prd.md), [plan](routing-plan.md): **done** (`ff25ef2`) |
| `components` | done | — | — | [PRD](components-prd.md), [plan](components-plan.md): **done** (`ca39416`) |
| `invites` | done | — | — | [PRD](invites-prd.md), [plan](invites-plan.md): **done** (`e6286f4`) |
| `profiles` | done | — | — | [PRD](profiles-prd.md), [plan](profiles-plan.md): **done** (`88890df`) |
| `appointments` | done | — | — | [PRD](appointments-prd.md), [plan](appointments-plan.md): **done** |
| `care-periods` | done | — | — | [PRD](care-periods-prd.md), [plan](care-periods-plan.md): **done** (`f6c4e92`) |
| `tasks` | done | — | — | [PRD](tasks-prd.md), [plan](tasks-plan.md): **done** (`1ee7864`) |
| `admin` | done | — | — | [PRD](admin-prd.md), [plan](admin-plan.md): **done** |
| `check-migration` | done | — | — | [PRD](check-migration-prd.md), [plan](check-migration-plan.md): **done** (`c7fd1390`) |
| `loop-recovery` | done | — | — | [PRD](loop-recovery-prd.md), [plan](loop-recovery-plan.md): **done** |
| `app-speed` | done | — | — | [PRD](app-speed-prd.md), [plan](app-speed-plan.md): **folded into `timeline-ux`** (its PRD is the speed half's input) |
| `agent-tooling` | done | — | — | [PRD](agent-tooling-prd.md), [plan](agent-tooling-plan.md): **done**, all 6 slices in `dev` (`5d5e1d7`): batched backlog commits, `pnpm log`, the doc budget guard, the core + `docs/agents/` split, the six area docs trimmed |
| `code-layout` | done | — | — | [PRD](code-layout-prd.md), [plan](code-layout-plan.md): **done** (`18e9cf8`) |
| `timeline-ux` | done | — | — | [PRD](timeline-ux-prd.md) (speed half: [app-speed PRD](app-speed-prd.md)), [plan](timeline-ux-plan.md): 10 slices, waves (1, 2, 3) → (4, 5, 6) → (7, 8, 9) → 10: navigation that doesn't wait, tiles that remember (dimmed until fresh), the bundle budget, prefetched tabs, one Today card with status hues, the day header with its summary and rows with the author under the menu and no period places, the service worker, simple mode's order and type scale, quick entry's rotating placeholder, open-after-save and lean recent lines, cheaper `/rpc` auth (B-136–B-140, B-144, B-155, B-156, B-162–B-171). **Done 2026-11-20**: all 10 slices in `dev` (8b3179ab); follow-ups B-174, B-175, B-178, B-179 · Depends on: wave 1: none; wave 2 on: `code-layout` slice 5 in `dev` (`appUrls`), or coordinate with it · Hot files: `lib/auth/session.ts`, `lib/auth/sessionRules.ts`, `lib/app-shell/me.ts`, `lib/sync/` (the remembering hook), `recentLines` (at code-layout's paths), `SectionNav`, the `/app` layout (update notice), the timeline route, its strips (replaced by `TodayCard`), `DayHeader`, `DaySummaryLine`, the row components, `PeriodMarkerItem`, `SimpleTimeline`, quick entry, `packages/auth`, `packages/api/src/procedures.ts`, `routes/rpc.ts`, `scripts/loops/prd.sh`, `scripts/loops/check-areas.d/`, new `scripts/build/` |
| `timeline-ux-2` | done | — | — | [PRD](timeline-ux-2-prd.md), [plan](timeline-ux-2-plan.md): **done** (`f1fc883e`) |
| `quick-entry` | done | — | — | [PRD](quick-entry-prd.md), [plan](quick-entry-plan.md): **done** (`c2ec7447`, PR #15) |
| `planner-2` | done | — | — | [PRD](planner-2-prd.md), [plan](planner-2-plan.md): **done** (`8069cf94`, `5a5c2fd6`); follow-ups B-382 to B-387, B-393 |
| `tasks-2` | done | — | — | [PRD](tasks-2-prd.md), [plan](tasks-2-plan.md): **done** (`2db975a7`) |
| `assistant-2` | done | — | `apps/web/app/lib/assistant/`, `packages/api/` | dropped 2026-11-21 (B-376 assistant chat with voice): not for launch; the user may resurface it |
| `ui-kit` | done | — | `apps/web/app/components/ui/`, `apps/web/app/app.css`, `apps/web/app/components/settings/`, `apps/web/app/routes/sign-in.tsx`, `apps/web/app/routes/app/layout/SectionNav.tsx` | [PRD](ui-kit-prd.md), [plan](ui-kit-plan.md) (B-257 to B-267, B-270, B-396, B-397, B-399): 7 slices, waves 1 → (2, 3, 4) → (5, 6) → 7: a dev gallery at `/dev/ui`, Button and the form footer; the pill tab bar (medications, Planner, sign-in) and the phone's floating, icon-only bottom bar; messages, empty and loading states and Badge; text tokens, the page container and one heading scale; Card, lists, check and toggle fields; the detail header and full-width section bands on the medication, provider, care period and to-do pages, then the profile. Each primitive is adopted in settings, sign-in or the detail pages; the rest of the app is `ui-kit-2`. No migration, no deps; stackless but for slice 2 (two browser checks). **Ready to start** · Depends on: (none): `list-filters` and `planner-2` are in `dev`; never beside `i18n`; `quick-fixes` between waves · Hot files: `components/ui/` (its `index.ts`, `styles.ts`, `plain/`, `TabNav`, `PageHeader`, `Field`), `app.css`, `components/settings/`, the settings route folders, `routes/sign-in.tsx` and the account card, the dev routes part, the outer `main` and `h1` of `/app` pages outside the timeline and entry folders, the five detail-page folders, `LinkedTodos`, `AllergiesRegion`; `routes/app/layout/SectionNav.tsx` and the bar's locator in `app-shell.spec.mjs` (`test-health` slice 12 rewrites that spec) and `roundtrip.spec.mjs` |
| `ui-kit-2` | done | `ui-kit` | `apps/web/app/components/ui/`, `apps/web/app/app.css`, `apps/web/app/root.tsx`, `apps/web/app/assets/fonts/`, `apps/web/app/routes/dev/ui/`, `scripts/build/manifest`, `scripts/build/service-worker`, `apps/web/app/routes/app/groups/medications/route.tsx`, `apps/web/app/routes/app/groups/medications/routes.ts`, `apps/web/app/routes/app/groups/medications/passes/`, `apps/web/app/lib/medications/urls.ts`, `apps/web/app/lib/medications/medicationSheets`, `apps/web/app/routes/app/groups/providers/route.tsx`, `apps/web/app/routes/app/groups/planner/PlannerHeader.tsx`, `apps/web/app/routes/app/groups/periods/route.tsx`, `apps/web/app/components/entry/SeriesScopeDialog.tsx`, `apps/web/app/routes/app/groups/todo/RepeatDeleteDialog.tsx`, `apps/web/app/routes/app/groups/timeline/DaySummaryLine.tsx`, `apps/web/app/routes/app/groups/timeline/TimelineFilters.tsx`, `apps/web/app/routes/app/groups/timeline/TodayCard.tsx` | [PRD](ui-kit-2-prd.md), [plan](ui-kit-2-plan.md) (B-423, B-420, B-419, B-424, B-415, B-414, B-268): 6 slices, waves (1, 4, 6) → (2, 5) → 3: one Button with tones, sizes and shapes; a + add button at the top right of every main page header (Providers with an icon-only Import, the Planner, Care periods); Medications with Passes as a third tab and an add menu; the Atkinson Hyperlegible Next typeface, self-hosted; quiet motion for buttons, rows, chevrons and expanding regions; a kit ChoiceDialog for the two three-way questions. No migration, no deps; slices 3, 4 and 6 have a stack. The sweeps, the guard and overlay motion are ui-kit-3 · Depends on: ui-kit in dev; never beside i18n |
| `orchestration-2` | done | `check-speed` | `scripts/loops/prompt.sh`, `scripts/loops/prd.sh`, `scripts/loops/queue.sh`, `scripts/loops/rm.sh`, `scripts/loops/open-session.`, `scripts/loops/session`, `scripts/backlog/` | [PRD](orchestration-2-prd.md), [plan](orchestration-2-plan.md) (B-389, B-390, B-391, B-395): 6 slices, waves (1, 2, 3) → 4 → 5 → 6: the PRD table as a registry (`pnpm backlog prd`, row order is the priority, states worked out), recorded sessions, an asks queue (`pnpm prd ask`, pushed to the phone by the asking session), drain-then-rotate after each landing (`pnpm prd rotate`), run-through prompts and status, then `quick-fixes` split into five standing topics (`fixes-ui`, `fixes-tooling`, `fixes-perf`, `fixes-bug`, `fixes-nit`, on hold until the user orders them). Tooling only. **Ready to start** once `check-speed` is in `dev` · Depends on: `check-speed` in `dev` (shared `prd.sh`, `prompt.sh`, `pnpm test:tooling`); before `test-health`, never beside it · Hot files: `scripts/loops/prompt.sh`, `prd.sh`, `queue.sh`, `rm.sh`, `open-session.*`, `scripts/backlog/`, this PRD table |
| `orchestration-3` | done | `orchestration-2` | `scripts/loops/prompt.sh`, `scripts/loops/prd.sh`, `scripts/loops/queue.sh`, `scripts/loops/recover.sh`, `scripts/loops/land.sh`, `scripts/loops/lease`, `scripts/loops/new.sh`, `scripts/loops/session`, `scripts/loops/open-session.`, `scripts/loops/inventory`, `scripts/loops/tidy`, `scripts/loops/dispatch`, `scripts/loops/check-run`, `scripts/backlog/backlog.mjs` | to write (B-392, B-404: one command to ship `dev` to staging through the Codex review): the dispatcher (`pnpm prd dispatch`: the pick, unattended planners, `queue` as "move to the front", recovery and status). What is settled and what is open: [orchestration-2 PRD](orchestration-2-prd.md), _Follow-on_ · Depends on: `orchestration-2` in `dev` (last item B-395) · Hot files: `scripts/loops/prompt.sh`, `prd.sh`, `queue.sh`, `recover.sh`, the registry |
| `check-speed` | done | — | `scripts/loops/`, `vitest.config.ts`, `package.json`, `packages/data/test/` | [PRD](check-speed-prd.md), [plan](check-speed-plan.md) (B-271, B-272, B-273, B-278): 4 slices, waves (1, 2) → (3, 4): every check through two check leases and into a check log (`pnpm prd check --times`), tooling tests in their own Vitest project, quick check at hand-off with the full check once per landing, integration tests on three workers with a database each. No load gate. Measured 2026-11-21: a full test run takes about 11 minutes and five PRDs made 39 of them · Hot files: `scripts/loops/` (`prd.sh` `check`, `prompt.sh`, `lease.sh`, `test-db.sh`, `rm.sh`), `vitest.config.ts`, `package.json`, `packages/data/test/`, `testDatabase.ts` |
| `test-health` | done | `check-speed`, `orchestration-2` | `vitest.config.ts`, `eslint.config.js`, `scripts/eslint/`, `apps/web/test/` | [PRD](test-health-prd.md), [plan](test-health-plan.md) (B-274 to B-277, B-279 to B-283): 15 slices in 7 waves (slices 1, 2, 6 and 7 moved to `check-speed`), landing wave by wave. Waves 1 to 4: browser-check bookkeeping, the component harness (clock, one timeout, `getByCss`, lint rules as warnings) and the unit, server and Playwright cuts. Then it pauses; waves 5 to 7 are the component cuts, the area-by-area harness migration and the rules becoming errors · Depends on: `check-speed` in `dev` before slice 11 (worker databases; last item B-278), and better before any of it (quick hand-off checks); otherwise (none) for waves 1 to 4; waves 5 to 7 (slices 14 to 19) after `list-filters`, `planner-2` and `ui-kit` (they edit the same screens' tests); `quick-fixes` between waves · Hot files: `vitest.config.ts`, `package.json`, `eslint.config.js`, `scripts/loops/` (`prd.sh`, `prompt.sh`, `lease.sh`, `checks`, `check-areas.mjs`, `check-areas.d/`, `test-db.sh`), `apps/web/test/` (`setup.ts`, `found.ts`), `packages/data/test/`, `scripts/browser-checks/` (the specs, `fixtures.mjs`), the frozen-list tests; from wave 5 the `*World.tsx` files and component tests in every area, one area per slice |
| `simple-mode` | done | — | `apps/web/app/lib/assistant/simpleMode`, `packages/data/src/constants/roles.ts`, `packages/data/src/permissions/`, `powersync/sync-config.yaml` | [PRD](simple-mode-prd.md), [plan](simple-mode-plan.md): 5 slices, waves 1 → 2 → 3 → (4, 5): the lock becomes two member roles, Easy helper (log-only, own entries, own todos) and Easy viewer; "simple" is renamed "easy" everywhere, database included; the role decides the view; the Planner, todo pages and search open for the easy roles (B-221, B-236); the Easy mode toggle moves from the View options menu into the full timeline's page header (slice 5, stackless, B-400). Migrations in slices 1, 2 and 3; sync config changes. **Ready to start** once its start condition holds · Depends on: `list-filters` (last item B-249), `planner-2` (last item B-248) and the current `quick-fixes` wave in `dev` (slice 1 renames files they touch) · Hot files: slice 1: every `simple*` file (`lib/assistant/simpleMode*`, `SimpleTimeline` and its blocks, quick entry, `TodoTick`, the `/app` layout), `sync-config.yaml`, the device schema; slice 2: `constants/roles.ts`, `permissions/` (blocks, types, timeline, todos, live-notes, connectors), `todoService`, the upload switch, `groupContext.ts`, the role picker; slice 3: group settings Members, `careGroupMemberService`, `useSimpleFrame`; slice 4: the Planner and todo routes, the search route; slice 5: `TimelineHeader.tsx`, `TimelineViewMenu.tsx`, the toggle button |
| `connectors-4` | — | `hosting`, `marketing` | — | Directory listings (B-196): after the launch (B-33), the privacy policy (B-54) and the staging check with Claude and ChatGPT; needs a logo, short and long descriptions, a test account, the privacy URL |
| `connectors-5` | done | `tags` | `packages/api/src/connectors/tools/index.ts`, `packages/api/src/connectors/tools/tagSupport.ts`, `packages/api/src/connectors/tools/listTags.ts`, `packages/api/src/connectors/tools/taggedItems.ts`, `packages/api/src/connectors/tools/tagWrites.ts`, `packages/api/src/connectors/tools/listTimeline.ts`, `packages/api/src/connectors/tools/listTodos.ts`, `packages/api/src/connectors/tools/upcoming.ts`, `packages/api/src/connectors/tools/listProviders.ts`, `packages/api/src/connectors/tools/listMedications.ts`, `packages/api/src/connectors/tools/search.ts`, `packages/data/src/db/schema/connectors/connectorRules.ts`, `apps/web/app/routes/marketing/privacy/content.ts` | Connector tags (B-861): list tags, filter by a tag, tag records, only for groups sharing medical information with connectors; after tags lands; to write |
| `marketing` | hold | — | — | [PRD](marketing-prd.md), [plan](marketing-plan.md): **done**; B-54, B-853 and B-854 wait on the user. Copy items moved to marketing-3, screenshots (B-40) to hosting, 2026-11-28. |
| `hosting` | hold | — | — | [PRD](hosting-prd.md), [plan](hosting-plan.md): **done** except going live: waves 1–4 in `dev` (`8b7f683`), `prd/hosting` removed; slice 7 (going live, B-33) is the user's, with a hotfix agent |
| `encryption` | hold | — | — | [security review](security-review.md) (on `plan/encryption`): reviewed 2026-11-19. E2E: option A for launch, C (files) with `documents`; fixes filed as B-79 to B-85 · Depends on: (none); affects `assistant` and `documents` · Hot files: none itself: its fixes land through `quick-fixes`, `data-rights`, `account-security` and hosting |
| `documents` | hold | `encryption` | — | to write (B-56) · Depends on: hosting (B-33, file storage); `profiles` (soft); `encryption` decision · Hot files: file storage, its area's `routes.ts`, `urls.ts`, schema and `permissions/` parts, `GROUP_SECTIONS` |
| `timeline-jump` | done | `quick-entry-2` | `apps/web/app/lib/timeline/timeline.sync.ts`, `apps/web/app/lib/timeline/timelineFilters.ts`, `apps/web/app/lib/providers/providers.sync.ts`, `apps/web/app/lib/medications/medicationTimeline.sync.ts`, `apps/web/app/lib/care-periods/periodMarkers.ts`, `apps/web/app/routes/app/groups/timeline/useTimelineData.ts`, `apps/web/app/routes/app/groups/timeline/timelineRows.ts`, `apps/web/app/routes/app/groups/timeline/timelinePaging.ts`, `apps/web/app/routes/app/groups/timeline/daySummaryRows.ts`, `apps/web/app/routes/app/groups/timeline/TimelineEntryList.tsx`, `apps/web/app/routes/app/groups/timeline/TimelineFilters.tsx`, `apps/web/app/routes/app/groups/timeline/route.tsx`, `apps/web/app/components/quick-entry/`, `packages/data/src/db/schema/assistant/quickEntryTime` | Jump to a date on the timeline, by picker and quick entry (B-557) |
| `orchestration-split` | done | — | `scripts/loops/`, `scripts/backlog/`, `scripts/ci/`, `.githooks/`, `scripts/project/`, `package.json`, `vitest.config.ts`, `.github/workflows/`, `AGENTS.md`, `risa.json` | Held until after launch by the user (B-543): extract the orchestration tooling or replace it with a prebuilt one |
| `member-avatars` | done | `onboarding`, `ui-kit-5` | `packages/data/src/db/schema/auth/user.ts`, `packages/data/src/models/user/userModel.ts`, `packages/data/src/permissions/blocks.ts`, `packages/api/src/app-shell/me.ts`, `powersync/sync-config.yaml`, `apps/web/app/lib/sync/schema.ts`, `apps/web/app/lib/app-shell/me.ts`, `apps/web/app/components/ui/UserAvatar.tsx`, `apps/web/app/components/ui/AvatarStack.tsx`, `apps/web/app/components/notes/EditorAvatars.tsx`, `apps/web/app/components/entry/KindIcon.tsx`, `apps/web/app/routes/app/settings/account/`, `apps/web/app/routes/app/layout/UserMenu.tsx`, `apps/web/app/routes/app/groups/settings/members/`, `apps/web/app/routes/app/groups/timeline/TimelineEntryRow.tsx`, `apps/web/app/routes/app/groups/timeline/PassLogItem.tsx`, `apps/web/app/routes/app/groups/timeline/TimelineFilters.tsx`, `apps/web/app/routes/app/groups/planner/`, `scripts/browser-checks/roundtrip.spec.mjs` | Released 2026-11-23 by the user. Members choose an avatar color and icon; no photos or image storage. |
| `orchestration-split-2` | done | `orchestration-split` | `scripts/loops/`, `scripts/project/`, `packages/data/test/`, `apps/web/test/`, `docs/agents/`, `docs/orchestration.md`, `AGENTS.md`, `risa.json` | — |
| `sync-safety-3` | done | `sync-safety-2` | `packages/data/src/db/client.ts`, `packages/data/src/domain/sync/`, `packages/data/src/errors/sync.ts`, `packages/api/src/sync.ts`, `packages/api/src/syncRegistry.ts`, `packages/api/src/testing.ts`, `apps/web/app/lib/sync/uploader.ts`, `apps/web/app/lib/sync/schema.ts`, `apps/web/app/lib/app-shell/unsavedChanges`, `apps/web/app/routes/app/settings/not-saved/` | A device write lands whole (B-294): savepoints, the server applies a write in one transaction, the uploader sends whole writes, one line per write on Changes not saved. Plan: plans/sync-safety-3-plan.md |
| `care-booklet` | done | `data-rights` | `apps/web/app/routes/app/groups/booklet/`, `apps/web/app/lib/booklet/`, `apps/web/app/lib/app-shell/appUrls.ts`, `apps/web/app/routes.ts`, `scripts/project/check-areas.d/booklet`, `apps/web/app/routes/app/groups/profile/ProfileHeader.tsx`, `apps/web/app/routes/app/groups/profile/profile.browser.test.tsx`, `apps/web/app/routes/app/groups/profile/print/index.ts`, `apps/web/app/routes/app/groups/medications/print/index.ts`, `apps/web/app/routes/app/groups/medications/print/week/index.ts` | Printed care booklet (B-918): profile front page, medication list, weekly sheet, emergency sheet, providers list; pick pages by hand. Released 2026-11-28 after inline triage; guide pages (B-919) in care-booklet-2. |
| `marketing-4` | — | `care-booklet` | `apps/web/app/routes/marketing/features/content`, `apps/web/app/routes/marketing/home/content`, `apps/web/app/routes/marketing/faq/content` | Marketing for the printed care booklet (B-1035), once care-booklet lands. Describe two-way (written notes coming back through a connected AI) only for sheets whose read-back has shipped: the weekly medication sheet (B-917) now, the rest with care-booklet-2. **The user reviews and approves the copy during planning:** the planner files an ask (--waits) with each proposed page change and its draft text, and lands the plan only after the user approves. |
| `care-booklet-2` | hold (2026-11-28: needs a guide content source; WAY off (user, 2026-11-26)) | `care-booklet`, `care-booklet-3` | — | Printed medication guide pages (B-919), split from care-booklet on the user's word 2026-11-28: needs a source for guide content (vendor or member-written) and a look at what we may print. |
| `med-intervals` | — | `connectors-3` | `packages/data/src/db/schema/medications/`, `apps/web/app/lib/medications/`, `apps/web/app/routes/app/groups/medications/`, `packages/data/src/services/assistantActionService.ts`, `packages/data/src/services/medicationService.ts`, `packages/api/src/connectors/tools/` | Every-N-hours schedules for medications and Med times (B-938). |
| `i18n` | alone | `simple-mode` | `apps/web/app/components/`, `apps/web/app/lib/core/format.ts`, `packages/data/`, `apps/web/app/root.tsx`, `packages/notifications/`, `pnpm-workspace.yaml`, `scripts/build/budget.json` | [PRD](i18n-prd.md), [plan](i18n-plan.md): 11 slices, waves 1 → 2 → (3, 4, 5, 6) → (7, 8, 9, 10) → 11: a per-user language (English and Spanish, AI-drafted, review before launch) in `user.preferences` with a cookie for server rendering; typed catalogs on `i18next` and `react-i18next`; format helpers, error codes and label maps take the language; the app swept area by area; emails, the invite's language, calendar text and the public site at `/es/`; a lint rule against literal text (`eslint-plugin-i18next`, dev). Quick entry is a plain box for non-English users; search matching, the connector and `/admin` stay English (B-209). Slice 8 adds a migration (one nullable invite column); three dependencies approved 2026-11-21; slice 1 needs a stack. **Ready to start** once its start condition holds · Depends on: `list-filters` (last item B-249), `planner-2` (last item B-248), the current `quick-fixes` wave and `simple-mode` (last items B-221, B-400) in `dev`; **runs alone** (tooling-only work beside it) · Hot files: every user-facing string: all `/app`, sign-in and marketing routes, `components/`, `lib/core/format.ts` and the other format helpers, the label maps in `packages/data` schema, `userPreferences.ts`, `root.tsx`, the service worker, `packages/notifications` templates and registry, the invite schema and service, `calendarText.ts`, ESLint config, `pnpm-workspace.yaml`, `scripts/build/budget.json` |
| `med-intervals-2` | — | `med-intervals` | — | Interval Med times and as-needed Med times; part 2 of B-938 (B-981) |
| `tags-4` | — | `tags-3` | `apps/web/app/routes/app/groups/planner/`, `apps/web/app/lib/appointments/urls.ts`, `apps/web/app/lib/tags/tagItems`, `apps/web/app/lib/search/search.sync.ts`, `apps/web/app/routes/app/groups/search/loadSearch.ts`, `apps/web/app/routes/app/groups/search/EntryResultItem.tsx`, `apps/web/app/routes/app/groups/search/ProviderResultItem.tsx`, `packages/data/src/db/schema/app-shell/userPreferences.ts`, `packages/data/src/db/schema/schemaExports.test.ts`, `packages/api/src/app-shell/me.ts`, `packages/api/src/router.int.test.ts`, `apps/web/app/lib/app-shell/me.ts` | — |
| `todo-links-2` | done | `todo-links` | `apps/web/app/lib/todos/todoView`, `apps/web/app/lib/todos/todoTreeView`, `apps/web/app/lib/todos/todoSheets`, `apps/web/app/routes/app/groups/todos/`, `apps/web/app/routes/app/groups/planner/` | — |
| `free-limits-2` | — | `account-security`, `free-limits` | `packages/auth/src/tickets.ts`, `packages/auth/src/limits.ts`, `packages/data/src/db/schema/auth/`, `packages/data/src/db/schema/care-groups/inviteRules.ts`, `packages/data/src/db/migrations/`, `packages/api/src/callLimits.ts`, `packages/api/src/care-groups/groups.ts`, `scripts/browser-checks/invites.spec.mjs` | — |
| `quick-entry-3` | done | — | `apps/web/app/routes/app/layout/`, `apps/web/app/routes/app/groups/layout/`, `apps/web/app/components/quick-entry/`, `apps/web/app/lib/assistant/runCommand`, `packages/data/src/domain/assistant/`, `packages/data/src/db/schema/assistant/quickEntry.ts` | — |
| `quick-entry-find` | — | `quick-entry-3` | — | — |
| `undo-first` | — | `quick-entry-find` | — | — |
| `quick-entry-4` | — | `undo-first` | — | — |
| `onboarding-3` | — | `onboarding-2`, `quick-entry-4` | — | — |
| `account-security-3` | — | `account-security-2` | — | — |
| `account-security-4` | — | `account-security-3` | — | — |
| `connectors-6` | — | `account-security-2` | — | — |
| `care-booklet-3` | — | `care-booklet` | — | — |
| `data-rights-3` | — | `data-rights-2` | — | — |
| `code-health-9` | — | `code-health-6`, `med-intervals` | — | — |
| `code-health-10` | — | `code-health-6` | — | — |
| `code-health-11` | — | `code-health-6` | — | — |
| `risa-pin` | done | — | — | — |

## Summary

<!-- Generated by `risa backlog` on every write: don't edit this table by hand. -->

| Id | Type | Status | PRD | Owner | Title |
| -- | ---- | ------ | --- | ----- | ----- |
| B-33 | plan | triaged | hosting |  | Production hosting and launch: hosted Postgres, production migrations, PowerSync Cloud, Vercel deploy, staging environment |
| B-40 | chore | triaged | hosting |  | Real app screenshots for the marketing site before launch |
| B-52 | feature | triaged | data-rights-2 |  | Ability to download all data from the app to a file for backup or transfer to another device. |
| B-53 | feature | triaged | data-rights-2 | prd/data-rights | Ability to delete ALL data from the app. |
| B-54 | feature | triaged | marketing |  | privacy policy and terms of service. |
| B-56 | feature | triaged | documents |  | ability to upload photos of patient drivers license, insurance card, DNR, etc. |
| B-85 | feature | triaged | account-security-4 |  | Two-factor sign-in, required for owners, admins and staff; breached-password check |
| B-145 | question | triaged | encryption |  | Encrypt the device's local copy? SQLite and the cached user in `localStorage` are unencrypted, for… |
| B-183 | chore | triaged | hosting |  | Mask manual Actions' inputs in public run logs before production (staff emails, Database access and Rotate JWT keys reasons) |
| B-196 | feature | triaged | connectors-4 |  | List Caretook in Anthropic's connector directory and ChatGPT's apps directory, for one-click connecting |
| B-209 | feature | triaged | i18n |  | react-i18next or some other internationalization library to support multiple languages for all text… |
| B-325 | change | triaged | hosting |  | Native readiness: no top safe-area inset on the header or sticky day headers (viewport-fit=cover), and /app is a blank page on cold start for up to about 4 s (HydrateFallback returns null) |
| B-338 | feature | triaged | account-security-3 |  | Account settings: change name, email and password (today the page is read-only; password only via reset) |
| B-340 | change | triaged | connectors-6 |  | A member in two groups can connect a given assistant to only one (one grant per user and client) |
| B-343 | bug | triaged | hosting |  | The break-glass database grant (pnpm db:access grant) very likely fails on Neon: it sends a SCRAM verifier, which the runbook records Neon rejecting |
| B-344 | bug | triaged | hosting |  | The migrator can silently skip a migration whose journal timestamp is older than the last applied one; nothing guards it |
| B-345 | bug | triaged | hosting |  | No lock_timeout, statement_timeout or idle_in_transaction_session_timeout anywhere: a migration queued behind a PowerSync snapshot blocks every query on that table |
| B-346 | bug | triaged | hosting |  | Staging's self-check and mail allowlist fail open when APP_ENV is missing or mistyped in Vercel |
| B-347 | change | triaged | hosting |  | Deploy order: migrate, roles and sync config run before vercel build, so a build failure leaves the database ahead of the code; a smoke failure has no rollback |
| B-348 | chore | triaged | hosting |  | Purge what is never purged: expired session rows (IP, user agent), expired OAuth access and refresh tokens, failed outbox rows, unused oauth_client rows |
| B-349 | bug | triaged | hosting |  | packages/data/scripts/run.ts prints the raw failure cause to public Action logs (query params: staff emails, reasons, seed password hashes) |
| B-350 | chore | triaged | hosting |  | Bind local Postgres and PowerSync to 127.0.0.1 (they listen on all interfaces with repo-known credentials) |
| B-351 | feature | triaged | hosting |  | Monitoring and alerting with no health data: cron failures (the calendar cron returns 200 when a step fails), replication-slot lag, 5xx rate, failed mail, uptime |
| B-352 | chore | triaged | hosting |  | Write and run a restore drill before production (Neon point-in-time restore, then the PowerSync slot and re-snapshot, then devices holding newer rows), and confirm the vendor 'to confirm' cells in ops/data-copies.md |
| B-353 | chore | triaged | hosting |  | Write the breach and incident procedure (FTC Health Breach Notification Rule): ops/break-glass.md and the privacy draft both refer to one that doesn't exist |
| B-354 | question | triaged | hosting |  | The whole user table (emails, roles, disabled reasons) is granted to replication and lands in PowerSync Cloud storage: move the public profile to its own table? |
| B-355 | chore | triaged | hosting |  | Hand checks before launch nothing tracks: the Google smoke test against real Google, Google OAuth app verification, the connector's vendor steps (Claude, ChatGPT) |
| B-356 | feature | triaged | data-rights-3 |  | A staff procedure and tooling for deletion and export requests before self-service ships (the privacy draft promises deletion within 45 days; nothing can delete an account or group) |
| B-358 | question | triaged | data-rights-3 |  | Should the legal drafts promise only what is built (deletion, 'permanently removed' entries, backups, at-rest encryption), and who fills the placeholders ([Company legal name], [privacy email], [backup retention period])? |
| B-377 | feature | in-progress | push-notifications | prd/push-notifications | Push notifications for appointment reminders (B-61 shipped email only) |
| B-378 | chore | triaged | i18n |  | File the translations PRD's promised follow-ups: Spanish quick entry, language-aware search, a human review of the Spanish; and note 48 hard-coded 'en-US' formatters and English messages in schemas and the errors catalogue |
| B-561 | feature | triaged | demo-site |  | Shared demo site: demo.caretook.com with a fictional care group, generic logins and a nightly reset, to link from invites |
| B-562 | change | triaged | data-rights-3 |  | Notice before a material change to the legal pages: the privacy policy promises notice and consent where required, and nothing does this yet |
| B-564 | change | triaged | hosting |  | App-store prerequisites for the Capacitor apps |
| B-565 | feature | triaged | data-rights-2 |  | Ownership transfer: a last owner can hand a care group to another member |
| B-665 | change | triaged | onboarding-3 |  | Remove the standalone Invite someone notice from the Timeline; inviting lives in the onboarding setup steps |
| B-750 | bug | triaged | fixes-tooling |  | Second-zone failures past the filing cap: test files that fail in America/New_York beyond the release tier's 10 filings |
| B-752 | bug | triaged | fixes-tooling | prd/fixes-bug | timelineJump.browser.test.tsx can hang a components shard in CI |
| B-759 | feature | triaged | onboarding-3 |  | Install-the-app tip on mobile browsers: a step in onboarding, then a dismissable tip at sign-in until installed or 'never show again' |
| B-791 | bug | staging | fixes-tooling | prd/fixes-tooling | CI flake: apps/web/app/routes/app/groups/profile/emergency.browser.test.tsx: the owner's sheet builds the list: a membe… |
| B-795 | chore | triaged |  |  | Clean Caretook's history of the orchestration tooling and its bloat |
| B-831 | feature | triaged | data-rights-3 |  | Inactive group scrub: a care group with no member sign-in for X days gets a cycle of reminder emails, then its data is scrubbed automatically |
| B-853 | chore | triaged | marketing |  | Connect ChatGPT (Developer mode) and Claude to a care group by hand on staging before the marketing link is shared |
| B-854 | chore | triaged | marketing |  | Confirm Google OAuth verification before the marketing link is shared (Google Calendar connect works only for test users until then) |
| B-858 | feature | triaged | onboarding-3 |  | Connect your AI assistant setup nudge: the last onboarding toast, opening group settings Assistants |
| B-863 | chore | triaged | fixes-tooling |  | CI's unit shards balance by file count: widen shards.mjs's SHARD_JOB to the unit-N jobs and refresh component-durations.json from a unit run (predicted 344/288 s of file time against 316/316 balanced) |
| B-896 | feature | triaged | quick-entry-4 |  | Quick entry cheat sheet and vocabulary pages, linked from quick entry (and onboarding), so people learn everything it understands without guessing; just before launch |
| B-901 | plan | triaged | onboarding-3 |  | Onboarding plan for invited users, based on their user type (we already have one for care group… |
| B-907 | change | triaged | fixes-tooling |  | Tests: drop assertions that pin fixed UI copy word for word |
| B-918 | feature | staging | care-booklet | prd/care-booklet | Printed care booklet: the profile (allergies, conditions) as the front page, then the medication list, weekly sheet and other sheets; print all of it or only the pages that changed |
| B-919 | feature | triaged | care-booklet-2 |  | Printed medication guide page for each medication, as booklet pages |
| B-921 | bug | staging | fixes-tooling |  | CI flake: apps/web/app/routes/app/groups/timeline/timelineTags.browser.test.tsx: tagging an entry a writer applies, rem… |
| B-938 | feature | in-progress | med-intervals | prd/med-intervals | Interval schedules for medications and Med times: every N hours, changed often (hospice: PRN, then every 6 h, 4 h, 3 h), each next dose due from the last due time or from when it was given |
| B-954 | bug | triaged | fixes-tooling |  | Browser checks and prd serve run on a stack whose applied migrations are behind the repo's, so a missing column fails a check far from its cause |
| B-965 | change | ready | fixes-perf | prd/fixes-perf | Group the tiny shared app helper chunks on the first /app load |
| B-972 | feature | staging | tags-4 | prd/tags-4 | Tags tab on the planner: a unified view listing all tags and the items tagged with each |
| B-977 | feature | triaged | fixes-tooling |  | Human deploy path run from GitHub: a workflow_dispatch 'Deploy to staging' (cut a release candidate from dev, run the candidate tier, promote on green) and 'Deploy to production' (staging to main PR, release gate, merge), today only the local risa ci candidate cut / promote and pnpm prd ci release |
| B-981 | feature | triaged | med-intervals-2 |  | Interval Med times: a Med time every N hours (from due or given) so a group's frequency changes in one edit, and as-needed Med times (B-938 part 2) |
| B-995 | change | staging | fixes-nit | prd/fixes-nit | RemindMeSheet in components/entry imports reminderChoices from the settings calendar route; move reminderChoices into lib/calendars |
| B-1001 | chore | staging | fixes-nit | prd/fixes-nit | todoPage.ts's header comment names the deleted apps/web/app/lib/todos/todoDisplay.ts (now @caretook/data/domain's domain/todos/todoDisplay.ts) |
| B-1013 | feature | triaged | free-limits-2 |  | Free plan: limit account creation per address, so one person can't make many free accounts to get… |
| B-1014 | feature | triaged | documents |  | Per-user storage quota for document uploads: total bytes per user (and per group) on free, checked… |
| B-1024 | feature | staging | care-booklet | prd/care-booklet | Printed todo sheet, hand-fillable (check off, write in new todos), as a care booklet page |
| B-1025 | feature | triaged | care-booklet-3 |  | Printed schedule sheet (upcoming Events and med times), as a care booklet page |
| B-1026 | feature | triaged | care-booklet-2 |  | Connector: a member's AI reads a photo of a hand-filled printed todo sheet and applies it (ticks done, adds new todos), adding only what isn't already there |
| B-1027 | feature | triaged | care-booklet-3 |  | Printed Timeline sheet, hand-fillable: notes, symptoms (the group's symptom catalog), vitals (pain, temperature, blood pressure, meals, fluids) and shift handoffs by time, as a care booklet page |
| B-1028 | feature | triaged | care-booklet-3 |  | Printed as-needed dose log: time given, dose, reason and whether it helped, with each medicine's minimum gap printed, as a care booklet page |
| B-1029 | feature | triaged | care-booklet-3 |  | Printed visit notes sheet per upcoming Event: the visit-prep questions with space for answers, med changes and follow-ups, as a care booklet page |
| B-1030 | feature | triaged | care-booklet-3 |  | Printed medication changes sheet: write in a doctor's new, stopped or changed medicine, as a care booklet page |
| B-1031 | feature | staging | care-booklet | prd/care-booklet | Printed care team contacts sheet: group members and who to call for what, with after-hours and pharmacy numbers, as a care booklet page |
| B-1032 | feature | triaged | care-booklet-3 |  | Printed daily routine and preferences sheet from the profile (meals, mobility, sleep, likes and dislikes), as a care booklet page |
| B-1033 | feature | triaged | care-booklet-3 |  | Care booklet cover page: what each sheet is for, how to mark it, and how to photograph it so a connected agent brings it back |
| B-1034 | feature | triaged | care-booklet-2 |  | Connector: a member's AI reads photos of the booklet's write-in sheets (Timeline sheet, as-needed dose log, visit notes, medication changes) and applies them, adding only what isn't already there; medication changes wait for a member to confirm |
| B-1035 | feature | triaged | marketing-4 |  | Marketing: the printed care booklet where it fits (features page, home, how-it-works): Caretook is designed for non-technical caregivers who prefer pen and paper, with two-way communication when a connector is used |
| B-1037 | change | in-progress | fixes-perf | prd/fixes-perf | Bring the components tier's first shard under 275 s so the components time gate can be armed |
| B-1040 | change | triaged | undo-first |  | Act first, Undo after, app-wide: reversible actions run without a confirm, a longer Undo and a recent actions list to roll back; only irreversible or high-stakes actions still ask |
| B-1041 | feature | triaged | undo-first |  | Quick entry undo and fix commands: 'undo', 'undo that', 'change that to …', 'delete that' |
| B-1042 | feature | triaged | quick-entry-4 |  | Quick entry acts on existing things: 'done <todo>', 'skip <pass>', 'tag that <tag>', 'move <event> to <time>' |
| B-1043 | feature | triaged | quick-entry-find |  | Quick entry find, switch and contact: 'find <text>' opens search, 'switch to <group>', 'call <provider>' opens the dialer |
| B-1044 | feature | triaged | quick-entry-find |  | Quick entry 'go to <provider or medication>' by name (after moving the parser's name matchers into the assistant domain) |
| B-1045 | bug | triaged | fixes-tooling |  | Inbox handoff (risa rotate --self) didn't work |
| B-1046 | bug | in-progress | fixes-bug | prd/fixes-bug | Timeline sometimes renders blank: only the Today header and vitals summary show, the rest of the… |
| B-1047 | feature | staging | fixes-ui | prd/fixes-ui | Pull down to refresh in the installed PWA (no browser reload control there; a tester had to close… |
| B-1048 | feature | staging | fixes-ui | prd/fixes-ui | Symptom catalog list: make each symptom's entry count a link to the timeline already filtered to… |
| B-1049 | bug | staging | fixes-bug | prd/fixes-bug | A deleted medication pass's name is scrubbed, so the connector's listMedications shows blank pass names in an old schedule (it reads deleted passes on purpose) |
| B-1050 | change | triaged | undo-first |  | Finishing a todo's last subtask silently completes the parent and it vanishes from the list;… |
| B-1052 | change | triaged | fixes-ui |  | Todo tick Undo shows in the page (an inline 'Done: … Undo' line under the list) instead of the… |
| B-1053 | bug | staging | fixes-bug | prd/fixes-bug | A note upload that overlaps a delete can append a note_update after the scrub cleared the document, so the deleted note keeps new content |
| B-1056 | bug | staging | fixes-bug | prd/fixes-bug | Quick entry on a provider's page: a visit line naming no provider ("saw her yesterday") reads as a note, not the event "saw Dr. Lee yesterday" gives; the fallback event card has no providerIds |
| B-1058 | bug | staging | fixes-bug | prd/fixes-bug | Quick entry shortcut: / and Cmd/Ctrl+K open the sheet while a native <dialog> confirm is open (the layer guard matches only [role=dialog], not dialog elements) |
| B-1061 | chore | triaged | contract-migrations-2 |  | Drop the simple-mode columns (care_group_member.simple_mode, simple_mode_locked, care_group.simple_tiles) and strip the user.preferences simpleMode key, after contract-migrations takes them out of the Drizzle schema |
| B-1062 | chore | triaged | contract-migrations-2 |  | Take todo.event_id out of the Drizzle schema, the device schema, todoRules.ts and the test fixtures, after contract-migrations stops every write and sync of it |
| B-1063 | chore | triaged | contract-migrations-3 |  | Drop the todo.event_id column and take todo off REPLICATION_WHOLE_TABLES |
| B-1064 | change | staging | fixes-nit | prd/fixes-nit | The group invite, join request and staff group change emails each write out role labels ('an owner', 'a caretaker'…) by hand: one label per role from the role module |
| B-1065 | bug | staging | fixes-tooling | prd/fixes-tooling | CI flake: apps/web/app/routes/app/groups/timeline/todayCard.browser.test.tsx: the Today card's rows every row but vital… |
| B-1066 | bug | staging | fixes-bug | prd/fixes-bug | Deleting a care group leaves a pending joinDeclined email unskipped: its key is joinDeclined:<requestId>:<userId> and it links only to /app, so skipGroupMail misses it |
| B-1067 | chore | staging | fixes-nit |  | careGroupService.remove and the Details route compare group roles as strings ('owner'), against care-groups' rule to use isOwnerRole; also the connectors check at careGroupService.ts:102 |
| B-1068 | bug | staging | fixes-tooling | prd/fixes-tooling | CI flake: apps/web/app/routes/app/groups/timeline/timelineTagEdit.browser.test.tsx: deleting a tag an owner deletes a tag after a dialog naming its records |
| B-1069 | chore | triaged | fixes-tooling |  | Recheck the realpath wrapper in pnpm test:tooling once Risa ships RISA-1093 |
| B-1070 | change | staging | fixes-ui | prd/fixes-ui | Marketing meta descriptions say 'care notebook for families' while the hero now says 'A shared care journal' |
| B-1071 | bug | staging | fixes-bug | prd/fixes-bug | CI: the build job fails on dev |
| B-1072 | bug | triaged | account-security-3 |  | The /connect page and Google Calendar connect and callback carry no rate limit: they read the session in process, so neither the per-session limit nor Better Auth's count them (callLimits.ts lists them unlimited) |
| B-1073 | chore | staging | fixes-tooling | prd/fixes-tooling | The limits manifest's betterAuth.* numbers (copied from Better Auth 1.7.25) and its hand-listed HTTP routes aren't checked against Better Auth or routes.ts, so an upgrade or a new route can drift unnoticed |
| B-1074 | change | staging | code-health-6 | prd/code-health-6 | Move the remaining device SQL into area *.sync.ts files (search, planner, entry, timeline, todo, provider, medication pages): empties code-health-3's device SQL guard in libLayout.test.ts |
| B-1075 | change | triaged | code-health-9 |  | Derive the remaining hand-typed device row types (about 84) from the device schema with code-health-3's DeviceRow helper |
| B-1076 | change | triaged | code-health-7 |  | Device writers onto the shared refuse, invalid and canWrite (medications, todos, tags, appointments, assistant, entry todos, conditions, care periods): empties code-health-3's refusals guard |
| B-1077 | change | triaged | code-health-11 |  | Services onto the one invalid (about 23 left): empties code-health-3's invalid guard in serviceLayout.test.ts |
| B-1078 | change | triaged | code-health-10 |  | FormData reads that skip core/form.ts formString, and the identical shouldRevalidate in the group routes, onto one helper each |
| B-1079 | change | triaged | code-health-7 |  | todoService's upsert onto createIfAbsent (empties serviceLayout.test.ts's todoService exception) |
| B-1080 | chore | staging | code-health-8 | prd/code-health-8 | Rewrite the existing plan-reference comments ('slice N', PRD names; about 500 lines in 381 files) to say what the code does |
| B-1081 | change | ready | fixes-perf | prd/fixes-perf | Drop the savepoint a service's own transaction opens inside a sync write (two of a PATCH's round trips), keeping replayed DELETEs and nothingUpdated updates applied |
| B-1082 | bug | triaged | fixes-tooling |  | CI flake: apps/web/app/routes/app/groups/medications/medicationTags.browser.test.tsx: the list's Tag filter ?tag= narro… |
| B-1083 | feature | triaged | quick-entry-4 |  | Jot: quick entry renamed Jot, opened from a raised center button in the phone tab bar into a… |
| B-1084 | bug | staging | fixes-ui | prd/fixes-ui | Med time rows on the timeline (a round's folded doses, PassLogItem) have no ⋯ menu like every other… |
| B-1085 | bug | staging | fixes-ui | prd/fixes-ui | Condensed timeline rows: the kind icon on the left and the ⋯ menu and author avatar on the right… |
| B-1086 | change | triaged | code-health-9 |  | Move the last device SQL into area *.sync.ts files (the member looks hook, the invite card, the medication page loader, the pass route): empties code-health-3's device SQL guard in libLayout.test.ts |
| B-1087 | bug | staging | fixes-bug | prd/fixes-bug | Settings refresh drops providersView: the background refresh in lib/app-shell/me.ts caches the server's copy without providersView, so a providers layout changed on another device never reaches this device's cache |
| B-1088 | change | triaged | code-health-9 |  | The medications sweeps of code-health-7: the three lib/medications device writers onto the shared refuse, invalid and canWrite, medicationService onto the one invalid, medicationFormData and medicationStatusForm onto formString, and the medications sheet routes' shouldRevalidate onto the shared one |
| B-1089 | bug | staging | fixes-tooling | prd/fixes-tooling | Browser check flake: layout-offline.spec.mjs 'online: nothing left pending' reads the pending key right after the server shows cards, before the client's clearPending runs (failed once at load 12, passed alone 3x) |
| B-1090 | chore | triaged | code-health-12 |  | Rewrite the plan-reference comments ('slice N', PRD names) under packages/ (about 331 lines in 268 files) to say what the code does, extending the plan-reference guard's swept list; plus any files code-health-8 left over |
| B-1091 | bug | staging | fixes-ui | prd/fixes-ui | The filter icon is wrong everywhere: it looks like a settings icon, not a filter icon |
| B-1092 | feature | triaged | quick-entry-find |  | Jot can search and filter the timeline by symptoms, medication doses, or any other filter we can… |
| B-1093 | feature | triaged | quick-entry-find |  | Jot can search anything, not just filter; may need a keyword to trigger search |
| B-1094 | bug | staging | fixes-bug | prd/fixes-bug | Print blocks PrintAllergies and PrintConditions hard-code their ids (print-allergies, print-conditions): two on one page (the booklet's front page and medication list) duplicate ids and cross their aria-labelledby |
| B-1095 | bug | staging | tags-4 | prd/tags-4 | Tags tab: typing or clearing the search box resets Show to All (tagsFilterBar's barOf uses the timeline's setQuery, which drops a ?kind= it doesn't know) |
| B-1096 | chore | triaged | fixes-nit |  | Move the medication list, weekly and emergency print sheets into a shared print feature folder so the booklet stops importing route folders |
| B-1097 | bug | staging | fixes-tooling | prd/fixes-tooling | CI flake: apps/web/app/routes/app/groups/timeline/timelineTags.browser.test.tsx: quick tags on rows on a full card a ca… |
| B-1098 | change | staging | fixes-nit | prd/fixes-nit | readCarePeriodPage (lib/care-periods/carePeriods.sync.ts) runs the live-note start's two reads inline: move it onto readNoteStart |
| B-1099 | bug | staging | fixes-bug | prd/fixes-bug | Undoing a med round's delete from the timeline ⋯ writes the doses again as new rows credited to whoever undid it, not the original logger (no server restore for one's own delete) |
| B-1100 | bug | staging | fixes-bug | prd/fixes-bug | Deleting a med round from the timeline ⋯ under a tag or search filter deletes only the filtered doses, though the toast says the log was deleted |
| B-1101 | bug | staging | risa-pin |  | CI: scripts/project/project-data.test.mjs: this checkout's project data passes the tool's project-data check fails on d… |
| B-1102 | bug | staging | fixes-tooling | prd/fixes-tooling | CI flake: apps/web/app/routes/app/layout/groupMenuPeriod.browser.test.tsx: the group menu's care period a group without… |
| B-1103 | bug | staging | fixes-bug | prd/fixes-bug | CI: the build job fails on dev |
| B-1104 | bug | staging | fixes-tooling | prd/fixes-tooling | Flaky booklet browser test: unticking the front page empties ?pages= and disables Print |
| B-1105 | bug | landed | med-intervals | prd/med-intervals | From-given interval chain seeds from the newest dose before yesterday even when it was an extra, so an overdue instance shifts when the query window moves |
| B-1106 | bug | landed | med-intervals | prd/med-intervals | Switching a medication from a clock schedule to an interval drops yesterday's clock slots, so its given and missed doses vanish from yesterday and missed |
| B-1107 | bug | landed | med-intervals | prd/med-intervals | Timeline medication strip shows the wrong next interval dose after today's last one: it assumes tomorrow repeats today's first time |
| B-1108 | bug | landed | med-intervals | prd/med-intervals | A from-given interval dose overdue over a day gets different slot ids depending on when it's logged, so two offline members can write duplicates |
| B-1109 | bug | triaged | fixes-bug |  | CI: scripts/project/project-data.test.mjs: this checkout's project data passes the tool's project-data check fails on d… |
| B-1110 | bug | in-progress | med-intervals | prd/med-intervals | Saving a medication form drops an interval schedule's own amount (only the connector can set it), so an edit silently clears it |
| B-1111 | change | ready | fixes-tooling | prd/fixes-tooling | Tests: drop word-for-word copy pins in apps/web/app/routes/app/groups/timeline/ (part of B-907) |
| B-1112 | change | ready | fixes-tooling | prd/fixes-tooling | Tests: drop word-for-word copy pins in apps/web/app/components/ui/ (part of B-907) |
| B-1113 | change | ready | fixes-tooling | prd/fixes-tooling | Tests: drop word-for-word copy pins in apps/web/app/components/ outside ui/ (part of B-907) |
| B-1114 | change | ready | fixes-tooling | prd/fixes-tooling | Tests: drop word-for-word copy pins in apps/web/app/routes/app/groups/ settings, planner, profile, todos, todo (part of B-907) |
| B-1115 | change | ready | fixes-tooling | prd/fixes-tooling | Tests: drop word-for-word copy pins in the other apps/web/app/routes/ tests, medications excepted (part of B-907) |
| B-1116 | bug | in-progress | med-intervals | prd/med-intervals | An interval dose answered just before a range starts drops its in-range slot, so visit prep undercounts and yesterday loses an early-answered midnight dose |

## Items

### B-33 · plan · Production hosting and launch: hosted Postgres, production migrations, PowerSync Cloud, Vercel deploy, staging environment

- status: triaged
- prd: hosting
- owner:
- commit:

- 2026-11-18 (Robert Bo Davis): Not planned yet; the user will say when. Covers the open questions in AGENTS.md: hosted database (same region as Vercel functions, pooling), how production migrations run, PowerSync Cloud (replication role with column-limited grants, sslmode verify-full, how it reaches the JWKS), rate-limit storage, env and secrets, a real staging environment, and confirming the first Vercel deploy runs pnpm 12. Invites (B-30) and marketing (B-32) need it to go live.
- 2026-11-18 (prd/invites orchestrator): Email sending setup for launch (tracking off, SPF/DKIM/DMARC, bounce webhooks, the outbox cron, rate-limit storage) is filed as B-68.
- 2026-11-19 (plan/encryption): Security review (plans/security-review.md), S-4 and S-6 (launch): separate database roles (app, migrations, column-limited replication), named and audited human access, a break-glass procedure; and a register of every data copy (Postgres, backups, PowerSync storage, Resend, logs) with region, encryption at rest, retention, access and breach terms.
- 2026-11-19 (Robert Bo Davis): Triaged to a new hosting PRD: the user picked deployment (Vercel and the other providers) as the next PRD to write, 2026-11-19.
- 2026-11-19 (Robert Bo Davis): PRD and plan written (plans/hosting-prd.md, hosting-plan.md): staging and production, Vercel Pro cle1, Neon aws-us-east-2, PowerSync Cloud US, a GitHub Action deploy, generated least-privilege roles, ops/ runbook, data-copy register and break-glass. Done after slice 7 (going live).
- 2026-11-20 (slice/hosting/2): hosting slice 2: PowerSync 1.28.3 snapshots tables with SELECT * (modules/module-postgres/src/replication/SnapshotQuery.ts), so column-only grants fail its initial snapshot on the 8 partly synced tables (user, care_group, care_group_member, care_recipient, care_recipient_details, member_contact_share, note_update). Needs a decision before slice 7.
- 2026-11-20 (slice/hosting/2): Correction: that's 7 partly synced tables, not 8.
- 2026-11-20 (prd/hosting): Decided with the user: six partly-synced tables get their timestamp/audit columns in the streams; the replication role gets table-level SELECT on user only (PowerSync's snapshot runs SELECT *). Ask PowerSync Cloud at slice 7.
- 2026-11-20 (slice/hosting/5): slice 5 (d9aa875): deploy.yml + admin-grant/seed-staging/db-access Actions, pnpm deploy:smoke, CLIs pinned in .github/cli-versions.env (vercel@65.16.0, powersync@0.10.3), Vercel Git deploys off. Confirm at slice 7: PowerSync Cloud /probes/liveness, Vercel rootDirectory with vercel build from the repo root.
- 2026-11-20 (slice/hosting/6): Slice 6 (24a3f02): ops/runbook.md, ops/data-copies.md, ops/break-glass.md written from the code. Gaps found: BETTER_AUTH_SECRET rotation breaks the jwks private key (no tool to clear it); personal db roles read every table incl. auth tables; SEED_USER_PASSWORD rotation doesn't reset seeded accounts.
- 2026-11-20 (prd/hosting): Hosting waves 1-4 landed in dev (a187dc2, 8b7f683); prd/hosting removed. Slice 7 (going live per ops/runbook.md, staging first) is being run by the user through a hotfix session, which should claim B-33 and mark it done when production is live. To confirm on staging: PowerSync refetches the JWKS after pnpm auth:rotate-jwks; PowerSync Cloud's snapshot uses SELECT *; Vercel runs pnpm 12.
- 2026-11-20 (Robert Bo Davis): Released the stale claim (prd/hosting is gone). Waves 1-4 are in dev; only slice 7 (going live per ops/runbook.md, staging first) remains. The user's going-live session claims B-33 and marks it done when production is live.
- 2026-11-20 (hotfix/go-live): 2026-11-20: staging live (hotfix/go-live): deploy, seed, staff, invite mail and two-device sync checked; JWKS rotation check skipped. Production not started (needs paid Neon and PowerSync plans, B-183 first).

### B-40 · chore · Real app screenshots for the marketing site before launch

- status: triaged
- prd: hosting
- owner:
- commit:

- 2026-11-18 (prd/marketing): The marketing site shows SVG placeholders (apps/web/public/screenshots/<name>.svg) to keep the repo small while the app's screens change. Before launch: run scripts/browser-checks/marketing-screenshots.mjs on a freshly reset stack (CARETOOK_BROWSER_SLOTS=4 pnpm prd browser marketing-screenshots --timeout 300), commit the WebP images, and point site/screenshots.ts and the Screenshot component back at them (light and dark sources, srcset).
- 2026-11-18 (Robert Bo Davis): Timing (the user, 2026-11-18): one of the last tasks before launch. Do it after the launch-ready product map and once the screens it shows have stopped changing, alongside the launch work in B-33, so the images match what ships. Not part of any current marketing wave.
- 2026-11-28 (Robert Bo Davis): Moved to hosting, the held pre-launch topic, on the user's word (2026-11-28); still waits on the launch product map.

### B-52 · feature · Ability to download all data from the app to a file for backup or transfer to another device.

- status: triaged
- prd: data-rights-2
- owner:
- commit:

- 2026-11-18 (Robert Bo Davis): Proposed for a new PRD 'data-rights' (to write): export everything you can see (per group and per account) to a file. Compliance (AGENTS.md) already requires user data deletion; export belongs with it.
- 2026-11-25 (plan/data-rights): plan/data-rights (2026-11-25): moved to the follow-on data-rights-2 to keep data-rights at six slices; data-rights builds scrub-on-delete, hand-over, group and account deletion and kept consent evidence (plans/data-rights-prd.md, Out of scope). data-rights-2 also adds the retention sweep and removing Caretook's Google calendar on delete.
- 2026-11-28 (plan/data-rights-2): plan/data-rights-2 (2026-11-28): planned in plans/data-rights-2-plan.md (5 slices). a443 (as recommended): a deleted account's records in shared groups stay as Former member; staff delete them on request (data-rights-3). B-565: no new control, the role menu is the hand-over (slice 1 pins it).

### B-53 · feature · Ability to delete ALL data from the app.

- status: triaged
- prd: data-rights-2
- owner: prd/data-rights
- commit:

- 2026-11-18 (Robert Bo Davis): Proposed for 'data-rights' with B-52. Needs scoping in the PRD: 'delete ALL data' could mean this device's copy, one group (owners), or the whole account. Ties to the open question about a last owner deleting their account.
- 2026-11-19 (plan/encryption): Security review (plans/security-review.md), S-1 is filed as B-84 for data-rights: soft delete scrubs content; plan it with delete-all.
- 2026-11-25 (plan/data-rights): plan/data-rights (2026-11-25): planned in plans/data-rights-plan.md. User answered (a238-a240, as recommended): scrub at once, names too, already-deleted rows included; a last owner hands over or deletes first; consent evidence kept with bare ids until a retention period.
- 2026-11-25 (plan/data-rights): plan/data-rights (2026-11-25, after skeptic s49): data-rights builds the group half (owners delete a care group). The account half goes to data-rights-2 (its planner takes this item over when data-rights lands): blocked while a last owner of a shared group (a239), sole-member groups deleted with it, reuses careGroupService.remove's inner step. Open for that planner, ask as compliance: do a deleted account's entries stay with the group as 'Former member' (privacy draft line 189 is unconfirmed)? Also scrub the account's address from invites addressed to it and from outbox rows.
- 2026-11-28 (prd/data-rights): Group half landed 2026-11-28 in data-rights wave 3 (PR #353): careGroupService.remove / careGroup.delete, deleteGroup(tx) exported for account deletion. The account half is data-rights-2's.
- 2026-11-28 (plan/data-rights-2): plan/data-rights-2 (2026-11-28): planned in plans/data-rights-2-plan.md (5 slices). a443 (as recommended): a deleted account's records in shared groups stay as Former member; staff delete them on request (data-rights-3). B-565: no new control, the role menu is the hand-over (slice 1 pins it).

### B-54 · feature · privacy policy and terms of service.

- status: triaged
- prd: marketing
- owner:
- commit:

- 2026-11-18 (prd/marketing): Proposed for marketing (orchestrator): draft /privacy, /terms and /health-data-privacy landed with marketing slice 3 (DRAFT banners, [Review: …] notes). What's left is the user's legal review and removing the banners; no slice planned until the user reviews the text.
- 2026-11-19 (plan/encryption): Security review (plans/security-review.md), S-4: the draft pages promise staff see care data only with permission, recorded, and encryption at rest; neither is built yet. Promise only what's built, or build S-4 first (open, 2026-11-19).

### B-56 · feature · ability to upload photos of patient drivers license, insurance card, DNR, etc.

- status: triaged
- prd: documents
- owner:
- commit:

- 2026-11-18 (Robert Bo Davis): Proposed for a new PRD 'documents' (to write): photos and files (ID, insurance card, DNR) per recipient. Needs file storage, which waits on hosting (B-33), plus encryption and sync decisions (files likely online-first, not in PowerSync). Pairs with profiles (B-45).
- 2026-11-19 (plan/encryption): Security review (plans/security-review.md): E2E decision (2026-11-19) is option C for files: plan end-to-end encrypted uploads (a group key wrapped per member device, recovery codes) as part of the documents PRD.
- 2026-11-19 (Robert Bo Davis): planning opened on plan/documents (.loops/plan-documents). Building it waits on hosting (file storage) and includes option C from the security review (E2E for files only)

### B-85 · feature · Two-factor sign-in, required for owners, admins and staff; breached-password check

- status: triaged
- prd: account-security-4
- owner:
- commit:

- 2026-11-19 (plan/encryption): From the security review (plans/security-review.md on plan/encryption), S-9 (later): Better Auth's twoFactor and haveIBeenPwned plugins (built in). Required for owners, admins and global staff, optional for others (decided 2026-11-19). The PRD settles group creation, promotion, a grace period for existing owners, and recovery.
- 2026-11-25 (plan/account-security): Cut from account-security by its planner (2026-11-25) to keep that PRD at seven slices: two-factor and the breached-password check, editable account settings, one assistant in several groups go to account-security-2 (to write, after account-security). Note for its planner: Better Auth's twoFactor gates only password sign-in, so the email link and code need the second factor too.
- 2026-11-28 (plan/account-security-2): Cut from account-security-2 by its planner (2026-11-28; the user kept the five follow-ups there, a397): B-338 to account-security-3 (after account-security-2), B-85 to account-security-4 (after account-security-3: enrollment on the settings page, breached check on its password change), B-340 to connectors-6 (after account-security-2; needs a product question: one connection over several groups vs one per group, since verify finds the grant by user and client). Better Auth 1.7.25 notes in plans/account-security-2-prd.md, Notes.

### B-145 · question · Encrypt the device's local copy? SQLite and the cached user in `localStorage` are unencrypted, for…

- status: triaged
- prd: encryption
- owner:
- commit:

- 2026-11-20 (Robert Bo Davis): From the inbox: Encrypt the device's local copy? SQLite and the cached user in `localStorage` are unencrypted, for up to 3 days offline. / Decide for Capacitor (SQLCipher, secure storage) against the "encryption at rest" commitment.
- 2026-11-20 (backlog agent): Triage: a decision for the encryption review (plans/security-review.md, option A for launch), not a build item yet. It only becomes work with Capacitor (SQLCipher, secure storage); on the web the browser profile is the boundary. Needs the user's answer; no PRD to start.

### B-183 · chore · Mask manual Actions' inputs in public run logs before production (staff emails, Database access and Rotate JWT keys reasons)

- status: triaged
- prd: hosting
- owner:
- commit:

- 2026-11-20 (hotfix/go-live): Repo is public (B-33), so run logs are public for 7 days. Use ::add-mask:: on email/reason inputs in admin-grant.yml, db-access.yml, rotate-jwks.yml; secrets are already masked.
- 2026-11-20 (Robert Bo Davis): Triage: hosting, part of going live (B-33): add ::add-mask:: in admin-grant.yml, db-access.yml, rotate-jwks.yml before production

### B-196 · feature · List Caretook in Anthropic's connector directory and ChatGPT's apps directory, for one-click connecting

- status: triaged
- prd: connectors-4
- owner:
- commit:

- 2026-11-20 (Robert Bo Davis): Backlog session 2026-11-20 (the user chose): after the production launch (B-33) and the privacy policy and terms (B-54); vendor review
- 2026-11-20 (Robert Bo Davis): Left out of the connectors-2 PRD (the user, 2026-11-20): after the launch (B-33) and the privacy policy (B-54); the PRD's Out of Scope lists what a listing needs. -- backlog agent
- 2026-11-21 (Robert Bo Davis): Retagged from connectors-2 (done) to connectors-3 so it sits on an open topic; the directory listings follow the staging check with Claude and ChatGPT.
- 2026-11-21 (plan/connectors-3): Moved from connectors-3 to connectors-4 (hold, after hosting and marketing) by the connectors-3 planner, 2026-11-21: the user chose after the launch and the privacy policy; a listing needs a logo, short and long descriptions, a test account and the privacy URL.

### B-209 · feature · react-i18next or some other internationalization library to support multiple languages for all text…

- status: triaged
- prd: i18n
- owner:
- commit:

- 2026-11-20 (prd/conditions): From the inbox: react-i18next or some other internationalization library to support multiple languages for all text in the app.
- 2026-11-20 (Robert Bo Davis): Triage: a new big PRD (i18n). It touches every user-facing string (routes, ui/, emails, MCP text, dates and plural rules), so it should run alone or with tooling-only PRDs, ideally after the feature PRDs settle. Needs your approval for a new dependency (react-i18next/i18next, or a lighter alternative such as Lingui or FormatJS). Decide which languages and when it matters before launch.
- 2026-11-21 (Robert Bo Davis): PRD and plan written (plans/i18n-prd.md, i18n-plan.md): English and Spanish (AI-drafted, human review before launch), per-user language, app + emails + public site at /es/; quick entry parsing, search matching, the connector and /admin stay English. Dependencies approved 2026-11-21: i18next, react-i18next, eslint-plugin-i18next (dev). Runs alone, after list-filters, planner-2, the quick-fixes wave and simple-mode.

### B-325 · change · Native readiness: no top safe-area inset on the header or sticky day headers (viewport-fit=cover), and /app is a blank page on cold start for up to about 4 s (HydrateFallback returns null)

- status: triaged
- prd: hosting
- owner:
- commit:

- 2026-11-21 (Robert Bo Davis): Code review 2026-11-21, from a reviewer's reading, not re-verified by the backlog session. root.tsx:31,58. Only Sheet handles the inset. Belongs with Capacitor work when that starts.
- 2026-11-21 (prd/orchestration-2): category: ui (orchestration-2 split)
- 2026-11-21 (Robert Bo Davis): Backlog session 2026-11-21: checked against dev, still present and not yet fixed.
- 2026-11-24 (prd/fixes-ui): fixes-ui wave 12 (dev ea38277): the blank cold start is covered by B-806 (root HydrateFallback is now brand/AppLoading). Left: the top safe-area inset (viewport-fit=cover) on the header and sticky day headers, with Capacitor.
- 2026-11-27 (Robert Bo Davis): Backlog session 2026-11-27: moved from fixes-ui to hosting (held, with the Capacitor prerequisites B-564). As fixes-ui's only waiting item it made the dispatcher restart an idle fixes-ui in a loop.

### B-338 · feature · Account settings: change name, email and password (today the page is read-only; password only via reset)

- status: triaged
- prd: account-security-3
- owner:
- commit:

- 2026-11-21 (Robert Bo Davis): Code review 2026-11-21, from a reviewer's reading, not re-verified by the backlog session. routes/app/settings/account/route.tsx. Staff cannot edit them either. Tracked nowhere before this review.
- 2026-11-25 (plan/account-security): Cut from account-security by its planner (2026-11-25) to keep that PRD at seven slices: two-factor and the breached-password check, editable account settings, one assistant in several groups go to account-security-2 (to write, after account-security). Note for its planner: Better Auth's twoFactor gates only password sign-in, so the email link and code need the second factor too.
- 2026-11-28 (plan/account-security-2): Cut from account-security-2 by its planner (2026-11-28; the user kept the five follow-ups there, a397): B-338 to account-security-3 (after account-security-2), B-85 to account-security-4 (after account-security-3: enrollment on the settings page, breached check on its password change), B-340 to connectors-6 (after account-security-2; needs a product question: one connection over several groups vs one per group, since verify finds the grant by user and client). Better Auth 1.7.25 notes in plans/account-security-2-prd.md, Notes.

### B-340 · change · A member in two groups can connect a given assistant to only one (one grant per user and client)

- status: triaged
- prd: connectors-6
- owner:
- commit:

- 2026-11-21 (Robert Bo Davis): Code review 2026-11-21, from a reviewer's reading, not re-verified by the backlog session. Design finding from the connector review.
- 2026-11-25 (plan/account-security): Cut from account-security by its planner (2026-11-25) to keep that PRD at seven slices: two-factor and the breached-password check, editable account settings, one assistant in several groups go to account-security-2 (to write, after account-security). Note for its planner: Better Auth's twoFactor gates only password sign-in, so the email link and code need the second factor too.
- 2026-11-28 (plan/account-security-2): Cut from account-security-2 by its planner (2026-11-28; the user kept the five follow-ups there, a397): B-338 to account-security-3 (after account-security-2), B-85 to account-security-4 (after account-security-3: enrollment on the settings page, breached check on its password change), B-340 to connectors-6 (after account-security-2; needs a product question: one connection over several groups vs one per group, since verify finds the grant by user and client). Better Auth 1.7.25 notes in plans/account-security-2-prd.md, Notes.

### B-343 · bug · The break-glass database grant (pnpm db:access grant) very likely fails on Neon: it sends a SCRAM verifier, which the runbook records Neon rejecting

- status: triaged
- prd: hosting
- owner:
- commit:

- 2026-11-21 (Robert Bo Davis): Code review 2026-11-21, from a reviewer's reading, not re-verified by the backlog session. dbAccessService.ts:105, db/roles/scram.ts, ops/runbook.md:130. The Database access Action has never run. Run grant and revoke once on staging. Also: staff_<slug> role names can collide (a.b@ and a_b@), and VALID UNTIL never ends an open connection.

### B-344 · bug · The migrator can silently skip a migration whose journal timestamp is older than the last applied one; nothing guards it

- status: triaged
- prd: hosting
- owner:
- commit:

- 2026-11-21 (Robert Bo Davis): Code review 2026-11-21, from a reviewer's reading, not re-verified by the backlog session. drizzle-orm 0.45 applies by 'when', with no per-file check; parallel PRDs renumber migrations. Fix idea: a unit test that 'when' strictly increases in file order, and a deploy step comparing the journal count with drizzle.__drizzle_migrations. The reviewer could not read the journal, so today's state is unverified. Also: all pending migrations run in one transaction (the runbook says one each).

### B-345 · bug · No lock_timeout, statement_timeout or idle_in_transaction_session_timeout anywhere: a migration queued behind a PowerSync snapshot blocks every query on that table

- status: triaged
- prd: hosting
- owner:
- commit:

- 2026-11-21 (Robert Bo Davis): Code review 2026-11-21, from a reviewer's reading, not re-verified by the backlog session. db/client.ts, migrate.ts, roles/rolesSql.ts. ALTER ROLE caretook_app SET … in rolesSql, and SET lock_timeout in the migrate script. Related: enum CHECKs are dropped and re-added validated under ACCESS EXCLUSIVE (use NOT VALID then VALIDATE).

### B-346 · bug · Staging's self-check and mail allowlist fail open when APP_ENV is missing or mistyped in Vercel

- status: triaged
- prd: hosting
- owner:
- commit:

- 2026-11-21 (Robert Bo Davis): Code review 2026-11-21, from a reviewer's reading, not re-verified by the backlog session. apps/web/app/.server/deployEnv.ts:251, packages/notifications/src/config.ts:88. Require APP_ENV whenever VERCEL is set. The seed guard also trusts the APP_ENV label, not the database's identity.

### B-347 · change · Deploy order: migrate, roles and sync config run before vercel build, so a build failure leaves the database ahead of the code; a smoke failure has no rollback

- status: triaged
- prd: hosting
- owner:
- commit:

- 2026-11-21 (Robert Bo Davis): Code review 2026-11-21, from a reviewer's reading, not re-verified by the backlog session. deploy.yml. Build first, then migrate, then deploy --prebuilt. Also: pnpm dlx vercel and powersync pin the CLI but their transitive dependencies float and run with deploy tokens.

### B-348 · chore · Purge what is never purged: expired session rows (IP, user agent), expired OAuth access and refresh tokens, failed outbox rows, unused oauth_client rows

- status: triaged
- prd: hosting
- owner:
- commit:

- 2026-11-21 (Robert Bo Davis): Code review 2026-11-21, from a reviewer's reading, not re-verified by the backlog session. Only the outbox, rate-limit and Google OAuth state tables are swept. Add them to sweepOutbox.

### B-349 · bug · packages/data/scripts/run.ts prints the raw failure cause to public Action logs (query params: staff emails, reasons, seed password hashes)

- status: triaged
- prd: hosting
- owner:
- commit:

- 2026-11-21 (Robert Bo Davis): Code review 2026-11-21, from a reviewer's reading, not re-verified by the backlog session. run.ts:18. Extends B-183.

### B-350 · chore · Bind local Postgres and PowerSync to 127.0.0.1 (they listen on all interfaces with repo-known credentials)

- status: triaged
- prd: hosting
- owner:
- commit:

- 2026-11-21 (Robert Bo Davis): Code review 2026-11-21, from a reviewer's reading, not re-verified by the backlog session. docker-compose.yml:18,50; powersync/service.yaml:40. Low.

### B-351 · feature · Monitoring and alerting with no health data: cron failures (the calendar cron returns 200 when a step fails), replication-slot lag, 5xx rate, failed mail, uptime

- status: triaged
- prd: hosting
- owner:
- commit:

- 2026-11-21 (Robert Bo Davis): Code review 2026-11-21, from a reviewer's reading, not re-verified by the backlog session. The hosting PRD put it out of scope; nothing tracks it. Launch blocker per two reviewers.

### B-352 · chore · Write and run a restore drill before production (Neon point-in-time restore, then the PowerSync slot and re-snapshot, then devices holding newer rows), and confirm the vendor 'to confirm' cells in ops/data-copies.md

- status: triaged
- prd: hosting
- owner:
- commit:

- 2026-11-21 (Robert Bo Davis): Code review 2026-11-21, from a reviewer's reading, not re-verified by the backlog session. PITR window, pgaudit, encryption at rest and log retention are unconfirmed; the JWKS-refetch check in auth.md was skipped.

### B-353 · chore · Write the breach and incident procedure (FTC Health Breach Notification Rule): ops/break-glass.md and the privacy draft both refer to one that doesn't exist

- status: triaged
- prd: hosting
- owner:
- commit:

- 2026-11-21 (Robert Bo Davis): Code review 2026-11-21, from a reviewer's reading, not re-verified by the backlog session. ops/break-glass.md:61; marketing privacy/content.ts:177 promises 60-day notice.

### B-354 · question · The whole user table (emails, roles, disabled reasons) is granted to replication and lands in PowerSync Cloud storage: move the public profile to its own table?

- status: triaged
- prd: hosting
- owner:
- commit:

- 2026-11-21 (Robert Bo Davis): Code review 2026-11-21, from a reviewer's reading, not re-verified by the backlog session. Design finding from the database review; the sync rules only send id, name and image to devices.

### B-355 · chore · Hand checks before launch nothing tracks: the Google smoke test against real Google, Google OAuth app verification, the connector's vendor steps (Claude, ChatGPT)

- status: triaged
- prd: hosting
- owner:
- commit:

- 2026-11-21 (Robert Bo Davis): Code review 2026-11-21, from a reviewer's reading, not re-verified by the backlog session. docs/domain/calendars.md:20, the appointments-2 PRD, docs/domain/connectors.md:63.
- 2026-11-23 (Robert Bo Davis): 2026-11-23 backlog session: do the real-Google check before merging staging PR #115. calendars-2 (B-304 to B-309) never ran against real Google, and its first push rewrites every connected member's Google events once and writes events up to a year ahead for the first time. Steps: to-test/2026-11-23-0742-calendars-2.md, 0812, 0841. The Google smoke test does not call the new window list yet.
- 2026-11-23 (Robert Bo Davis): 2026-11-23 correction, replaces the earlier note today: the real-Google check does NOT block staging PR #115. Run it on staging AFTER the merge (#115 stays held only for test-gates-2). Localhost can't run it fully: pulls and the catch-up run from Vercel cron, on deployed sites only; pnpm calendar:google-smoke runs locally but doesn't call listWindow. Order: (1) set up Google for staging if needed (runbook 5a: OAuth client, redirect https://staging.caretook.com/api/google/callback, test user, three GOOGLE_* values in Vercel; GitHub's staging secrets have none, Vercel not checked); (2) merge #115 after test-gates-2; (3) connect a test member on staging and run to-test/2026-11-23-0742, 0812 and 0841-calendars-2.md.

### B-356 · feature · A staff procedure and tooling for deletion and export requests before self-service ships (the privacy draft promises deletion within 45 days; nothing can delete an account or group)

- status: triaged
- prd: data-rights-3
- owner:
- commit:

- 2026-11-21 (Robert Bo Davis): Code review 2026-11-21, from a reviewer's reading, not re-verified by the backlog session. packages/auth/src/auth.ts:158 has deleteUser off; userService.remove has no caller; no group deletion exists. A direct row delete cascades memberships past ensureAnotherOwner and leaves the group ownerless, with the Google token unrevoked (AGENTS.md's open question).
- 2026-11-25 (plan/data-rights): plan/data-rights (2026-11-25): moved to the follow-on data-rights-2 to keep data-rights at six slices; data-rights builds scrub-on-delete, hand-over, group and account deletion and kept consent evidence (plans/data-rights-prd.md, Out of scope). data-rights-2 also adds the retention sweep and removing Caretook's Google calendar on delete.
- 2026-11-28 (plan/data-rights-2): plan/data-rights-2 (2026-11-28): moved to data-rights-3 (B-356 by the user's answer a444; the rest to keep data-rights-2 small). data-rights-2 builds self-service account deletion (accountDeletionService.deleteAccount, reusable by staff with a reason) and export. For B-356: staff delete with an optional 'also their records' that soft-deletes through the services (a443). Also for data-rights-3: the retention sweep (evidence, tombstones, email suppression rows of a deleted address: ask as compliance), removing Caretook's Google calendar on delete, and a fresh-session check before account deletion.

### B-358 · question · Should the legal drafts promise only what is built (deletion, 'permanently removed' entries, backups, at-rest encryption), and who fills the placeholders ([Company legal name], [privacy email], [backup retention period])?

- status: triaged
- prd: data-rights-3
- owner:
- commit:

- 2026-11-21 (Robert Bo Davis): Code review 2026-11-21, from a reviewer's reading, not re-verified by the backlog session. marketing privacy/content.ts:177-188 and the FAQ. Goes with B-54.
- 2026-11-25 (plan/data-rights): plan/data-rights (2026-11-25): moved to the follow-on data-rights-2 to keep data-rights at six slices; data-rights builds scrub-on-delete, hand-over, group and account deletion and kept consent evidence (plans/data-rights-prd.md, Out of scope). data-rights-2 also adds the retention sweep and removing Caretook's Google calendar on delete.
- 2026-11-28 (plan/data-rights-2): plan/data-rights-2 (2026-11-28): moved to data-rights-3 (B-356 by the user's answer a444; the rest to keep data-rights-2 small). data-rights-2 builds self-service account deletion (accountDeletionService.deleteAccount, reusable by staff with a reason) and export. For B-356: staff delete with an optional 'also their records' that soft-deletes through the services (a443). Also for data-rights-3: the retention sweep (evidence, tombstones, email suppression rows of a deleted address: ask as compliance), removing Caretook's Google calendar on delete, and a fresh-session check before account deletion.

### B-377 · feature · Push notifications for appointment reminders (B-61 shipped email only)

- status: in-progress
- prd: push-notifications
- owner: prd/push-notifications
- commit:

- 2026-11-21 (Robert Bo Davis): Code review 2026-11-21, from a reviewer's reading, not re-verified by the backlog session. No match for pushManager or web-push in the code.
- 2026-11-21 (plan/calendars-2): Moved from calendars-2 to calendars-3 by the calendars-2 planner (2026-11-21): three or four slices alone, with a dependency and vendor question for its own planner.
- 2026-11-23 (plan/calendars-3): calendars-3 planned (2026-11-23): four slices, held after two skeptic send-backs; the user approved web-push 4.0.0, time-only push text, and landing it held (asks a136, a137, a138).
- 2026-11-26 (prd/calendars-3): 2026-11-26: held by the user: do Capacitor first, then push for web and mobile in one go; not needed for launch. calendars-3 is web push only. Saved work: slice/calendars-3/1 WIP 752efdde (unchecked), slice/calendars-3/4 fa23c912 (policy text, checked, unmerged).

### B-378 · chore · File the translations PRD's promised follow-ups: Spanish quick entry, language-aware search, a human review of the Spanish; and note 48 hard-coded 'en-US' formatters and English messages in schemas and the errors catalogue

- status: triaged
- prd: i18n
- owner:
- commit:

- 2026-11-21 (Robert Bo Davis): Code review 2026-11-21, from a reviewer's reading, not re-verified by the backlog session. plans/i18n-prd.md says these are 'filed as follow-up backlog items'; none was. i18n-plan.md:324.

### B-561 · feature · Shared demo site: demo.caretook.com with a fictional care group, generic logins and a nightly reset, to link from invites

- status: triaged
- prd: demo-site
- owner:
- commit:

- 2026-11-22 (Robert Bo Davis): User's design 2026-11-22. Separate environment (own Vercel, Neon, PowerSync, secrets); never in production because the seed guard forbids fictional data beside real data. One shared non-owner caretaker login, optional viewer login; no public sign-up; password rotatable. Permanent banner: everyone sees entries, no real information, erased nightly. Server-side blocks: email, invites, Google Calendar, connectors, calendar feeds, export, and changes to the demo login's password, email, sessions or account. Own reset, not resetStaging: that keeps non-example accounts and makes them owners of every seeded group. Nightly and manual reset, dates relative to today, noindex, test a device returning with offline edits after a reset. Mail needs a hard off switch, not an empty allowlist. Later if public: a throwaway group per visitor.

### B-562 · change · Notice before a material change to the legal pages: the privacy policy promises notice and consent where required, and nothing does this yet

- status: triaged
- prd: data-rights-3
- owner:
- commit:

- 2026-11-22 (plan/onboarding): From the onboarding skeptic (2026-11-22). onboarding records versions but builds no re-ask, by the user's answer on existing accounts; this needs a decision before the legal text changes materially.
- 2026-11-22 (Robert Bo Davis): Triage: data-rights, beside B-358 (what the legal drafts may promise); it is a consent and notice duty to users. Needs a decision before the legal text changes materially.
- 2026-11-25 (plan/data-rights): plan/data-rights (2026-11-25): moved to the follow-on data-rights-2 to keep data-rights at six slices; data-rights builds scrub-on-delete, hand-over, group and account deletion and kept consent evidence (plans/data-rights-prd.md, Out of scope). data-rights-2 also adds the retention sweep and removing Caretook's Google calendar on delete.
- 2026-11-28 (plan/data-rights-2): plan/data-rights-2 (2026-11-28): moved to data-rights-3 (B-356 by the user's answer a444; the rest to keep data-rights-2 small). data-rights-2 builds self-service account deletion (accountDeletionService.deleteAccount, reusable by staff with a reason) and export. For B-356: staff delete with an optional 'also their records' that soft-deletes through the services (a443). Also for data-rights-3: the retention sweep (evidence, tombstones, email suppression rows of a deleted address: ask as compliance), removing Caretook's Google calendar on delete, and a fresh-session check before account deletion.

### B-564 · change · App-store prerequisites for the Capacitor apps

- status: triaged
- prd: hosting
- owner:
- commit:

- 2026-11-22 (plan/onboarding): Split from B-360's review note (2026-11-22); out of scope for onboarding.
- 2026-11-22 (Robert Bo Davis): Triage: hosting, the nearest launch topic. No Capacitor topic exists yet; move it there when one does.

### B-565 · feature · Ownership transfer: a last owner can hand a care group to another member

- status: triaged
- prd: data-rights-2
- owner:
- commit:

- 2026-11-22 (plan/onboarding): Split from B-360's review note (2026-11-22): careGroupMemberService says the last owner must hand over ownership first, and no flow does. Related to the open question on a last owner deleting their account.
- 2026-11-22 (Robert Bo Davis): Triage: data-rights, because it decides what account deletion does for a last owner (the open question in AGENTS.md).
- 2026-11-25 (plan/data-rights): plan/data-rights (2026-11-25): planned in plans/data-rights-plan.md. User answered (a238-a240, as recommended): scrub at once, names too, already-deleted rows included; a last owner hands over or deletes first; consent evidence kept with bare ids until a retention period.
- 2026-11-25 (plan/data-rights): plan/data-rights (2026-11-25): moved to data-rights-2 with account deletion, after the plan skeptic (s49) found data-rights too big; the user's answer (a239) needs it: a last owner hands over or deletes the group before deleting their account.
- 2026-11-28 (plan/data-rights-2): plan/data-rights-2 (2026-11-28): planned in plans/data-rights-2-plan.md (5 slices). a443 (as recommended): a deleted account's records in shared groups stay as Former member; staff delete them on request (data-rights-3). B-565: no new control, the role menu is the hand-over (slice 1 pins it).

### B-665 · change · Remove the standalone Invite someone notice from the Timeline; inviting lives in the onboarding setup steps

- status: triaged
- prd: onboarding-3
- owner:
- commit:

- 2026-11-23 (Robert Bo Davis): From the user, 2026-11-23: the 'invite someone' notice at the top of the Timeline should move out of the page and into the onboarding flow. Today the setup card (GettingStartedCard.tsx) already has an 'Invite someone to help' step for owners and admins, but line 137-138 falls back to InviteSomeoneCard after setup is dismissed or its 14 days end, so the notice comes back. Fix: drop the fallback and delete InviteSomeoneCard. Update what relies on data-invite-card: newGroup.browser.test.tsx, gettingStarted.browser.test.tsx, scripts/browser-checks/first-sync.spec.mjs, invites.spec.mjs. Note: the setup card itself still shows on the Timeline; moving it elsewhere would be a separate decision.
- 2026-11-23 (Robert Bo Davis): User decision, 2026-11-23 (testing on dev): replaces the fix above. Don't just delete the notice: move the Invite someone prompt into a toast, so no card sits on the Timeline. It belongs in the second onboarding PRD the user is about to triage; prd stays fixes-ui until that topic exists. Reuse the ui Toast (AddedMedicationToast.tsx is the pattern: timed, clears on navigation, one action). Same audience as today: an owner or admin who is the group's only member, after the setup card is dismissed or its 14 days end. Still open: what triggers the toast and how often it may return, so it doesn't appear on every Timeline visit. InviteSomeoneCard and the data-invite-card tests still need updating.
- 2026-11-23 (Robert Bo Davis): User decision, 2026-11-23: folded into B-670 (onboarding pages). Delete InviteSomeoneCard and its Timeline fallback; inviting becomes a step in the flow and the one 'Want help onboarding?' toast covers it. No separate invite toast. This replaces the earlier toast note.
- 2026-11-23 (Robert Bo Davis): User decision, 2026-11-23: replaces the earlier fold-in note. Delete InviteSomeoneCard and its Timeline fallback, and make inviting a toast nudge for the group's creator, not a page step in B-670. Its action opens group settings, members. Stops once the group has another member. Timing is decided in B-670.
- 2026-11-23 (Robert Bo Davis): User report 2026-11-23, no separate bug because the new onboarding replaces it: the current Invite someone onboarding item takes the user to their profile but does not open the invite-by-email form. When B-665 builds the invite toast nudge, its action must land on the invite form already open, not just the page.
- 2026-11-25 (plan/onboarding-2): Planned in onboarding-2 (2026-11-25): the invite nudge (slice 4) opens Members with ?invite=1, which opens the invite sheet (slice 3); InviteSomeoneCard and the setup card leave the Timeline in slice 6.
- 2026-11-25 (plan/onboarding-2): Moved to onboarding-3 (2026-11-25, the user's answer a245: keep onboarding-2 at six slices, invite nudge to onboarding-3). All of B-665 goes: the invite nudge (appended to onboarding-2's nudge scheduler), Members ?invite=1 opening the invite sheet, and deleting InviteSomeoneCard. Until then onboarding-2 keeps InviteSomeoneCard for a lone manager.

### B-750 · bug · Second-zone failures past the filing cap: test files that fail in America/New_York beyond the release tier's 10 filings

- status: triaged
- prd: fixes-tooling
- owner:
- commit:

- 2026-11-24 (prd/test-health-2): Standing umbrella for release.mjs ZONE_OVERFLOW_ITEM (moved off B-372 by test-health-2 slice 6). Each overflow note lists the extra files; split each into its own fixes-bug item when triaged.
- 2026-11-27 (Robert Bo Davis): Parked 2026-11-27 by the backlog sweep (standing order): not runnable, so fixes-bug kept restarting idle. B-750 waits for overflow notes naming files; B-752 waits for a recurrence named by B-753's watchdog. Move back to fixes-bug when there is something to act on.

### B-752 · bug · timelineJump.browser.test.tsx can hang a components shard in CI

- status: triaged
- prd: fixes-tooling
- owner: prd/fixes-bug
- commit:

- 2026-11-24 (Robert Bo Davis): CI full run 45407562750 (prd/symptom-catalog, cbb5b074): components-2 printed its last line from this file at 13:55:18 (test 3, 'a fresh load of the URL scrolls...'), every other file in the shard finished by 13:58:05, then nothing until the job was cancelled at 14:10. It's the only one of the 187 component test files that never reported. No test timeout fired, so suspect a step that leaves the runner's page: the later tests use Back and history (tests 8-10). The rerun on the same commit (45411480362) passed. Fix the hang, don't rerun past it.
- 2026-11-24 (Robert Bo Davis): Triage: kept in fixes-bug (a CI hang in the timeline jump browser test).
- 2026-11-25 (slice/fixes-bug/68): Slice 68 (fixes-bug): no cause found in the file, no change made. CI log of job 138492364178: each test logs PowerSync's 'Multiple tab support' warning as its database opens; test 3 opened at 13:55:18.21, test 4 never did, so the stop is in test 3 or its afterEach, not the Back/history tests 8-10. Every await in test 3 and in openTimeline/settle/closeDevices is under Vitest's browser-side test or hook timer (15 s / its hook timeout), and the harness routes through createRoutesStub (a memory router), so Back never touches the runner's history and nothing in the file or the timeline screen navigates the frame (no location.* in the screen; entry.client's staleChunk isn't loaded). A timer that never fires means the tab's main thread stopped (a sync or microtask-only loop, or wa-sqlite on the main thread, useWebWorker:false) or the tester frame was lost; Chrome answers Vitest 5's websocket heartbeat from the network stack, so neither is detected. Not reproduced: 8 repeats of the whole file in both zone projects and 15 of test 3 alone all passed. No in-page timeout can catch this; the node-side watchdog of B-753 is what would fail it with its name. Only hang of its kind in the last 200 CI runs (the other two cancelled components runs were cancelled by hand at 6 min).
- 2026-11-25 (prd/fixes-bug): fixes-bug slice 68 (2026-11-25): no fix; the hang is in test 3 or its teardown (not the Back tests), not reproducible (file x8 both zones, test 3 x15). An in-page timeout can't catch a frozen page; wait for B-753's Node-side watchdog to name it if it recurs. Kept open, back to triaged.
- 2026-11-27 (Robert Bo Davis): Parked 2026-11-27 by the backlog sweep (standing order): not runnable, so fixes-bug kept restarting idle. B-750 waits for overflow notes naming files; B-752 waits for a recurrence named by B-753's watchdog. Move back to fixes-bug when there is something to act on.

### B-759 · feature · Install-the-app tip on mobile browsers: a step in onboarding, then a dismissable tip at sign-in until installed or 'never show again'

- status: triaged
- prd: onboarding-3
- owner:
- commit:

- 2026-11-24 (Robert Bo Davis): From the user (2026-11-24). Show only in a mobile browser that isn't already running the installed app (display-mode: standalone / navigator.standalone). (1) Onboarding: when the setup flow runs on a mobile device, one step explains installing Caretook to the home screen. (2) Sign-in: each time the user signs in from a mobile browser that isn't the installed app, a dismissable tip. Dismiss means it comes back at the next sign-in; 'Never show me again' stops it for good (store it per user, e.g. in user preferences, so it holds across devices). Android: the button triggers the browser's install prompt (beforeinstallprompt). iOS can't be triggered: show the Share, Add to Home Screen steps. Why: the app is already installable (B-360: site.webmanifest, standalone, service worker) but nothing tells people; installing also protects the offline copy from iOS clearing storage of sites unused for about a week. Toast/tip may use B-669 the shared toast system.
- 2026-11-25 (plan/onboarding-2): Moved to onboarding-3 by the onboarding-2 planner (2026-11-25): onboarding-2 is at six slices. Its install step joins onboarding-2's setup pages (routes/app/groups/setup/) and the sign-in tip can use the two-action toast slice 4 adds.

### B-791 · bug · CI flake: apps/web/app/routes/app/groups/profile/emergency.browser.test.tsx: the owner's sheet builds the list: a membe…

- status: staging
- prd: fixes-tooling
- owner: prd/fixes-tooling
- commit: 16f46082e

- 2026-11-24 (Robert Bo Davis): [ci-key c4d6cc19d31a] Flaked (passed on its rerun); found by 65529f69 in https://github.com/caretook/caretook.com/actions/runs/45501768335.
- 2026-11-24 (prd/fixes-ui): fixes-ui orchestrator 2026-11-24: in quarantine it passed on CI run 45539558339 (14363355) and failed on 45542165290 (b951e50b), both after fixes-ui slice 71 (B-801) renamed EmergencyForm's labels (an outside contact's Name and Phone now required, label text 'Name*'). Check the failure isn't that rename before calling it the old flake.
- 2026-11-28 (prd/fixes-tooling): 2026-11-28: failed again in quarantine on fixes-tooling's full run 46174655374 (517e978c). Waits on data-rights (profile routes are its hot files).
- 2026-11-29 (slice/fixes-tooling/119): slice 119: cause shown. The Save refusal is a fetcher result (not an input event), so React commits aria-invalid a task before the passive effect that focuses the field; the test read focus synchronously in that gap (CI: expected '' to be 'phone', line 134; a probe saw <body> focused when aria-invalid landed). Not the B-801 label rename (the test locates by data-outside-field). Fix: await expect.poll(focusedName). Quarantine line removed from scripts/ci/quarantine.txt. 20/20 locally for this test (35ca84890).

### B-795 · chore · Clean Caretook's history of the orchestration tooling and its bloat

- status: triaged
- prd:
- owner:
- commit:

- 2026-11-24 (plan/orchestration-split): Filed 2026-11-24 from the orchestration-split planning: after the move (plans/orchestration-split-move.md). Rewrites a public repo's history and force-pushes dev, staging and main: only on the user's word, after Risa holds the history (git filter-repo).
- 2026-11-27 (Robert Bo Davis): risa-next moved to Risa with B-543 (2026-11-27); this item is Caretook's, so it waits with no topic until the user picks one.

### B-831 · feature · Inactive group scrub: a care group with no member sign-in for X days gets a cycle of reminder emails, then its data is scrubbed automatically

- status: triaged
- prd: data-rights-3
- owner:
- commit:

- 2026-11-25 (Robert Bo Davis): User request 2026-11-25: a group none of whose members has signed in for the last X days starts a cycle of reminder emails, then an automatic data scrub of that group. Joins the data rights PRD (user's choice); plan after the Sat 2026-11-28 reset. Open for planning: X and the reminder schedule; who is emailed (owners, all members); what counts as activity (sign-in only, or sync and connector use); what a sign-in or reply does to the cycle; what is scrubbed (the group's rows, files, live notes, sync buckets, backups) and whether the group shell or accounts remain; audit trail; the cron (calendars' sweep pattern); staff override; and the promise in the privacy policy (B-358).
- 2026-11-25 (plan/data-rights): plan/data-rights (2026-11-25): moved to the follow-on data-rights-2 to keep data-rights at six slices; data-rights builds scrub-on-delete, hand-over, group and account deletion and kept consent evidence (plans/data-rights-prd.md, Out of scope). data-rights-2 also adds the retention sweep and removing Caretook's Google calendar on delete.
- 2026-11-28 (plan/data-rights-2): plan/data-rights-2 (2026-11-28): moved to data-rights-3 (B-356 by the user's answer a444; the rest to keep data-rights-2 small). data-rights-2 builds self-service account deletion (accountDeletionService.deleteAccount, reusable by staff with a reason) and export. For B-356: staff delete with an optional 'also their records' that soft-deletes through the services (a443). Also for data-rights-3: the retention sweep (evidence, tombstones, email suppression rows of a deleted address: ask as compliance), removing Caretook's Google calendar on delete, and a fresh-session check before account deletion.

### B-853 · chore · Connect ChatGPT (Developer mode) and Claude to a care group by hand on staging before the marketing link is shared

- status: triaged
- prd: marketing
- owner:
- commit:

- 2026-11-25 (prd/marketing-2): From the marketing-2 landing (2026-11-25, the user's word): features and the FAQ say you can connect your own Claude or ChatGPT; docs/domain/connectors.md and ops/runbook.md still list the by-hand connect as not done, and connectGuide.ts says ChatGPT needs Developer mode under Advanced settings on the web. Check on staging; narrow the ChatGPT wording if it doesn't hold.

### B-854 · chore · Confirm Google OAuth verification before the marketing link is shared (Google Calendar connect works only for test users until then)

- status: triaged
- prd: marketing
- owner:
- commit:

- 2026-11-25 (prd/marketing-2): From the marketing-2 landing (2026-11-25, the user's word): /features says 'or connect Google Calendar'; ops/runbook.md says until Google verifies the app, only added test users can connect. Check the production OAuth app's status on staging and production; drop the mention if it isn't verified when the link goes out.

### B-858 · feature · Connect your AI assistant setup nudge: the last onboarding toast, opening group settings Assistants

- status: triaged
- prd: onboarding-3
- owner:
- commit:

- 2026-11-25 (plan/onboarding-2): Split from B-670 by the onboarding-2 planner (2026-11-25) to keep onboarding-2 at six slices. From B-670: the last nudge after help, first entry and invite; same rules (one at a time, login plus hourly, Don't ask again moves on after the small wait); action opens appUrls.groupSettings(id, 'assistants'); only points there (switch off by default, /connect consent unchanged). Done = this member has a live grant for the group; connector_grant isn't synced, so read it online (connector.listMine exists) and skip the nudge when unknown (offline). Show only while the creator is still owner. Builds on onboarding-2's nudge scheduler (append to its list) and two-action toast.

### B-863 · chore · CI's unit shards balance by file count: widen shards.mjs's SHARD_JOB to the unit-N jobs and refresh component-durations.json from a unit run (predicted 344/288 s of file time against 316/316 balanced)

- status: triaged
- prd: fixes-tooling
- owner:
- commit:

- 2026-11-26 (prd/test-time-gates): From test-time-gates slice 6's fix (run 45760087788: unit-1 138 s, unit-2 123 s).
- 2026-11-26 (Robert Bo Davis): Risa tooling: held with fixes-tooling for the work account (the user, 2026-11-26)

### B-896 · feature · Quick entry cheat sheet and vocabulary pages, linked from quick entry (and onboarding), so people learn everything it understands without guessing; just before launch

- status: triaged
- prd: quick-entry-4
- owner:
- commit:

- 2026-11-26 (Robert Bo Davis): User's word 2026-11-26: two pages, an 'ez entry cheatsheet' (examples by kind: vitals, symptoms, doses, notes, events, passes, todos; times, units, several at once) and an 'ez entry vocabulary' (the words and units it knows). Link from quick entry itself and somewhere sensible (help, onboarding). Build from the parser's own tables (schema/quickEntry.ts) or test them against it, so the pages can't drift. Timing: just before launch, once the parser settles. Triage: onboarding-3 (held), with the other learn-the-app nudges.
- 2026-11-28 (Robert Bo Davis): Moved to hosting, the held pre-launch topic, on the user's word (2026-11-28): the cheat sheet comes just before launch.
- 2026-11-28 (Robert Bo Davis): 2026-11-28: moved to quick-entry-3 as its 'what can I say' help command plus the cheat sheet (user picked help into the quick entry plan).
- 2026-11-28 (plan/quick-entry-3): 2026-11-28: moved to quick-entry-4's last slice (skeptic: help should list every command, so it lands after them). Keep: linked from the box and onboarding; built from and tested against the parser's tables (kinds, units, vocabulary, pages, commands).

### B-901 · plan · Onboarding plan for invited users, based on their user type (we already have one for care group…

- status: triaged
- prd: onboarding-3
- owner:
- commit:

- 2026-11-26 (Robert Bo Davis): From the inbox: Onboarding plan for invited users, based on their user type (we already have one for care group creators)
- 2026-11-26 (Robert Bo Davis): Triage: onboarding for invited members by user type; beside the other onboarding-3 items (held)

### B-907 · change · Tests: drop assertions that pin fixed UI copy word for word

- status: triaged
- prd: fixes-tooling
- owner:
- commit:

- 2026-11-26 (Robert Bo Davis): About 50 app test files assert exact wording. Keep the ones testing text the code builds (dose counts, repeat labels, dates) and legally versioned text (waitlist consent). Replace plain fixed-label pins with role/structure checks. User's word 2026-11-26: copy changes shouldn't mean editing tests.
- 2026-11-27 (Robert Bo Davis): Triaged 2026-11-27: test-only change, fixes-tooling (the no-word-for-word-copy rule; legal consent text excepted)
- 2026-11-29 (prd/fixes-tooling): 2026-11-29: split into B-1111..B-1115 (wave 18, slices 121-125); B-907 stays for the medications/medication tests, after med-intervals.
- 2026-11-29 (prd/fixes-tooling): 2026-11-29: also left for later: app/groups/booklet/ and app/groups/periods/ tests (named by no wave-18 slice).

### B-918 · feature · Printed care booklet: the profile (allergies, conditions) as the front page, then the medication list, weekly sheet and other sheets; print all of it or only the pages that changed

- status: staging
- prd: care-booklet
- owner: prd/care-booklet
- commit: 6dd4c101e

- 2026-11-26 (Robert Bo Davis): User 2026-11-26: likely direction for printing. Front page from the profile carries allergies and conditions (so they leave the weekly sheet, B-916). Print the whole booklet or single updated pages. Not yet a registry row: no PRD until the user asks.
- 2026-11-28 (Robert Bo Davis): User 2026-11-28 (inline triage): pages in order: the patient profile front page (allergies, conditions), medication list, weekly medication sheet, emergency sheet, and a providers list (a new sheet). 'Only the pages that changed' means a checklist of booklet pages picked by hand; nothing tracks what was printed. B-919 guide pages split to care-booklet-2.
- 2026-11-28 (Robert Bo Davis): User 2026-11-28: the booklet also takes a printed todo sheet (B-1024) and a schedule sheet (B-1025).
- 2026-11-28 (Robert Bo Davis): User 2026-11-28: the booklet also takes the Timeline sheet (B-1027), as-needed dose log (B-1028), visit notes (B-1029), medication changes (B-1030), care team contacts (B-1031), daily routine and preferences (B-1032) and a cover page (B-1033).
- 2026-11-28 (plan/care-booklet): Planned in plans/care-booklet-prd.md and -plan.md (7 slices: the booklet frame, front page, existing sheets, providers list, contacts, todo sheet). Skeptics s106 (send-back, slice 1 split), s107 (go).

### B-919 · feature · Printed medication guide page for each medication, as booklet pages

- status: triaged
- prd: care-booklet-2
- owner:
- commit:

- 2026-11-26 (Robert Bo Davis): User 2026-11-26: WAY off; after the care booklet. Needs a source for guide content (vendor or member-written) and a look at what we may print.
- 2026-11-28 (Robert Bo Davis): Split to care-booklet-2 (held, after care-booklet) on the user's word 2026-11-28, so the booklet runs without it.

### B-921 · bug · CI flake: apps/web/app/routes/app/groups/timeline/timelineTags.browser.test.tsx: tagging an entry a writer applies, rem…

- status: staging
- prd: fixes-tooling
- owner:
- commit: 2bb324379

- 2026-11-26 (Robert Bo Davis): [ci-key 6efb926e1a4d] Flaked (passed on its rerun); found by prd/orchestration-split-3. First failure: AssertionError: expected '+1' to be null at http://127.0.0.1:36287/home/runner/work/caretook.com/caretook.com/apps/web/app/routes/app/groups/timeline/timelineTags.browser.test.tsx?import&browserv=1812567600000:129:25 at async http://127.0.0.1:36287/node_modules/.vite/vitest/58cf8ec96f1f9266cf3c45bffb8a3488ce3393e3/deps/plugins.DPQHVT0p-BV8Vq--D.js?v=b6978a4e:5247:20
- 2026-11-27 (prd/tags-2): tags-2 slice 6 (e314f75b) renamed the quarantined test and made every '+N' check poll; passed alone with CARETOOK_QUARANTINE=run. Candidate to close once quarantine runs show it steady.
- 2026-11-29 (slice/fixes-tooling/115): slice 115: a different cause, already fixed: the old test's 'Off again' step asserted +N right after a chips poll that passed at once (chips unchanged), before the write landed; e314f75b's polls fixed that, and the current test has no such step. Its renamed test passed 20/20 in quarantine mode; closable.
- 2026-11-29 (prd/fixes-tooling): 2026-11-29 fixes-tooling slice 115: a different cause from B-1097, already fixed by e314f75b (polls replaced one-shot reads); the renamed test passed 20/20 with CARETOOK_QUARANTINE=run. Closed with wave 17.

### B-938 · feature · Interval schedules for medications and Med times: every N hours, changed often (hospice: PRN, then every 6 h, 4 h, 3 h), each next dose due from the last due time or from when it was given

- status: in-progress
- prd: med-intervals
- owner: prd/med-intervals
- commit:

- 2026-11-26 (Robert Bo Davis): From the user 2026-11-26: on hospice, Med time groups and their frequency change quickly and often (PRN -> every 6 h -> every 4 h -> every 3 h), while some single meds stay every 12 h. Like a repeating todo, each next one is made when the last is due or given (the user picks which when setting the timing), not laid out ahead. Today (docs/domain/medications.md): a schedule is fixed daily clock slots (1-8, or a Med time) or as needed; Med times are named clock times; dueDoses computes due slots from scheduleHistory (nothing is pre-created), and schedule edits already write change entries. Gap: no every-N-hours rule, no anchor to the last given dose, no interval on a Med time; changing frequency must be a quick one-step edit with history kept. Planner questions: interval on the Med time vs on each med, the first dose's anchor, overdue and the weekly print sheet for interval meds, the Today card and Given all, the connector's add_medication (B-761). New topic med-intervals.
- 2026-11-27 (plan/med-intervals): Planned in plans/med-intervals-prd.md and -plan.md (7 slices: per-medication interval schedules). Interval Med times and as-needed Med times split to med-intervals-2 (B-981). Topic held after two plan send-backs (s78, s79), pending the user (ask a335).
- 2026-11-27 (plan/med-intervals): User (ask a335): keep the plan out until they have read it. Unlanded on branch plan/med-intervals (worktree .loops/plan-med-intervals), topic flagged hold.
- 2026-11-27 (plan/med-intervals): User read the plan (2026-11-27): intervals 1-24 hours, everything else good. Landed in dev as 5374aef58, topic still flagged hold.
- 2026-11-27 (Robert Bo Davis): User 2026-11-27: hold released, keeps its place in the order.

### B-954 · bug · Browser checks and prd serve run on a stack whose applied migrations are behind the repo's, so a missing column fails a check far from its cause

- status: triaged
- prd: fixes-tooling
- owner:
- commit:

- 2026-11-27 (prd/fixes-bug): From fixes-bug slice 75 (B-951), 2026-11-27: the roundtrip tags failure was a stack without migration 0048 (tag.color) after a dev sync with no datastore:reset; every tag upload failed sync:failed and the server held 0:0. Wanted: pnpm prd browser (and prd serve) refuse, or warn, when the stack's applied migrations are behind packages/data's, naming pnpm datastore:reset.
- 2026-11-27 (prd/fixes-bug): Hit again 2026-11-27 on fixes-bug's own stack (loop1) at wave 17's browser checks: roundtrip failed with uploads waiting:2 on both devices; pnpm datastore:reset made it pass.
- 2026-11-28 (prd/fixes-tooling): Hit again 2026-11-28 (fixes-tooling wave 12): after risa sync merged free-limits' user.group_limit, serve --restart kept the old schema; sign-in 500'd (column group_limit does not exist) and both browser checks failed at sign-in; pnpm datastore:migrate fixed it.
- 2026-11-28 (prd/fixes-tooling): 2026-11-28 (prd/fixes-tooling wave 14): same family: a dev merge into a running PRD worktree rewrote powersync/sync-config.yaml (tag.color, 46b45b175) but the stack's PowerSync kept the old sync rules for ~2 h, so roundtrip failed at 'tag's 7 streamed columns' (color → null) even after datastore:migrate; docker restart of that worktree's powersync container fixed it. risa sync / serve --restart should restart PowerSync when powersync/ changed.

### B-965 · change · Group the tiny shared app helper chunks on the first /app load

- status: ready
- prd: fixes-perf
- owner: prd/fixes-perf
- commit: 3ae86f548

- 2026-11-27 (slice/fixes-perf/11): From fixes-perf slice 11 (B-960): after the icons group, the first /app load still fetches ~74 shared app chunks under 2 KB (lib/, components/, packages/data schema helpers) plus ~22 tiny React Router route-chunk stubs. A plain codeSplitting group over app code doesn't work: a group takes its modules' dependencies (includeDependenciesRecursively), so an entriesAware group with a merge threshold dragged rrule and yjs into the /app shell and blew the entry to 209 KB gz. includeDependenciesRecursively: false needs preserveEntrySignatures 'allow-extension' or false, which React Router's client build overrides to 'exports-only' (INVALID_OPTION). Options: a Vite plugin hook setting preserveEntrySignatures for the client build (check React Router's route exports still hold) with strictExecutionOrder, or Rolldown's experimentalInlineCommonChunks (experimental). Measure with the slice-11 bench (HTTP/1.1 is where it pays).
- 2026-11-27 (prd/fixes-perf): Wave 3 (2026-11-27): written as fixes-perf slice 14 but not started: disk 5 GB free, under Risa's 10 GB stack line. Runs next wave as slice 14 (already in the plan) once there is space.
- 2026-11-29 (slice/fixes-perf/14): Slice 14 (c23c8d15): app-helpers + landing-helpers groups (includeDependenciesRecursively false; a plugin sets preserveEntrySignatures allow-extension for the client build; no strictExecutionOrder). First /app timeline load 142 -> 133 JS files (static), 121 -> 112 requests; shaped HTTP/1.1 (1.6 Mbps/750 kbps/150 ms, web origin only) first row median 10.54 -> 10.05 s interleaved. Tried and dropped: strictExecutionOrder (+~45 KB gz on that load), experimentalInlineCommonChunks (needs preserveEntrySignatures false, which strips route modules' exports), helpers whose imports only the shell loads (85 files, but the app breaks after sign-in without strict order, and yjs reaches the shell with it). The rest of the small chunks import code outside startup (lib/sync, schema, ...) or are shared with public pages.

### B-972 · feature · Tags tab on the planner: a unified view listing all tags and the items tagged with each

- status: staging
- prd: tags-4
- owner: prd/tags-4
- commit: af5846588

- 2026-11-27 (prd/fixes-ui): From the inbox: Has the common search/filter bar. Where possible, uses the shared component to display items in the list. Has condensed and full views, defaulting to condensed.
- 2026-11-28 (plan/tags-4): tags-4 planned: a Planner Tags tab (all tags A to Z, each tag's items in search's rows, the shared bar, Condensed/Full saved per user); six slices

### B-977 · feature · Human deploy path run from GitHub: a workflow_dispatch 'Deploy to staging' (cut a release candidate from dev, run the candidate tier, promote on green) and 'Deploy to production' (staging to main PR, release gate, merge), today only the local risa ci candidate cut / promote and pnpm prd ci release

- status: triaged
- prd: fixes-tooling
- owner:
- commit:

### B-981 · feature · Interval Med times: a Med time every N hours (from due or given) so a group's frequency changes in one edit, and as-needed Med times (B-938 part 2)

- status: triaged
- prd: med-intervals-2
- owner:
- commit:

- 2026-11-27 (plan/med-intervals): Split from B-938 by the med-intervals planner (2026-11-27): med-intervals builds the shared interval rule, intervalSlots engine and per-medication intervals; this adds the rule to medication_pass (a migration, a synced column, the device schema and sync-config), a passTimingChanged change entry, round anchoring for from-given Med times (round ids per instance), the Med time form, and as-needed Med times (skeptic a334 deferred them here). Plan it after med-intervals lands.

### B-995 · change · RemindMeSheet in components/entry imports reminderChoices from the settings calendar route; move reminderChoices into lib/calendars

- status: staging
- prd: fixes-nit
- owner: prd/fixes-nit
- commit: 208f95311

- 2026-11-27 (prd/fixes-nit): Found by fixes-nit slice 10 (B-950): components/entry/RemindMeSheet.tsx imports ~/routes/app/groups/settings/calendar/reminderChoices, against components.md (shared components never import routes/). Also scripts/project/browser-run.test.mjs names the old TimelineEntryRow path as a sample.
- 2026-11-27 (Robert Bo Davis): Backlog sweep 2026-11-27: waits on code-health (shares settings/calendar/); fixes-nit set after=code-health so it doesn't restart idle. Clear that after once code-health lands.

### B-1001 · chore · todoPage.ts's header comment names the deleted apps/web/app/lib/todos/todoDisplay.ts (now @caretook/data/domain's domain/todos/todoDisplay.ts)

- status: staging
- prd: fixes-nit
- owner: prd/fixes-nit
- commit: 4a8543d6b

- 2026-11-27 (prd/code-health): Found by code-health slice 6: apps/web/app/routes/app/groups/todo/todoPage.ts:6. Comment only.

### B-1013 · feature · Free plan: limit account creation per address, so one person can't make many free accounts to get…

- status: triaged
- prd: free-limits-2
- owner:
- commit:

- 2026-11-28 (Robert Bo Davis): From the inbox: Free plan: limit account creation per address, so one person can't make many free accounts to get past the per-user limits (sign-ups per email domain/alias, IP and device per window) / The user's 'household' limit means accounts per address. Normalize email aliases (plus-addressing, dots for Gmail). Overlaps B-333 (link sign-up unlimited unverified accounts) in account-security.
- 2026-11-28 (plan/free-limits): Moved from free-limits: every part changes packages/auth/src/tickets.ts, account-security's hot file (its slice 2 adds per-IP and per-link limits to link sign-up; slice 7 the IP helper). Planner leanings: a generated, indexed user.email_key column (normalization in SQL: lowercase, strip +tag, Gmail dots and googlemail) so existing rows backfill and every insert path is covered; per-IP windows on all ticket kinds; the device part is an open scope question (a client id is trivially reset).
- 2026-11-28 (plan/free-limits-2): Planned in plans/free-limits-2-prd.md: one account per inbox (generated unique user.email_key), per-IP and per-domain sign-up limits on every ticket kind; device limit left out (ask a484, defaulted). 3 slices.

### B-1014 · feature · Per-user storage quota for document uploads: total bytes per user (and per group) on free, checked…

- status: triaged
- prd: documents
- owner:
- commit:

- 2026-11-28 (Robert Bo Davis): From the inbox: Per-user storage quota for document uploads: total bytes per user (and per group) on free, checked before upload, with usage shown in settings / For B-56 (document uploads, not built yet). Also a per-file size cap. Deletions free their bytes.

### B-1024 · feature · Printed todo sheet, hand-fillable (check off, write in new todos), as a care booklet page

- status: staging
- prd: care-booklet
- owner: prd/care-booklet
- commit: 6dd4c101e

- 2026-11-28 (Robert Bo Davis): User 2026-11-28: todos and schedule get printed sheets that can go in the care booklet (B-918). The todo sheet is hand-fillable, and a connected agent later reads a photo of it (B-1026, like B-917 for the weekly medication sheet), so its marks should be easy for an AI to read.
- 2026-11-28 (plan/care-booklet): Planned in plans/care-booklet-prd.md and -plan.md (7 slices: the booklet frame, front page, existing sheets, providers list, contacts, todo sheet). Skeptics s106 (send-back, slice 1 split), s107 (go).

### B-1025 · feature · Printed schedule sheet (upcoming Events and med times), as a care booklet page

- status: triaged
- prd: care-booklet-3
- owner:
- commit:

- 2026-11-28 (Robert Bo Davis): User 2026-11-28: todos and schedule get printed sheets that can go in the care booklet (B-918). The todo sheet is hand-fillable, and a connected agent later reads a photo of it (B-1026, like B-917 for the weekly medication sheet), so its marks should be easy for an AI to read.
- 2026-11-28 (plan/care-booklet): Cut to care-booklet-3 (after care-booklet) by the care-booklet planner: the PRD stays small. Builds on care-booklet's page contract (one page file per sheet in routes/app/groups/booklet/pages/; order numbers reserved in its PRD). Routine needs new profile fields (a migration); the as-needed log's minimum gap has no field yet.

### B-1026 · feature · Connector: a member's AI reads a photo of a hand-filled printed todo sheet and applies it (ticks done, adds new todos), adding only what isn't already there

- status: triaged
- prd: care-booklet-2
- owner:
- commit:

- 2026-11-28 (Robert Bo Davis): User 2026-11-28: 'eventually processable by a connected agent via photo upload'. Follows B-917 (the same for the weekly medication sheet, connectors-3). Needs B-1024's printed todo sheet first, so care-booklet-2 (held, after care-booklet).

### B-1027 · feature · Printed Timeline sheet, hand-fillable: notes, symptoms (the group's symptom catalog), vitals (pain, temperature, blood pressure, meals, fluids) and shift handoffs by time, as a care booklet page

- status: triaged
- prd: care-booklet-3
- owner:
- commit:

- 2026-11-28 (Robert Bo Davis): User 2026-11-28: the goal is that someone who isn't in Caretook can manage the patient's care from the printed booklet (B-918) with written notes and all the info they need; anything written by hand comes back through a connected agent (B-1034, B-1026). Write-in sheets keep marks easy for an AI to read.
- 2026-11-28 (Robert Bo Davis): User 2026-11-28: one fillable Timeline sheet for notes, symptoms, vitals and handoffs (not separate sheets).
- 2026-11-28 (plan/care-booklet): Cut to care-booklet-3 (after care-booklet) by the care-booklet planner: the PRD stays small. Builds on care-booklet's page contract (one page file per sheet in routes/app/groups/booklet/pages/; order numbers reserved in its PRD). Routine needs new profile fields (a migration); the as-needed log's minimum gap has no field yet.

### B-1028 · feature · Printed as-needed dose log: time given, dose, reason and whether it helped, with each medicine's minimum gap printed, as a care booklet page

- status: triaged
- prd: care-booklet-3
- owner:
- commit:

- 2026-11-28 (Robert Bo Davis): User 2026-11-28: the goal is that someone who isn't in Caretook can manage the patient's care from the printed booklet (B-918) with written notes and all the info they need; anything written by hand comes back through a connected agent (B-1034, B-1026). Write-in sheets keep marks easy for an AI to read.
- 2026-11-28 (Robert Bo Davis): Pairs with med-intervals (B-938 as-needed and interval schedules) for the minimum gap.
- 2026-11-28 (plan/care-booklet): Cut to care-booklet-3 (after care-booklet) by the care-booklet planner: the PRD stays small. Builds on care-booklet's page contract (one page file per sheet in routes/app/groups/booklet/pages/; order numbers reserved in its PRD). Routine needs new profile fields (a migration); the as-needed log's minimum gap has no field yet.

### B-1029 · feature · Printed visit notes sheet per upcoming Event: the visit-prep questions with space for answers, med changes and follow-ups, as a care booklet page

- status: triaged
- prd: care-booklet-3
- owner:
- commit:

- 2026-11-28 (Robert Bo Davis): User 2026-11-28: the goal is that someone who isn't in Caretook can manage the patient's care from the printed booklet (B-918) with written notes and all the info they need; anything written by hand comes back through a connected agent (B-1034, B-1026). Write-in sheets keep marks easy for an AI to read.
- 2026-11-28 (plan/care-booklet): Cut to care-booklet-3 (after care-booklet) by the care-booklet planner: the PRD stays small. Builds on care-booklet's page contract (one page file per sheet in routes/app/groups/booklet/pages/; order numbers reserved in its PRD). Routine needs new profile fields (a migration); the as-needed log's minimum gap has no field yet.

### B-1030 · feature · Printed medication changes sheet: write in a doctor's new, stopped or changed medicine, as a care booklet page

- status: triaged
- prd: care-booklet-3
- owner:
- commit:

- 2026-11-28 (Robert Bo Davis): User 2026-11-28: the goal is that someone who isn't in Caretook can manage the patient's care from the printed booklet (B-918) with written notes and all the info they need; anything written by hand comes back through a connected agent (B-1034, B-1026). Write-in sheets keep marks easy for an AI to read.
- 2026-11-28 (plan/care-booklet): Cut to care-booklet-3 (after care-booklet) by the care-booklet planner: the PRD stays small. Builds on care-booklet's page contract (one page file per sheet in routes/app/groups/booklet/pages/; order numbers reserved in its PRD). Routine needs new profile fields (a migration); the as-needed log's minimum gap has no field yet.

### B-1031 · feature · Printed care team contacts sheet: group members and who to call for what, with after-hours and pharmacy numbers, as a care booklet page

- status: staging
- prd: care-booklet
- owner: prd/care-booklet
- commit: 6dd4c101e

- 2026-11-28 (Robert Bo Davis): User 2026-11-28: the goal is that someone who isn't in Caretook can manage the patient's care from the printed booklet (B-918) with written notes and all the info they need; anything written by hand comes back through a connected agent (B-1034, B-1026). Write-in sheets keep marks easy for an AI to read.
- 2026-11-28 (plan/care-booklet): Planned in plans/care-booklet-prd.md and -plan.md (7 slices: the booklet frame, front page, existing sheets, providers list, contacts, todo sheet). Skeptics s106 (send-back, slice 1 split), s107 (go).

### B-1032 · feature · Printed daily routine and preferences sheet from the profile (meals, mobility, sleep, likes and dislikes), as a care booklet page

- status: triaged
- prd: care-booklet-3
- owner:
- commit:

- 2026-11-28 (Robert Bo Davis): User 2026-11-28: the goal is that someone who isn't in Caretook can manage the patient's care from the printed booklet (B-918) with written notes and all the info they need; anything written by hand comes back through a connected agent (B-1034, B-1026). Write-in sheets keep marks easy for an AI to read.
- 2026-11-28 (Robert Bo Davis): The profile may not hold routine and preference fields yet; the planner checks and adds them if needed.
- 2026-11-28 (plan/care-booklet): Cut to care-booklet-3 (after care-booklet) by the care-booklet planner: the PRD stays small. Builds on care-booklet's page contract (one page file per sheet in routes/app/groups/booklet/pages/; order numbers reserved in its PRD). Routine needs new profile fields (a migration); the as-needed log's minimum gap has no field yet.

### B-1033 · feature · Care booklet cover page: what each sheet is for, how to mark it, and how to photograph it so a connected agent brings it back

- status: triaged
- prd: care-booklet-3
- owner:
- commit:

- 2026-11-28 (Robert Bo Davis): User 2026-11-28: the goal is that someone who isn't in Caretook can manage the patient's care from the printed booklet (B-918) with written notes and all the info they need; anything written by hand comes back through a connected agent (B-1034, B-1026). Write-in sheets keep marks easy for an AI to read.
- 2026-11-28 (plan/care-booklet): Cut to care-booklet-3 (after care-booklet) by the care-booklet planner: the PRD stays small. Builds on care-booklet's page contract (one page file per sheet in routes/app/groups/booklet/pages/; order numbers reserved in its PRD). Routine needs new profile fields (a migration); the as-needed log's minimum gap has no field yet.

### B-1034 · feature · Connector: a member's AI reads photos of the booklet's write-in sheets (Timeline sheet, as-needed dose log, visit notes, medication changes) and applies them, adding only what isn't already there; medication changes wait for a member to confirm

- status: triaged
- prd: care-booklet-2
- owner:
- commit:

- 2026-11-28 (Robert Bo Davis): User 2026-11-28: 'Anything they write by hand should come back to carebook from a connected agent.' Follows B-917 (weekly medication sheet, connectors-3) and B-1026 (todo sheet). Needs the care-booklet sheets first, so care-booklet-2.

### B-1035 · feature · Marketing: the printed care booklet where it fits (features page, home, how-it-works): Caretook is designed for non-technical caregivers who prefer pen and paper, with two-way communication when a connector is used

- status: triaged
- prd: marketing-4
- owner:
- commit:

- 2026-11-28 (Robert Bo Davis): User 2026-11-28: 'need a marketing topic to add info about the booklet feature where appropriate when it is done. Highight that caretook is designed to work with non-technical users who prefer pen and paper... with 2 way communication if a connector is used.' Booklet: B-918 and its sheets; read-back: B-917 (shipped), B-1026, B-1034 (care-booklet-2). Claim only what has shipped; follow the marketing copy rules (no word-for-word copy tests).
- 2026-11-28 (Robert Bo Davis): User 2026-11-28: 'I want to approve/review the updates during planning for the marketing-4'. The planner shows each proposed page change and its draft copy in an ask that waits for the user, and writes the plan only from what the user approves.
- 2026-11-28 (Robert Bo Davis): marketing-4 held 2026-11-28 so the dispatcher doesn't plan it unattended; when care-booklet lands, the backlog session offers to plan it inline with the user reviewing each page change and draft copy.
- 2026-11-28 (Robert Bo Davis): User 2026-11-28: 'take marketing-4 off hold and let dispatch handle it. The planner should ask questions for approval'. Hold lifted; the dispatcher's planner files each proposed page change and its draft copy as an ask for the user's approval and writes the plan only from what is approved.
- 2026-11-29 (plan/marketing-4): Planned 2026-11-29: plans/marketing-4-plan.md, three slices (features, home, FAQ); the user approved each page's copy as drafted (asks a481, a482, a483).

### B-1037 · change · Bring the components tier's first shard under 275 s so the components time gate can be armed

- status: in-progress
- prd: fixes-perf
- owner: prd/fixes-perf
- commit:

- 2026-11-28 (slice/test-time-gates-2/3): From test-time-gates-2 slice 3. After refreshing component-durations.json from run 46164085462, components run 46165126670 (48ac9bc6, green) took 303 s for shard 1's test step (gate: warn, not armed) against 216, 204 and 199 s for shards 2-4. By the table the four shards are even (432 s of files each), but shard 1's files ran 518 s against 344-374 s for the others: its files ran about 20% over the table while the rest ran 13-20% under, the same lean as run 46164085462 (shard 1 302 s). Slowest files in shard 1 (actual s, table s): ui/inScreens 49.7 (50.5), timeline/timelineHeader 37.0 (24), ui/primitives 24.0 (20.5), planner/plannerEvents 21.9 (15.3), timeline/timelineCarePeriods 21.3 (21.8), timeline/timelineJumpPaging 20.3 (14.3), ui/sheetGuard 18.7 (18), timeline/timelineQuickEntrySuggestions 17.9 (12.1). Find why shard 1 runs slower (which files share it, contention among the heavy timeline files), split or speed its slowest files, then arm components in scripts/ci/tiers.json on a run at most 275 s.
- 2026-11-29 (slice/fixes-perf/15): fixes-perf 15: the slow shard rotates by runner pace (each shard slowest in 7-15 of 49 runs; one shard's files all run 0.75-1.23x together), not shard 1 or contention. Table now the median of 15 runs (refresh takes several ids). Reaching 275 s needs ~11% less work per shard (a 5th shard, or trims); gate left unarmed.
- 2026-11-29 (prd/fixes-perf): fixes-perf slice 15 (merged 42395cdc7): shards.mjs refresh takes several runs and writes each file's median; table refreshed from 15 runs. The gate stays unarmed: the slowest shard follows runner pace (0.75x-1.23x), not files; under 275 s needs a 5th shard (ci.yml, tiers.json) or ~11% less work per shard. Left open for that.

### B-1040 · change · Act first, Undo after, app-wide: reversible actions run without a confirm, a longer Undo and a recent actions list to roll back; only irreversible or high-stakes actions still ask

- status: triaged
- prd: undo-first
- owner:
- commit:

- 2026-11-28 (Robert Bo Davis): User 2026-11-28: 'I'd like to eventually move away from "confirmations" and into "default action taken let me know if you want to roll back" so a user can use the site as much as possible hands free.' Chose app-wide.
- 2026-11-28 (plan/quick-entry-3): 2026-11-28: follow-on of quick-entry-3; its PRD's 'The whole plan' section sets this topic's scope and the confirms that go and stay. Plan from it.

### B-1041 · feature · Quick entry undo and fix commands: 'undo', 'undo that', 'change that to …', 'delete that'

- status: triaged
- prd: undo-first
- owner:
- commit:

- 2026-11-28 (Robert Bo Davis): User 2026-11-28: 'The ez entry box is very close to graduation from a "timeline feature" to a "alternative primary interface to the site"... Lets plan "BIG" and then slice into manageable steps'. Planned inline in the backlog session.
- 2026-11-28 (plan/quick-entry-3): 2026-11-28: follow-on of quick-entry-3; its PRD's 'The whole plan' section sets this topic's scope and the confirms that go and stay. Plan from it.

### B-1042 · feature · Quick entry acts on existing things: 'done <todo>', 'skip <pass>', 'tag that <tag>', 'move <event> to <time>'

- status: triaged
- prd: quick-entry-4
- owner:
- commit:

- 2026-11-28 (Robert Bo Davis): User 2026-11-28: 'The ez entry box is very close to graduation from a "timeline feature" to a "alternative primary interface to the site"... Lets plan "BIG" and then slice into manageable steps'. Planned inline in the backlog session.
- 2026-11-28 (plan/quick-entry-3): 2026-11-28: follow-on of quick-entry-3; its PRD's 'The whole plan' section sets this topic's scope and the confirms that go and stay. Plan from it.

### B-1043 · feature · Quick entry find, switch and contact: 'find <text>' opens search, 'switch to <group>', 'call <provider>' opens the dialer

- status: triaged
- prd: quick-entry-find
- owner:
- commit:

- 2026-11-28 (Robert Bo Davis): User 2026-11-28: 'The ez entry box is very close to graduation from a "timeline feature" to a "alternative primary interface to the site"... Lets plan "BIG" and then slice into manageable steps'. Planned inline in the backlog session.
- 2026-11-28 (plan/quick-entry-3): 2026-11-28: moved to quick-entry-find (split after two skeptic send-backs); call needs the matchers' move first. See quick-entry-3 PRD, The whole plan.

### B-1044 · feature · Quick entry 'go to <provider or medication>' by name (after moving the parser's name matchers into the assistant domain)

- status: triaged
- prd: quick-entry-find
- owner:
- commit:

- 2026-11-28 (plan/quick-entry-3): Split from B-1039 on 2026-11-28 (user chose to split quick-entry-3 in two after two skeptic send-backs). Scope and the matchers' move list: quick-entry-3 PRD, The whole plan.

### B-1045 · bug · Inbox handoff (risa rotate --self) didn't work

- status: triaged
- prd: fixes-tooling
- owner:
- commit:

- 2026-11-28 (Robert Bo Davis): From the inbox: risa rotate --self reported 'Opened inbox in a new background iTerm2 tab' but the handoff did not take effect, per the user.
- 2026-11-28 (Robert Bo Davis): A Risa bug (risa rotate --self); passed to the risa backlog session 2026-11-28.
- 2026-11-28 (Robert Bo Davis): Filed in Risa as RISA-1082 (related: RISA-1077). The fix comes with a Risa tag.
- 2026-11-28 (Robert Bo Davis): RISA-1082 (rotate --self reports whether the hand-off took) shipped in Risa v0.2.2 (0a8c02c), 2026-11-28; Caretook gets it once its Risa pin moves to v0.2.2.

### B-1046 · bug · Timeline sometimes renders blank: only the Today header and vitals summary show, the rest of the…

- status: in-progress
- prd: fixes-bug
- owner: prd/fixes-bug
- commit:

- 2026-11-28 (Robert Bo Davis): From the inbox: Timeline sometimes renders blank: only the Today header and vitals summary show, the rest of the screen is empty until the user scrolls, then everything appears (alpha tester, mobile)
- 2026-11-28 (Robert Bo Davis): Timeline paints empty below the header until a scroll; likely the infinite list measuring before layout or data arrives. Screenshot from an alpha tester, 2026-11-28.
- 2026-11-28 (Robert Bo Davis): Second report, same tester, installed PWA: tapping the logo top left led to Today with an empty timeline (no vitals line either); scrolling did NOT fix it this time and the app felt stuck; closing and reopening the PWA fixed it. Points at a stale state or a client navigation that never loads, not only a layout measure.
- 2026-11-28 (Robert Bo Davis): Third report, same tester, Safari (not only the PWA): (1) a filtered timeline with several filter categories at once showed Today's header and nothing else; (2) after closing and reopening Safari, day headers rendered (Today, Yesterday, Thu Nov 26, each with its care-period chip and + button) but every day's entries were empty; a page refresh fixed it. So the day list loads but the entries query returns nothing or never re-renders: suspect the entries query/subscription (filters combined, or the local database not ready on resume) rather than layout. Repro to try: iOS Safari, combine several filter categories; background Safari and resume.
- 2026-11-28 (slice/fixes-bug/96): Slice 96: none of the three data paths reproduces in Chromium component tests (timelineBlank.browser.test.tsx). Lead: WebKit painting content-visibility:auto rows (offscreenRows.ts, B-139, 2026-11-20) once Today's day is settled (after paging, Back, or the logo on a long window); needs a WebKit repro. The no-vitals report looks like the local database on resume (e2e).
- 2026-11-28 (prd/fixes-bug): wave 28 slice 96 (2e7ac9335): 6 component tests, no repro in Chromium. Decided (skeptic s105, for the user's veto): wave 29 slice stops content-visibility: auto on WebKit or the newest days (offscreenRows.ts). Report 2 (empty after logo, reopen fixed it) looks like the local DB not answering after an iOS resume: stays open here.
- 2026-11-28 (prd/fixes-bug): wave 29 slice 99 (e51817358): Today and later days never contained; no content-visibility on WebKit. Stays open for report 2 (empty after logo, reopen fixed it).

### B-1047 · feature · Pull down to refresh in the installed PWA (no browser reload control there; a tester had to close…

- status: staging
- prd: fixes-ui
- owner: prd/fixes-ui
- commit: b29c9b39b

- 2026-11-28 (Robert Bo Davis): From the inbox: Pull down to refresh in the installed PWA (no browser reload control there; a tester had to close and reopen the app to recover a stuck screen, B-1046)
- 2026-11-28 (Robert Bo Davis): Small UI flow addition for the standalone PWA only (display-mode: standalone); must not fight the timeline's infinite scroll or the browser's own pull-to-refresh. Related to B-1046.

### B-1048 · feature · Symptom catalog list: make each symptom's entry count a link to the timeline already filtered to…

- status: staging
- prd: fixes-ui
- owner: prd/fixes-ui
- commit: 4f9dbe973

- 2026-11-28 (Robert Bo Davis): From the inbox: Symptom catalog list: make each symptom's entry count a link to the timeline already filtered to that symptom, so you can find the last time it happened without scrolling; show the link only when it has entries (alpha tester)
- 2026-11-28 (Robert Bo Davis): Timeline filtering already exists (list-filters); this links the count to a filtered-timeline URL. No link at 0 entries (user, 2026-11-28). Reuse the shared filter and link controls; if other catalogs (tags, vitals) show counts, they should link the same way.

### B-1049 · bug · A deleted medication pass's name is scrubbed, so the connector's listMedications shows blank pass names in an old schedule (it reads deleted passes on purpose)

- status: staging
- prd: fixes-bug
- owner: prd/fixes-bug
- commit: 490073328

- 2026-11-28 (prd/data-rights): From data-rights wave 1 (slice 1 fix): packages/api/src/connectors/tools/listMedications.ts reads deleted passes so an old schedule keeps its names; the scrub now clears passName. Decide: keep a deleted pass's name while its medication is live (like the dose carve-out), or label it.
- 2026-11-28 (prd/data-rights): Moved from data-rights at its close: a small wrong-data fix.
- 2026-11-28 (slice/fixes-bug/100): Slice 100: no code change needed; scheduleText already names a scrubbed pass via passLabel/REMOVED_PASS (data-rights slice 1, B-84), and pass deletes plus medicationService move slots off deleted passes. Pinned with an integration test in readTools.int.test.ts.

### B-1050 · change · Finishing a todo's last subtask silently completes the parent and it vanishes from the list;…

- status: triaged
- prd: undo-first
- owner:
- commit:

- 2026-11-28 (Robert Bo Davis): From the inbox: Finishing a todo's last subtask silently completes the parent and it vanishes from the list; instead the action message asks 'Mark <parent> done too?' with Undo there (alpha tester)
- 2026-11-28 (Robert Bo Davis): User 2026-11-28: 'that is one of those "too smart" things that isn't intuitive. ... I'll refine it once the flash messenger is in place (the little popup that tells you what happened and what you can do) to say something like "do you want to mark the main task as complete?" and put the undo there too.' Waits for undo-first's action message (B-1040). Today: todoService.rollUp completes the parent as the system (docs/domain/todos.md, Rollup). Open for the planner to ask: the tester also found a parent with open subtasks can't be ticked (TodoTick disables it) and likes adding already-done things to tick off; whether a parent tick should be allowed (completing its subtasks, with Undo) is the user's call.
- 2026-11-28 (Robert Bo Davis): Builds on B-1052 (todo Undo moves into the shared toast).

### B-1052 · change · Todo tick Undo shows in the page (an inline 'Done: … Undo' line under the list) instead of the…

- status: triaged
- prd: fixes-ui
- owner:
- commit:

- 2026-11-28 (Robert Bo Davis): From the inbox: Todo tick Undo shows in the page (an inline 'Done: … Undo' line under the list) instead of the shared toast overlay; move it to the shared toast like other done actions
- 2026-11-28 (Robert Bo Davis): User 2026-11-28: 'they sould appear in a small overlay'. The shared toast exists (B-669, ui/Toast, toast({ message, undo })) but todo ticks still use their own TodoUndoStatus region (components/todos/TodoUndoStatus.tsx, used in ~10 places: todos, planner, timeline EasyTodos, entry, todo page, linked todos). Replace it with toast(); keep B-192 (several quick ticks: one Undo covering all of them, e.g. 'Done: 3 to-dos · Undo') and the screen-reader announcement. B-1050 (ask before marking the parent done) builds on this.

### B-1053 · bug · A note upload that overlaps a delete can append a note_update after the scrub cleared the document, so the deleted note keeps new content

- status: staging
- prd: fixes-bug
- owner: prd/fixes-bug
- commit: 8d9a348ac

- 2026-11-28 (prd/data-rights): Codex on PR #341 (thread PRRT_kwDOVx-WLM69Gy4E, 0051_scrub_deleted.sql:60): noteDocumentService.appendUpdate checks visibleDocument/mayWriteOwner without locking the owner, so an in-flight append can land after the scrub trigger cleared the document and deleted its updates; the stream replicates it and compaction can write it back. Fix: lock the owner row (FOR SHARE) in appendUpdate and recheck deleted_at under the lock, refusing the append when deleted.
- 2026-11-28 (prd/data-rights): Moved from data-rights at its close: a small wrong-data fix.

### B-1056 · bug · Quick entry on a provider's page: a visit line naming no provider ("saw her yesterday") reads as a note, not the event "saw Dr. Lee yesterday" gives; the fallback event card has no providerIds

- status: staging
- prd: fixes-bug
- owner: prd/fixes-bug
- commit: 19a8a6163

- 2026-11-28 (prd/quick-entry-3): Codex on PR #344 (thread PRRT_kwDOVx-WLM69HDyw, quickEntry.ts:1856): the event eligibility check runs before aboutProvider, so the page provider doesn't count as named. Care needed: slice 3 kept the page provider out of naming on purpose (else every line on a provider's page, e.g. 'refill sent', becomes an event); fix only the visit-verb case and give the fallback event the page provider.
- 2026-11-28 (prd/quick-entry-3): quick-entry-3 finished (PR #344, #345); follow-up moved to fixes-bug for the user's review
- 2026-11-28 (prd/fixes-bug): slice 97 (8c66c1612): visit verbs count the page provider except loose 'had'/'went' (bare); 'went to the store' on a provider's page now reads as an event with that provider: a known edge, file a follow-up if a tester hits it

### B-1058 · bug · Quick entry shortcut: / and Cmd/Ctrl+K open the sheet while a native <dialog> confirm is open (the layer guard matches only [role=dialog], not dialog elements)

- status: staging
- prd: fixes-bug
- owner: prd/fixes-bug
- commit: 19a8a6163

- 2026-11-28 (prd/quick-entry-3): Codex P2 on PR #345 (thread PRRT_kwDOVx-WLM69HOQZ): add 'dialog' to inOtherLayer's selector in useQuickEntryShortcut.ts, with a row in quickEntryShortcut.browser.test.tsx
- 2026-11-28 (prd/quick-entry-3): Codex P2 on PR #345; quick-entry-3 finished, so moved to fixes-bug

### B-1061 · chore · Drop the simple-mode columns (care_group_member.simple_mode, simple_mode_locked, care_group.simple_tiles) and strip the user.preferences simpleMode key, after contract-migrations takes them out of the Drizzle schema

- status: triaged
- prd: contract-migrations-2
- owner:
- commit:

- 2026-11-28 (plan/contract-migrations): B-455 step two (contract-migrations plan). Precondition: contract-migrations on origin/staging. Hand-written custom migration; care_group and care_group_member leave REPLICATION_WHOLE_TABLES.

### B-1062 · chore · Take todo.event_id out of the Drizzle schema, the device schema, todoRules.ts and the test fixtures, after contract-migrations stops every write and sync of it

- status: triaged
- prd: contract-migrations-2
- owner:
- commit:

- 2026-11-28 (plan/contract-migrations): B-625 step two (contract-migrations plan). Precondition: contract-migrations on origin/staging. Plain generate with its DROP replaced by a comment (--custom keeps the old snapshot). Also the releaseEvent comment in apps/web/app/lib/timeline/timeline.sync.ts.
- 2026-11-28 (prd/contract-migrations): apps/web/app/lib/todos/todos.sync.ts still checks eventId as a link on the device (found by contract-migrations slice 2); take it out with the device schema's event_id.
- 2026-11-28 (prd/contract-migrations): apps/web/app/lib/todos/todos.sync.ts still checks eventId as a link on the device (found by contract-migrations slice 2); take it out with the device schema's event_id.

### B-1063 · chore · Drop the todo.event_id column and take todo off REPLICATION_WHOLE_TABLES

- status: triaged
- prd: contract-migrations-3
- owner:
- commit:

- 2026-11-28 (plan/contract-migrations): B-625 step three. Precondition: contract-migrations-2 on origin/staging. Hand-written custom migration.

### B-1064 · change · The group invite, join request and staff group change emails each write out role labels ('an owner', 'a caretaker'…) by hand: one label per role from the role module

- status: staging
- prd: fixes-nit
- owner: prd/fixes-nit
- commit: 32a4961c4

- 2026-11-28 (prd/code-health-4): Follow-up from code-health-4 slice 2 (B-363): the templates' role enums now come from the role module, the prose labels don't.

### B-1065 · bug · CI flake: apps/web/app/routes/app/groups/timeline/todayCard.browser.test.tsx: the Today card's rows every row but vital…

- status: staging
- prd: fixes-tooling
- owner: prd/fixes-tooling
- commit: bf7743058

- 2026-11-28 (Robert Bo Davis): [ci-key 99624022e8e6] Flaked (passed on its rerun); found by prd/fixes-bug. First failure: Error: Cannot find element with locator: getByRole('heading', { name: 'Probe /app/groups/7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1b01/todos?who=everyone' }) ARIA tree: - main: - heading "Timeline" [level=1] - button "Easy mode" - region "Today": - heading "Today" [level=2]: - button "Today" [expanded] - list: - listitem: - text: "Needs attention: Latest vitals: BP 130/85 mmHg" - time: 2d ago - listitem: - text: "Coming up soon:" - link "N…
- 2026-11-29 (slice/fixes-tooling/113): Cause: Playwright checks only the press's hit target; a See all link moving between press and release (rows above still settling) gets no click, userEvent.click resolves, nothing navigates (shown deterministically with a mousedown-time layout shift). Fix: followSeeAll waits for the rows settled (Collapse data-settled, device.settle, stopsMoving), then polls the location before the heading. 20/20 under load. Slice 113, 70585dd1d.

### B-1066 · bug · Deleting a care group leaves a pending joinDeclined email unskipped: its key is joinDeclined:<requestId>:<userId> and it links only to /app, so skipGroupMail misses it

- status: staging
- prd: fixes-bug
- owner: prd/fixes-bug
- commit: 94a0806b9

- 2026-11-28 (prd/data-rights): Codex on PR #353 (careGroupService.ts:145, skipGroupMail). Fix: collect the group's join-request ids before the cascade and match joinDeclined:<id>:% (and any other join-request keys) in the skip. data-rights-2 reuses deleteGroup, so it fits there.
- 2026-11-28 (plan/data-rights-2): plan/data-rights-2 (2026-11-28): moved to fixes-bug (skeptic s109): a one-file fix in careGroupService.skipGroupMail; join mail keys are <kind>:<requestId>:<userId> (packages/api/src/care-groups/joinRequests.ts).

### B-1067 · chore · careGroupService.remove and the Details route compare group roles as strings ('owner'), against care-groups' rule to use isOwnerRole; also the connectors check at careGroupService.ts:102

- status: staging
- prd: fixes-nit
- owner:
- commit: 12652460e

- 2026-11-28 (prd/data-rights): Seen at data-rights wave 3's dev sync: dev added GROUP_ROLE_CAPABILITIES and isOwnerRole; slice 6's ownerOnly check and the Delete card's owner gate use === 'owner', like the older lines beside them.
- 2026-11-28 (prd/fixes-nit): 2026-11-28 (prd/fixes-nit): Already fixed on dev by 12652460e (code-health-5, B-1060): careGroupService.ts:103 and :242 and the Details route use isOwnerRole; no string role compare left outside seeds. Closed with that commit.

### B-1068 · bug · CI flake: apps/web/app/routes/app/groups/timeline/timelineTagEdit.browser.test.tsx: deleting a tag an owner deletes a tag after a dialog naming its records

- status: staging
- prd: fixes-tooling
- owner: prd/fixes-tooling
- commit: bf7743058

- 2026-11-28 (prd/code-health-4): Flaked in components-4 on prd/code-health-4 run 46187226019 (049e799a); the branch didn't touch it; passed on the recheck run 46187839305.
- 2026-11-29 (slice/fixes-tooling/114): Cause: TagEditor's record count read 0 until its live query answered; a Delete pressed first (under load) opened the dialog saying 'no records'. Fixed in the screen: the dialog opens only once the count is known (slice 114, b52016967).

### B-1069 · chore · Recheck the realpath wrapper in pnpm test:tooling once Risa ships RISA-1093

- status: triaged
- prd: fixes-tooling
- owner:
- commit:

- 2026-11-28 (Robert Bo Davis): From the inbox: package.json's test:tooling calls Risa's runner through $(realpath …), a workaround for RISA-1048 (through the node_modules symlink the runner ran nothing and exited 0). v0.2.3 (pinned 2026-11-28) fixes the runner: the plain path ran all 35 files. Kept on the user's word until RISA-1093 (about 20 other Risa entry points with the same symlink no-op) is in a pinned release; then drop the wrapper and trim step 4 of docs/agents/project-config.md (Updating Risa).
- 2026-11-28 (Robert Bo Davis): Triaged to fixes-tooling: a one-line script change plus a doc step. Not runnable until RISA-1093 is in a release Caretook pins; Risa's backlog session was asked to say when.

### B-1070 · change · Marketing meta descriptions say 'care notebook for families' while the hero now says 'A shared care journal'

- status: staging
- prd: fixes-ui
- owner: prd/fixes-ui
- commit: 5a551881f

- 2026-11-28 (prd/marketing-3): From marketing-3 slice 7 (B-855): the user's exact hero descriptor says 'care journal'; home, features, FAQ and About meta descriptions still say 'care notebook for families', and site/meta.test.ts holds that phrase. Needs the user's wording call; a fix edits the four descriptions and that test.

### B-1071 · bug · CI: the build job fails on dev

- status: staging
- prd: fixes-bug
- owner: prd/fixes-bug
- commit: daed7796b

- 2026-11-28 (prd/code-health-4): [ci-key job-build] Fails on dev too (a brake); found by prd/code-health-4 in https://github.com/caretook/caretook.com/actions/runs/46189381963.
- 2026-11-28 (Robert Bo Davis): Blocks every landing (code-health-4 slice 6 waits on it; run 46189953770 on dev 73622ed4: yjs in the app bundle via the noteYjs chunk, app group 488 KB gzip vs a 375 KB ceiling). Fix first in fixes-bug. Suspect to rule out: code-health-4's role-module imports (slice 3, setupRedirect.ts through permissions.ts) reaching domain/live-notes/noteYjs.ts.
- 2026-11-28 (prd/fixes-bug): fixes-bug triage: first failure is prd/code-health-4 run 46189381963 at 14771cece, before fixes-bug wave 29 landed. Likely cause: f89bcae4f (code-health-4 slice 3, B-363) imports isOwnerRole from @caretook/data/permissions in app-shell groupSetup.ts/setupRedirect.ts, pulling the whole PERMISSIONS map (incl. live-notes) into the app chunk. Suggested to code-health-4 to fix on its branch (lean roles import).
- 2026-11-28 (prd/code-health-4): Bisected (first-parent dev, local pnpm build:budget): good f8b7daa59 (app 350693 B gzip), first bad 9741f478a feat(quick-entry-3): quick entry from any group page (wave 1, B-1038, B-1039), which pulls noteYjs/yjs into the app group (488 KB). Not code-health-4: dev before its first landing (ba0a2e715) is already over, and reverting its app files on the tip changes nothing.

### B-1072 · bug · The /connect page and Google Calendar connect and callback carry no rate limit: they read the session in process, so neither the per-session limit nor Better Auth's count them (callLimits.ts lists them unlimited)

- status: triaged
- prd: account-security-3
- owner:
- commit:

- 2026-11-28 (prd/account-security-2): Found by account-security-2 slice 6 (the limits manifest). Proposed for account-security-3; the user reviews.

### B-1073 · chore · The limits manifest's betterAuth.* numbers (copied from Better Auth 1.7.25) and its hand-listed HTTP routes aren't checked against Better Auth or routes.ts, so an upgrade or a new route can drift unnoticed

- status: staging
- prd: fixes-tooling
- owner: prd/fixes-tooling
- commit: 16f46082e

- 2026-11-28 (prd/account-security-2): Found by account-security-2 slice 6 (packages/api/src/callLimits.ts). The user reviews.

### B-1074 · change · Move the remaining device SQL into area *.sync.ts files (search, planner, entry, timeline, todo, provider, medication pages): empties code-health-3's device SQL guard in libLayout.test.ts

- status: staging
- prd: code-health-6
- owner: prd/code-health-6
- commit: dbc3355d5

- 2026-11-28 (plan/code-health-3): Cut from B-364 by the code-health-3 planner, 2026-11-28: the guard lands with its exception list; medications files wait for med-intervals.
- 2026-11-28 (plan/code-health-6): code-health-6 planner, 2026-11-28: this topic moves 15 of the 19 files; the last four went to B-1086 (code-health-9).
- 2026-11-28 (plan/code-health-6): Planned 2026-11-28: code-health-6 PRD and plan, six slices (shared live-note start and tagged-record ids first; then search, planner, entry, timeline, todo pages).

### B-1075 · change · Derive the remaining hand-typed device row types (about 84) from the device schema with code-health-3's DeviceRow helper

- status: triaged
- prd: code-health-9
- owner:
- commit:

- 2026-11-28 (plan/code-health-3): Cut from B-364 by the code-health-3 planner, 2026-11-28.
- 2026-11-28 (plan/code-health-6): Moved to code-health-9 by the code-health-6 planner, 2026-11-28: code-health-6 derives only the row types of the queries it moves; the rest (about 70, many in lib/medications/) and a guard refusing new hand-typed device rows go here, after med-intervals.

### B-1076 · change · Device writers onto the shared refuse, invalid and canWrite (medications, todos, tags, appointments, assistant, entry todos, conditions, care periods): empties code-health-3's refusals guard

- status: triaged
- prd: code-health-7
- owner:
- commit:

- 2026-11-28 (plan/code-health-3): Cut from B-1055 by the code-health-3 planner, 2026-11-28.
- 2026-11-28 (plan/code-health-7): Planned by the code-health-7 planner, 2026-11-28: five slices in three waves (plans/code-health-7-plan.md).

### B-1077 · change · Services onto the one invalid (about 23 left): empties code-health-3's invalid guard in serviceLayout.test.ts

- status: triaged
- prd: code-health-11
- owner:
- commit:

- 2026-11-28 (plan/code-health-3): Cut from B-1055 by the code-health-3 planner, 2026-11-28; contract-migrations' and account-security-2's service files wait for them.
- 2026-11-28 (plan/code-health-7): Moved by the code-health-7 planner, 2026-11-28: with one shared guard per sweep and about four files a slice, the four items needed about fifteen slices; code-health-7 keeps B-1076 and B-1079. Counts and file lists for the next planner are in plans/code-health-7-prd.md Notes. The medications files are B-1088 (code-health-9).

### B-1078 · change · FormData reads that skip core/form.ts formString, and the identical shouldRevalidate in the group routes, onto one helper each

- status: triaged
- prd: code-health-10
- owner:
- commit:

- 2026-11-28 (plan/code-health-3): Cut from B-1055 by the code-health-3 planner, 2026-11-28.
- 2026-11-28 (plan/code-health-7): Moved by the code-health-7 planner, 2026-11-28: with one shared guard per sweep and about four files a slice, the four items needed about fifteen slices; code-health-7 keeps B-1076 and B-1079. Counts and file lists for the next planner are in plans/code-health-7-prd.md Notes. The medications files are B-1088 (code-health-9).

### B-1079 · change · todoService's upsert onto createIfAbsent (empties serviceLayout.test.ts's todoService exception)

- status: triaged
- prd: code-health-7
- owner:
- commit:

- 2026-11-28 (plan/code-health-3): Cut from B-1055 by the code-health-3 planner, 2026-11-28: todoService.ts is contract-migrations' hot file; after it lands.
- 2026-11-28 (plan/code-health-7): Planned by the code-health-7 planner, 2026-11-28: five slices in three waves (plans/code-health-7-plan.md).

### B-1080 · chore · Rewrite the existing plan-reference comments ('slice N', PRD names; about 500 lines in 381 files) to say what the code does

- status: staging
- prd: code-health-8
- owner: prd/code-health-8
- commit: 4dff3d4df

- 2026-11-28 (plan/code-health-3): Cut from B-368 by the code-health-3 planner, 2026-11-28: code-health-3 lands the loop rule and a guard on new ones.
- 2026-11-28 (plan/code-health-8): Planned by code-health-8 (2026-11-28): apps/ and scripts/ in six slices plus the guard's swept list; the packages/ half cut to B-1090 (code-health-10).

### B-1081 · change · Drop the savepoint a service's own transaction opens inside a sync write (two of a PATCH's round trips), keeping replayed DELETEs and nothingUpdated updates applied

- status: ready
- prd: fixes-perf
- owner: prd/fixes-perf
- commit: 3ae86f548

- 2026-11-28 (plan/code-health-3): Cut from B-369 by the code-health-3 planner, 2026-11-28: syncRegistry answers applied after a service's notFound, which only the savepoint keeps safe (skeptic s111); needs a design. code-health-3's statement budget test measures it.
- 2026-11-28 (prd/code-health-3): Measured in code-health-3 slice 2 (packages/api/src/syncStatements.int.test.ts pins the ceilings): PATCH 7 (begin, savepoint, select, update, select re-read, release, commit), DELETE 8, replayed DELETE 8, ten-op write 52. The savepoint costs 2 per op (20 of 52). Also seen: a provider DELETE reads the row twice before updating, and a PATCH's re-read after the update could fold into it (update … returning).

### B-1082 · bug · CI flake: apps/web/app/routes/app/groups/medications/medicationTags.browser.test.tsx: the list's Tag filter ?tag= narro…

- status: triaged
- prd: fixes-tooling
- owner:
- commit:

- 2026-11-28 (Robert Bo Davis): [ci-key 7b8ee58fad35] Flaked (passed on its rerun); found by prd/code-health-3. First failure: Error: expected { q: 'n', …(1) } to deeply equal { q: 'lisin', …(1) } at Proxy.__VITEST_POLL_CHAIN__ (http://127.0.0.1:33215/node_modules/.vite/vitest/58cf8ec96f1f9266cf3c45bffb8a3488ce3393e3/deps/index.CZzC1gGg-CNxlpHSe.js?v=02db4dbc:5950:47) at http://127.0.0.1:33215/home/runner/work/caretook.com/caretook.com/apps/web/app/routes/app/groups/medications/medicationTags.browser.test.tsx?import&browserv=1812567600000:164:43 at async http://127.0.0.1:33215/node_modules/.vite/vitest/58cf…

### B-1083 · feature · Jot: quick entry renamed Jot, opened from a raised center button in the phone tab bar into a…

- status: triaged
- prd: quick-entry-4
- owner:
- commit:

- 2026-11-28 (Robert Bo Davis): From the inbox: Jot: quick entry renamed Jot, opened from a raised center button in the phone tab bar into a centered window; the full-app timeline drops its own entry box / Mockup (approved 2026-11-28): https://claude.ai/artifact/J6AuvXYCmSfmxrPBrT5Bno. Name: 'Jot' everywhere users see quick entry (app, marketing copy). Tab bar (phones): one glass pill 56px tall, Timeline and Providers left, Medications and Planner right, a 68px Jot circle centred and raised above the bar's top edge with its own shadow. Circle: solid deep navy in light mode, white in dark mode; a thin inner ring 3px in from the edge, 1.5px, finer than the icon; pen and squiggle icon (a slanted pen above a wavy line, custom SVG, not the edit Pencil) about 40px, the ring and icon both primary (lighter indigo on navy, the app's indigo on white). The current-section pill can't slide across the centre gap: slide within each side or fade across. Tab bar glass more see-through in both themes (about 40% surface, was 85% light, 70% dark), stronger blur. Window: centred (the kit Sheet in a centred placement, not a new overlay), starts one line, grows and shrinks with the box smoothly (--motion, none under reduced motion), moves up above the on-screen keyboard. Hints only as today: examples on focus of the empty box, usual and recent under the sparkles button; nothing else in the window. Placeholder: 'Jot down what happened…'. Header quick entry button goes on phones (wide screens keep it and the / and Cmd/Ctrl+K shortcut). Once this ships, the full-app timeline removes its inline quick entry box; easy mode keeps its box.
- 2026-11-28 (Robert Bo Davis): Proposed quick-entry-4 (the quick entry topic). From the user 2026-11-28: 'the colors are NOT right on that mockup, but the orchestrator will fix it' - take colours from the theme tokens (primary, base), not the mockup's hexes.

### B-1084 · bug · Med time rows on the timeline (a round's folded doses, PassLogItem) have no ⋯ menu like every other…

- status: staging
- prd: fixes-ui
- owner: prd/fixes-ui
- commit: 4f9dbe973

- 2026-11-28 (Robert Bo Davis): From the inbox: Med time rows on the timeline (a round's folded doses, PassLogItem) have no ⋯ menu like every other entry: give them the shared EntryMenu with Edit (the round's pass sheet), Copy link (its day) and Delete (the whole round, writers with delete permission, undone with Undo, no confirm); viewers get Copy link only
- 2026-11-28 (Robert Bo Davis): Proposed fixes-ui: a missing shared control on one row type (look and flow), not wrong data. From the user 2026-11-28: the menu holds Edit, Copy link, Delete. Reuse EntryMenu/EntryActions; Delete removes the round via removeDoses with the shared Undo toast.

### B-1085 · bug · Condensed timeline rows: the kind icon on the left and the ⋯ menu and author avatar on the right…

- status: staging
- prd: fixes-ui
- owner: prd/fixes-ui
- commit: d25eaac6f

- 2026-11-28 (Robert Bo Davis): From the inbox: Condensed timeline rows: the kind icon on the left and the ⋯ menu and author avatar on the right aren't vertically aligned with the row's centre text
- 2026-11-28 (Robert Bo Davis): Proposed fixes-ui: layout. From the user 2026-11-28: 'icons in condensed view (type icon on left, hamburger menu and user avatar on right) aren't properly aligned with the center text.' then 'aligned vertically'. TimelineEntryRow's condensed look; ⋯ and author sit in [data-entry-aside]. Do alongside B-1084 (med time rows get the ⋯) so pass log rows align too.

### B-1086 · change · Move the last device SQL into area *.sync.ts files (the member looks hook, the invite card, the medication page loader, the pass route): empties code-health-3's device SQL guard in libLayout.test.ts

- status: triaged
- prd: code-health-9
- owner:
- commit:

- 2026-11-28 (plan/code-health-6): Cut from B-1074 by the code-health-6 planner, 2026-11-28: the medication files' homes are med-intervals' hot lib/medications/, so this waits for it; the care-groups pair rides along (the PRD's six-slice cap). The care-period module may adopt code-health-6's readNoteStart here.

### B-1087 · bug · Settings refresh drops providersView: the background refresh in lib/app-shell/me.ts caches the server's copy without providersView, so a providers layout changed on another device never reaches this device's cache

- status: staging
- prd: fixes-bug
- owner: prd/fixes-bug
- commit: 4da127e7c

- 2026-11-28 (prd/tags-4): Found by tags-4 slice 2 (2026-11-28). Fix: add providersView: me.providersView to the cacheSettings call in refresh(); tags-4 already adds tagsView there.
- 2026-11-28 (prd/fixes-bug): fixes-bug (2026-11-28): held until tags-4 lands; me.ts is its hot file and it edits the same cacheSettings call

### B-1088 · change · The medications sweeps of code-health-7: the three lib/medications device writers onto the shared refuse, invalid and canWrite, medicationService onto the one invalid, medicationFormData and medicationStatusForm onto formString, and the medications sheet routes' shouldRevalidate onto the shared one

- status: triaged
- prd: code-health-9
- owner:
- commit:

- 2026-11-28 (plan/code-health-7): Cut from B-1076, B-1077 and B-1078 by the code-health-7 planner, 2026-11-28: lib/medications/, routes/app/groups/medications/ and medicationService.ts are med-intervals' hot files, so this waits for it with code-health-9 (the guards list these files until then).

### B-1089 · bug · Browser check flake: layout-offline.spec.mjs 'online: nothing left pending' reads the pending key right after the server shows cards, before the client's clearPending runs (failed once at load 12, passed alone 3x)

- status: staging
- prd: fixes-tooling
- owner: prd/fixes-tooling
- commit: 16f46082e

- 2026-11-28 (prd/tags-4): Seen by tags-4 wave 1, 2026-11-28 (log layout-offline-20261128-191752). Fix: poll pendingCount to 0 (expect.poll) instead of one read at layout-offline.spec.mjs:94.
- 2026-11-29 (slice/fixes-tooling/116): Fixed in slice 116 (de1456029): the server commits before saveSettings' rpc answer reaches the page, and clearPending runs only on that answer; step 94 now polls pendingCount to 0. 3/3 on the slice stack.

### B-1090 · chore · Rewrite the plan-reference comments ('slice N', PRD names) under packages/ (about 331 lines in 268 files) to say what the code does, extending the plan-reference guard's swept list; plus any files code-health-8 left over

- status: triaged
- prd: code-health-12
- owner:
- commit:

- 2026-11-28 (plan/code-health-8): Cut from B-1080 by the code-health-8 planner, 2026-11-28: code-health-8 sweeps apps/ and scripts/ and adds the guard's swept list; this is the packages/ half.
- 2026-11-28 (plan/code-health-8): Moved to code-health-12 (code-health-10 was already taken by B-1078).
- 2026-11-28 (prd/code-health-8): code-health-8 left 36 files, all fixes-ui's hot files, in planRefs.test.mjs's LEFT: components/entry/ (3), components/medications/ (4), lib/medications/ (2), groups/settings/symptoms|tags route.tsx, groups/timeline/ (25), routes/app/layout/signOut.browser.test.tsx, routes/marketing/site/seo.test.ts. Also unmatched topic names (e.g. '(sync-safety, B-285)', 'todo-links-2', 'The PRD's decisions' in localCopyRules.ts).

### B-1091 · bug · The filter icon is wrong everywhere: it looks like a settings icon, not a filter icon

- status: staging
- prd: fixes-ui
- owner: prd/fixes-ui
- commit: 4f9dbe973

- 2026-11-28 (Robert Bo Davis): Triaged: an icon swap on the shared filter control everywhere, a UI fix (fixes-ui).

### B-1092 · feature · Jot can search and filter the timeline by symptoms, medication doses, or any other filter we can…

- status: triaged
- prd: quick-entry-find
- owner:
- commit:

- 2026-11-28 (prd/care-booklet): From the inbox: Jot can search and filter the timeline by symptoms, medication doses, or any other filter we can easily make possible

### B-1093 · feature · Jot can search anything, not just filter; may need a keyword to trigger search

- status: triaged
- prd: quick-entry-find
- owner:
- commit:

### B-1094 · bug · Print blocks PrintAllergies and PrintConditions hard-code their ids (print-allergies, print-conditions): two on one page (the booklet's front page and medication list) duplicate ids and cross their aria-labelledby

- status: staging
- prd: fixes-bug
- owner: prd/fixes-bug
- commit: 48807e7a0

- 2026-11-28 (prd/care-booklet): Found by care-booklet slice 2 (2026-11-28): the booklet renders both blocks on the front page and again on the medication list page (slice 3). Fix: useId in components/medications' print blocks.

### B-1095 · bug · Tags tab: typing or clearing the search box resets Show to All (tagsFilterBar's barOf uses the timeline's setQuery, which drops a ?kind= it doesn't know)

- status: staging
- prd: tags-4
- owner: prd/tags-4
- commit: af5846588

- 2026-11-28 (prd/tags-4): Codex on PR #374 (plannerFilters.tsx:105, thread PRRT_kwDOVx-WLM69Jut4): give tagsFilterBar a query setter that keeps the Tags ?kind=. Fold into wave 4 (slice 6 touches the same route), with a unit test in tagsTabFilters.test.ts.

### B-1096 · chore · Move the medication list, weekly and emergency print sheets into a shared print feature folder so the booklet stops importing route folders

- status: triaged
- prd: fixes-nit
- owner:
- commit:

- 2026-11-28 (prd/care-booklet): From care-booklet (PRD Notes, the import exception): booklet pages import them through index.ts in medications/print/, medications/print/week/ and profile/print/. Do it after med-intervals lands.

### B-1097 · bug · CI flake: apps/web/app/routes/app/groups/timeline/timelineTags.browser.test.tsx: quick tags on rows on a full card a ca…

- status: staging
- prd: fixes-tooling
- owner: prd/fixes-tooling
- commit: 16f46082e

- 2026-11-28 (Robert Bo Davis): [ci-key 6c131ae47609] Flaked (passed on its rerun); found by prd/code-health-6. First failure: Error: expected '+1' to be null at Proxy.__VITEST_POLL_CHAIN__ (http://127.0.0.1:35047/node_modules/.vite/vitest/58cf8ec96f1f9266cf3c45bffb8a3488ce3393e3/deps/index.CZzC1gGg-CNxlpHSe.js?v=98c497a5:5950:47) at http://127.0.0.1:35047/home/runner/work/caretook.com/caretook.com/apps/web/app/routes/app/groups/timeline/timelineTags.browser.test.tsx?import&browserv=1812567600000:187:60 at async http://127.0.0.1:35047/node_modules/.vite/vitest/58cf8ec96f1f9266cf3c45bffb8a3488ce3393e3/deps/p…
- 2026-11-29 (slice/fixes-tooling/115): slice 115 (d4ae8098c): cause was the picker painting its toggles before the record's own tags query answered (Urgent unticked on first paint 10/10); the tap re-tagged instead of untagging, so +1 stayed. Fixed in TagPickerSheet (useLoadedRecordTags); 20/20 in quarantine mode.

### B-1098 · change · readCarePeriodPage (lib/care-periods/carePeriods.sync.ts) runs the live-note start's two reads inline: move it onto readNoteStart

- status: staging
- prd: fixes-nit
- owner: prd/fixes-nit
- commit: 208f95311

- 2026-11-28 (prd/code-health-6): Found by code-health-6 slice 1 (readNoteStart, notes.sync.ts). Not on the SQL guard list since it already lives in a .sync.ts file; same rows, no behaviour change.

### B-1099 · bug · Undoing a med round's delete from the timeline ⋯ writes the doses again as new rows credited to whoever undid it, not the original logger (no server restore for one's own delete)

- status: staging
- prd: fixes-bug
- owner: prd/fixes-bug
- commit: 0a94ebf20

- 2026-11-28 (prd/fixes-ui): From fixes-ui slice 116 (B-1084): relogPassLog re-logs through logDoses with new ids because mayRestoreDose refuses a restore by the deleter (updatedBy === uploader). Needs a server restore path for the deleter's own Undo (keep ids, createdBy, created_at).
- 2026-11-28 (prd/fixes-ui): Codex on PR #381 (thread PRRT_kwDOVx-WLM69KWub): Undo also drops the doses' record_tag links (new ids); the fix must keep or restore tags too.

### B-1100 · bug · Deleting a med round from the timeline ⋯ under a tag or search filter deletes only the filtered doses, though the toast says the log was deleted

- status: staging
- prd: fixes-bug
- owner: prd/fixes-bug
- commit: 9b312258c

- 2026-11-28 (prd/fixes-ui): Codex on PR #381 (thread PRRT_kwDOVx-WLM69KUTD, usePassLogRemoval.ts:33, slice 116 B-1084): TimelineEntryList passes only the filtered subset; resolve all live doses by groupId and passLogId (passLogDosesQuery, as the pass sheet does) before the permission check, the Undo snapshot and removeDoses.

### B-1101 · bug · CI: scripts/project/project-data.test.mjs: this checkout's project data passes the tool's project-data check fails on d…

- status: staging
- prd: risa-pin
- owner:
- commit: 50fa546d1

- 2026-11-28 (prd/fixes-nit): [ci-key 943795992e9d] Fails on dev too; found by prd/fixes-nit in https://github.com/caretook/caretook.com/actions/runs/46219519093. First failure: AssertionError: the check's lines: expected 'plans/inbox.md: missing (paths.inbox)…' to contain 'project-check: ok' at /home/runner/work/caretook.com/caretook.com/scripts/project/project-data.test.mjs:27:59 at file:///home/runner/work/caretook.com/caretook.com/node_modules/.pnpm/vitest@5.1.0_@types+node@24.19.2_@vitest+browser-playwright@5.1.0_@vitest+ui@5.1.0_vite_4ad326831fd8730b7608e0cf2df5ee30/node_modules/vitest/dist/chunks/run.CjdgFZiW.js:1632:35 at file:///home/runner/work/ca…
- 2026-11-28 (Robert Bo Davis): Fails on dev too; found by prd/fixes-nit in https://github.com/caretook/caretook.com/actions/runs/46220241167. First failure: AssertionError: the check's lines: expected 'plans/inbox.md: missing (paths.inbox)…' to contain 'project-check: ok' at /home/runner/work/caretook.com/caretook.com/scripts/project/project-data.test.mjs:27:59 at file:///home/runner/work/caretook.com/caretook.com/node_modules/.pnpm/vitest@5.1.0_@types+node@24.19.2_@vitest+browser-playwright@5.1.0_@vitest+ui@5.1.0_vite_4ad326831fd8730b7608e0cf2df5ee30/node_modules/vitest/dist/chunks/run.CjdgFZiW.js:1632:35 at file:///home/runner/work/ca…
- 2026-11-28 (prd/fixes-nit): Also hit by fixes-nit slice 13's check 2026-11-28: plans/inbox.md missing (risa.json paths.inbox) and prompt-golden.txt:651 out of date, both since b7de742c5 (inbox moved to its store).
- 2026-11-28 (Robert Bo Davis): Fails on dev too; found by prd/fixes-nit in https://github.com/caretook/caretook.com/actions/runs/46222009537. First failure: AssertionError: the check's lines: expected 'plans/inbox.md: missing (paths.inbox)…' to contain 'project-check: ok' at /home/runner/work/caretook.com/caretook.com/scripts/project/project-data.test.mjs:27:59 at file:///home/runner/work/caretook.com/caretook.com/node_modules/.pnpm/vitest@5.1.0_@types+node@24.19.2_@vitest+browser-playwright@5.1.0_@vitest+ui@5.1.0_vite_4ad326831fd8730b7608e0cf2df5ee30/node_modules/vitest/dist/chunks/run.CjdgFZiW.js:1632:35 at file:///home/runner/work/ca…
- 2026-11-28 (slice/fixes-bug/106): Already fixed on dev by 763676fc2 (build(tooling): pin Risa v0.2.7): drops paths.inbox and regenerates the prompt golden; identical to what slice 106 would commit. The fix needs the v0.2.7 pin (the pinned v0.2.5 requires paths.inbox and renders a different golden), so prd/fixes-bug gets it by merging dev; slice 106 committed nothing.
- 2026-11-28 (prd/fixes-bug): Fixed on dev by 763676fc2 (pin Risa v0.2.7, drop paths.inbox, golden); slice 106 made no commits; project-check ok on prd/fixes-bug after the dev sync 1108fd92d.
- 2026-11-28 (prd/code-health-8): Fails on dev too; found by prd/code-health-8 in https://github.com/caretook/caretook.com/actions/runs/46223038217. First failure: AssertionError: the check's lines: expected 'scripts/project/prompt-golden.txt:667…' to contain 'project-check: ok' at /home/runner/work/caretook.com/caretook.com/scripts/project/project-data.test.mjs:27:59 at file:///home/runner/work/caretook.com/caretook.com/node_modules/.pnpm/vitest@5.1.0_@types+node@24.19.2_@vitest+browser-playwright@5.1.0_@vitest+ui@5.1.0_vite_4ad326831fd8730b7608e0cf2df5ee30/node_modules/vitest/dist/chunks/run.CjdgFZiW.js:1632:35 at file:///home/runner/work/ca…
- 2026-11-28 (prd/med-intervals): Fails on dev too; found by prd/med-intervals in https://github.com/caretook/caretook.com/actions/runs/46223643318. First failure: AssertionError: the check's lines: expected 'plans/inbox.md: missing (paths.inbox)…' to contain 'project-check: ok' at /home/runner/work/caretook.com/caretook.com/scripts/project/project-data.test.mjs:27:59 at file:///home/runner/work/caretook.com/caretook.com/node_modules/.pnpm/vitest@5.1.0_@types+node@24.19.2_@vitest+browser-playwright@5.1.0_@vitest+ui@5.1.0_vite_4ad326831fd8730b7608e0cf2df5ee30/node_modules/vitest/dist/chunks/run.CjdgFZiW.js:1632:35 at file:///home/runner/work/ca…
- 2026-11-28 (prd/code-health-8): Fails on dev too; found by b7d6236a in https://github.com/caretook/caretook.com/actions/runs/46223038217. First failure: AssertionError: the check's lines: expected 'scripts/project/prompt-golden.txt:667…' to contain 'project-check: ok' at /home/runner/work/caretook.com/caretook.com/scripts/project/project-data.test.mjs:27:59 at file:///home/runner/work/caretook.com/caretook.com/node_modules/.pnpm/vitest@5.1.0_@types+node@24.19.2_@vitest+browser-playwright@5.1.0_@vitest+ui@5.1.0_vite_4ad326831fd8730b7608e0cf2df5ee30/node_modules/vitest/dist/chunks/run.CjdgFZiW.js:1632:35 at file:///home/runner/work/ca…
- 2026-11-28 (prd/fixes-bug): Not fixed by 763676fc2: CI run 46224073782 (prd/fixes-bug ac752812, Risa v0.2.7) still fails, now at prompt-golden.txt:667. Cause is in Risa: renderPrompts renders the inbox prompt from the live inbox store (inbox.sh runs inbox-store.mjs projects against git@github.com:robert-bo-davis/risa-inbox.git), so the golden written on the user's machine ('`risa`, no checkout on this machine') never matches CI's. Reproduced locally with HOME/XDG pointed at an empty dir. Fix in Risa (stub the store in renderPrompts, as prompt-golden.test.mjs does), then re-pin and --write-golden.
- 2026-11-28 (Robert Bo Davis): 2026-11-28 (backlog): not fixed by v0.2.7 after all. The golden's inbox case renders from the machine's ~/.risa inbox store, so CI (no store) fails at line 667; reproduce with HOME set to an empty dir. A Risa bug, reported to Risa; the fix is a Risa release, then regenerate the golden.
- 2026-11-28 (Robert Bo Davis): Fails on dev too; found by prd/med-intervals in https://github.com/caretook/caretook.com/actions/runs/46224565915. First failure: AssertionError: the check's lines: expected 'scripts/project/prompt-golden.txt:667…' to contain 'project-check: ok' at /home/runner/work/caretook.com/caretook.com/scripts/project/project-data.test.mjs:27:59 at file:///home/runner/work/caretook.com/caretook.com/node_modules/.pnpm/vitest@5.1.0_@types+node@24.19.2_@vitest+browser-playwright@5.1.0_@vitest+ui@5.1.0_vite_4ad326831fd8730b7608e0cf2df5ee30/node_modules/vitest/dist/chunks/run.CjdgFZiW.js:1632:35 at file:///home/runner/work/ca…
- 2026-11-28 (prd/med-intervals): Fails on dev too; found by prd/med-intervals in https://github.com/caretook/caretook.com/actions/runs/46225630021. First failure: AssertionError: the check's lines: expected 'scripts/project/prompt-golden.txt:667…' to contain 'project-check: ok' at /home/runner/work/caretook.com/caretook.com/scripts/project/project-data.test.mjs:27:59 at file:///home/runner/work/caretook.com/caretook.com/node_modules/.pnpm/vitest@5.1.0_@types+node@24.19.2_@vitest+browser-playwright@5.1.0_@vitest+ui@5.1.0_vite_4ad326831fd8730b7608e0cf2df5ee30/node_modules/vitest/dist/chunks/run.CjdgFZiW.js:1632:35 at file:///home/runner/work/ca…
- 2026-11-28 (Robert Bo Davis): Fails on dev too; found by prd/med-intervals in https://github.com/caretook/caretook.com/actions/runs/46226283715. First failure: AssertionError: the check's lines: expected 'scripts/project/prompt-golden.txt:667…' to contain 'project-check: ok' at /home/runner/work/caretook.com/caretook.com/scripts/project/project-data.test.mjs:27:59 at file:///home/runner/work/caretook.com/caretook.com/node_modules/.pnpm/vitest@5.1.0_@types+node@24.19.2_@vitest+browser-playwright@5.1.0_@vitest+ui@5.1.0_vite_4ad326831fd8730b7608e0cf2df5ee30/node_modules/vitest/dist/chunks/run.CjdgFZiW.js:1632:35 at file:///home/runner/work/ca…
- 2026-11-28 (Robert Bo Davis): Fails on dev too; found by prd/fixes-bug in https://github.com/caretook/caretook.com/actions/runs/46226593732. First failure: AssertionError: the check's lines: expected 'scripts/project/prompt-golden.txt:667…' to contain 'project-check: ok' at /home/runner/work/caretook.com/caretook.com/scripts/project/project-data.test.mjs:27:59 at file:///home/runner/work/caretook.com/caretook.com/node_modules/.pnpm/vitest@5.1.0_@types+node@24.19.2_@vitest+browser-playwright@5.1.0_@vitest+ui@5.1.0_vite_4ad326831fd8730b7608e0cf2df5ee30/node_modules/vitest/dist/chunks/run.CjdgFZiW.js:1632:35 at file:///home/runner/work/ca…
- 2026-11-29 (Robert Bo Davis): Fails on dev too; found by prd/med-intervals in https://github.com/caretook/caretook.com/actions/runs/46226702189. First failure: AssertionError: the check's lines: expected 'scripts/project/prompt-golden.txt:667…' to contain 'project-check: ok' at /home/runner/work/caretook.com/caretook.com/scripts/project/project-data.test.mjs:27:59 at file:///home/runner/work/caretook.com/caretook.com/node_modules/.pnpm/vitest@5.1.0_@types+node@24.19.2_@vitest+browser-playwright@5.1.0_@vitest+ui@5.1.0_vite_4ad326831fd8730b7608e0cf2df5ee30/node_modules/vitest/dist/chunks/run.CjdgFZiW.js:1632:35 at file:///home/runner/work/ca…
- 2026-11-29 (Robert Bo Davis): Fails on dev too; found by prd/fixes-bug in https://github.com/caretook/caretook.com/actions/runs/46227473706. First failure: AssertionError: the check's lines: expected 'scripts/project/prompt-golden.txt:667…' to contain 'project-check: ok' at /home/runner/work/caretook.com/caretook.com/scripts/project/project-data.test.mjs:27:59 at file:///home/runner/work/caretook.com/caretook.com/node_modules/.pnpm/vitest@5.1.0_@types+node@24.19.2_@vitest+browser-playwright@5.1.0_@vitest+ui@5.1.0_vite_4ad326831fd8730b7608e0cf2df5ee30/node_modules/vitest/dist/chunks/run.CjdgFZiW.js:1632:35 at file:///home/runner/work/ca…
- 2026-11-29 (Robert Bo Davis): Fails on dev too; found by prd/fixes-bug in https://github.com/caretook/caretook.com/actions/runs/46228456435. First failure: AssertionError: the check's lines: expected 'scripts/project/prompt-golden.txt:667…' to contain 'project-check: ok' at /home/runner/work/caretook.com/caretook.com/scripts/project/project-data.test.mjs:27:59 at file:///home/runner/work/caretook.com/caretook.com/node_modules/.pnpm/vitest@5.1.0_@types+node@24.19.2_@vitest+browser-playwright@5.1.0_@vitest+ui@5.1.0_vite_4ad326831fd8730b7608e0cf2df5ee30/node_modules/vitest/dist/chunks/run.CjdgFZiW.js:1632:35 at file:///home/runner/work/ca…
- 2026-11-29 (prd/med-intervals): Fails on dev too; found by 11d737e5 in https://github.com/caretook/caretook.com/actions/runs/46229209256. First failure: AssertionError: the check's lines: expected 'scripts/project/prompt-golden.txt:667…' to contain 'project-check: ok' at /home/runner/work/caretook.com/caretook.com/scripts/project/project-data.test.mjs:27:59 at file:///home/runner/work/caretook.com/caretook.com/node_modules/.pnpm/vitest@5.1.0_@types+node@24.19.2_@vitest+browser-playwright@5.1.0_@vitest+ui@5.1.0_vite_4ad326831fd8730b7608e0cf2df5ee30/node_modules/vitest/dist/chunks/run.CjdgFZiW.js:1632:35 at file:///home/runner/work/ca…
- 2026-11-29 (Robert Bo Davis): Fails on dev too; found by prd/fixes-bug in https://github.com/caretook/caretook.com/actions/runs/46229360107. First failure: AssertionError: the check's lines: expected 'scripts/project/prompt-golden.txt:667…' to contain 'project-check: ok' at /home/runner/work/caretook.com/caretook.com/scripts/project/project-data.test.mjs:27:59 at file:///home/runner/work/caretook.com/caretook.com/node_modules/.pnpm/vitest@5.1.0_@types+node@24.19.2_@vitest+browser-playwright@5.1.0_@vitest+ui@5.1.0_vite_4ad326831fd8730b7608e0cf2df5ee30/node_modules/vitest/dist/chunks/run.CjdgFZiW.js:1632:35 at file:///home/runner/work/ca…
- 2026-11-29 (Robert Bo Davis): Owned by the backlog session on dev: the fix is a Risa release (RISA-1150), then re-pin and regenerate the golden. Claimed here so fixes-bug stops restarting for it.
- 2026-11-29 (Robert Bo Davis): Moved to risa-pin (held): the fix is Risa's RISA-1150 tag, then the backlog session re-pins and regenerates the golden. Release the hold or close it then.
- 2026-11-29 (Robert Bo Davis): Fails on dev too; found by prd/code-health-8 in https://github.com/caretook/caretook.com/actions/runs/46230740086. First failure: AssertionError: the check's lines: expected 'scripts/project/prompt-golden.txt:667…' to contain 'project-check: ok' at /home/runner/work/caretook.com/caretook.com/scripts/project/project-data.test.mjs:27:59 at file:///home/runner/work/caretook.com/caretook.com/node_modules/.pnpm/vitest@5.1.0_@types+node@24.19.2_@vitest+browser-playwright@5.1.0_@vitest+ui@5.1.0_vite_4ad326831fd8730b7608e0cf2df5ee30/node_modules/vitest/dist/chunks/run.CjdgFZiW.js:1632:35 at file:///home/runner/work/ca…
- 2026-11-29 (Robert Bo Davis): Fails on dev too; found by prd/med-intervals in https://github.com/caretook/caretook.com/actions/runs/46231019456. First failure: AssertionError: the check's lines: expected 'scripts/project/prompt-golden.txt:667…' to contain 'project-check: ok' at /home/runner/work/caretook.com/caretook.com/scripts/project/project-data.test.mjs:27:59 at file:///home/runner/work/caretook.com/caretook.com/node_modules/.pnpm/vitest@5.1.0_@types+node@24.19.2_@vitest+browser-playwright@5.1.0_@vitest+ui@5.1.0_vite_4ad326831fd8730b7608e0cf2df5ee30/node_modules/vitest/dist/chunks/run.CjdgFZiW.js:1632:35 at file:///home/runner/work/ca…
- 2026-11-29 (Robert Bo Davis): Fails on dev too; found by prd/code-health-8 in https://github.com/caretook/caretook.com/actions/runs/46231380757. First failure: AssertionError: the check's lines: expected 'scripts/project/prompt-golden.txt:667…' to contain 'project-check: ok' at /home/runner/work/caretook.com/caretook.com/scripts/project/project-data.test.mjs:27:59 at file:///home/runner/work/caretook.com/caretook.com/node_modules/.pnpm/vitest@5.1.0_@types+node@24.19.2_@vitest+browser-playwright@5.1.0_@vitest+ui@5.1.0_vite_4ad326831fd8730b7608e0cf2df5ee30/node_modules/vitest/dist/chunks/run.CjdgFZiW.js:1632:35 at file:///home/runner/work/ca…

### B-1102 · bug · CI flake: apps/web/app/routes/app/layout/groupMenuPeriod.browser.test.tsx: the group menu's care period a group without…

- status: staging
- prd: fixes-tooling
- owner: prd/fixes-tooling
- commit: 16f46082e

- 2026-11-28 (Robert Bo Davis): [ci-key 08ed3247a545] Flaked (passed on its rerun); found by prd/fixes-nit. First failure: Error: STACK_TRACE_ERROR at new m (http://127.0.0.1:43793/@fs/home/runner/work/caretook.com/caretook.com/node_modules/.pnpm/@vitest+browser@5.1.0_vite@8.3.8_@types+node@24.19.2_esbuild@0.28.2_jiti@2.7.0_tsx@4.23.15__vitest@5.1.0/node_modules/@vitest/browser/dist/locators-GsmO59Q9.js?v=7b9b6600:1:1748) at new h (http://127.0.0.1:43793/@fs/home/runner/work/caretook.com/caretook.com/node_modules/.pnpm/@vitest+browser@5.1.0_vite@8.3.8_@types+node@24.19.2_esbuild@0.28.2_jiti@2.7.0_tsx@4.23.1…
- 2026-11-29 (slice/fixes-tooling/117): Cause (slice 117, reproduced 3/30 under load ~45): the reopen came ~140ms after selecting Grandpa Lou, while the first menu still played its exit; the reopened menu never took focus, so Escape went unhandled, the menu stayed open, the page stayed inert and the next trigger click (line 126) timed out ('element is inert'). openMenu now waits for the last menu gone and focus in the new one; Escape waits for the menu to close. 60/60 under load. Quarantine entry left for risa ci to remove.

### B-1103 · bug · CI: the build job fails on dev

- status: staging
- prd: fixes-bug
- owner: prd/fixes-bug
- commit: 669d80c07

- 2026-11-28 (prd/code-health-8): [ci-key job-build] Fails on dev too (a brake); found by prd/code-health-8 in https://github.com/caretook/caretook.com/actions/runs/46223038217.
- 2026-11-28 (prd/code-health-8): Fails on dev too (a brake); found by b7d6236a in https://github.com/caretook/caretook.com/actions/runs/46223038217.

### B-1104 · bug · Flaky booklet browser test: unticking the front page empties ?pages= and disables Print

- status: staging
- prd: fixes-tooling
- owner: prd/fixes-tooling
- commit: 16f46082e

- 2026-11-29 (prd/med-intervals): Flaked (failed, then flaky) in prd/med-intervals CI components run https://github.com/caretook/caretook.com/actions/runs/46229209256 at 11d737e5; med-intervals touches no booklet or print file. apps/web/app/routes/app/groups/booklet/booklet.browser.test.tsx
- 2026-11-29 (slice/fixes-tooling/118): Cause: a tick built ?pages= from the last render's URL, so a tick made before the previous one's navigation committed lost it (deterministic repro: two DOM clicks in one task). Fixed in route.tsx (ticks build on the last one asked for); new component test; 20/20. Slice 118, e09a74138.

### B-1105 · bug · From-given interval chain seeds from the newest dose before yesterday even when it was an extra, so an overdue instance shifts when the query window moves

- status: landed
- prd: med-intervals
- owner: prd/med-intervals
- commit: 65af93c7d

- 2026-11-29 (prd/med-intervals): Codex P2 on PR #387 (slice 3, 11d737e). Not live: no interval schedule can be saved until slice 4; fix before slice 4 lands. dueDoses.ts intervalDoseSlots lastAnswer; lastAnswersQuery (dueDoses.sync.ts) and timelineEntryModel.latestDoses keep only the latest row. Keep the dose that actually answered the chain.

### B-1106 · bug · Switching a medication from a clock schedule to an interval drops yesterday's clock slots, so its given and missed doses vanish from yesterday and missed

- status: landed
- prd: med-intervals
- owner: prd/med-intervals
- commit: 65af93c7d

- 2026-11-29 (prd/med-intervals): Codex P2 on PR #387 (slice 3, 11d737e). Not live: no interval schedule can be saved until slice 4; fix before slice 4 lands. dueDoses.ts filters interval meds out before expandSlots; history.slotsOn could rebuild them. Overlaps slice 5 (scheduleHistory).

### B-1107 · bug · Timeline medication strip shows the wrong next interval dose after today's last one: it assumes tomorrow repeats today's first time

- status: landed
- prd: med-intervals
- owner: prd/med-intervals
- commit: 4bbca2df9

- 2026-11-29 (prd/med-intervals): Codex P2 on PR #387 (slice 3, 11d737e). Not live: no interval schedule can be saved until slice 4; fix before slice 4 lands. dueDoses.ts isToday drops tomorrow's instance; useMedicationStrip/medicationStrip fall back to a daily repeat. Pass the real upcoming instance.
- 2026-11-29 (slice/med-intervals/8): Slice 8 (2edc92a0d): DueDoses.tomorrow holds each interval medication's next dose past midnight; the strip picks the earlier of it and the clock passes' repeat.

### B-1108 · bug · A from-given interval dose overdue over a day gets different slot ids depending on when it's logged, so two offline members can write duplicates

- status: landed
- prd: med-intervals
- owner: prd/med-intervals
- commit: 4bbca2df9

- 2026-11-29 (prd/med-intervals): Codex P2 on PR #387 (slice 3, 11d737e). Not live: no interval schedule can be saved until slice 4; fix before slice 4 lands. duePasses.ts doseSlotMoment rebuilds the moment from scheduledFor+occurredAt; at the window edge it picks a different day. Carry the instance's actual at through dose planning. Sync correctness.
- 2026-11-29 (prd/med-intervals): Slice 5 (cffb7e819): Given all, the strip and server log_dose key by the instance's moment. One-tap Given (todayDose.ts) and the Dose sheet still rebuild it: slice 8.
- 2026-11-29 (slice/med-intervals/8): Slice 8 (2edc92a0d): one-tap Given/Skipped/Refused (usePassLog.logSlot via slotDose) and the Dose sheet (hidden slotAt) carry the interval slot's moment; todayDose.ts is only As-needed Log, so it needed no change.
- 2026-11-29 (slice/med-intervals/8): Slice 8 (2edc92a0d): one-tap Given, Skipped and Refused (usePassLog.logSlot via slotDose) and the Dose sheet (a hidden slotAt) carry the interval slot's moment. todayDose.ts serves only the As-needed Log, so it needed no change.

### B-1109 · bug · CI: scripts/project/project-data.test.mjs: this checkout's project data passes the tool's project-data check fails on d…

- status: triaged
- prd: fixes-bug
- owner:
- commit:

- 2026-11-29 (prd/fixes-tooling): [ci-key 943795992e9d] Fails on dev too; found by prd/fixes-tooling in https://github.com/caretook/caretook.com/actions/runs/46232324238. First failure: AssertionError: the check's lines: expected 'scripts/project/prompt-golden.txt:667…' to contain 'project-check: ok' at /home/runner/work/caretook.com/caretook.com/scripts/project/project-data.test.mjs:27:59 at file:///home/runner/work/caretook.com/caretook.com/node_modules/.pnpm/vitest@5.1.0_@types+node@24.19.2_@vitest+browser-playwright@5.1.0_@vitest+ui@5.1.0_vite_4ad326831fd8730b7608e0cf2df5ee30/node_modules/vitest/dist/chunks/run.CjdgFZiW.js:1632:35 at file:///home/runner/work/ca…

### B-1110 · bug · Saving a medication form drops an interval schedule's own amount (only the connector can set it), so an edit silently clears it

- status: in-progress
- prd: med-intervals
- owner: prd/med-intervals
- commit:

- 2026-11-29 (prd/med-intervals): Found in slice 4's hand-off (prd/med-intervals): IntervalFields has no amount field; medicationFromForm builds the interval kind without amount. Either show the amount or keep the stored one on save.

### B-1111 · change · Tests: drop word-for-word copy pins in apps/web/app/routes/app/groups/timeline/ (part of B-907)

- status: ready
- prd: fixes-tooling
- owner: prd/fixes-tooling
- commit: 7082d864d

- 2026-11-29 (prd/fixes-tooling): Split from B-907 (no word-for-word UI copy pins; keep built text and legally versioned text).

### B-1112 · change · Tests: drop word-for-word copy pins in apps/web/app/components/ui/ (part of B-907)

- status: ready
- prd: fixes-tooling
- owner: prd/fixes-tooling
- commit: 7082d864d

- 2026-11-29 (prd/fixes-tooling): Split from B-907 (no word-for-word UI copy pins; keep built text and legally versioned text).

### B-1113 · change · Tests: drop word-for-word copy pins in apps/web/app/components/ outside ui/ (part of B-907)

- status: ready
- prd: fixes-tooling
- owner: prd/fixes-tooling
- commit: 7082d864d

- 2026-11-29 (prd/fixes-tooling): Split from B-907 (no word-for-word UI copy pins; keep built text and legally versioned text).

### B-1114 · change · Tests: drop word-for-word copy pins in apps/web/app/routes/app/groups/ settings, planner, profile, todos, todo (part of B-907)

- status: ready
- prd: fixes-tooling
- owner: prd/fixes-tooling
- commit: 1fa629a1e

- 2026-11-29 (prd/fixes-tooling): Split from B-907 (no word-for-word UI copy pins; keep built text and legally versioned text).
- 2026-11-29 (slice/fixes-tooling/124): Slice 124 part 1 (705f0f02a): settings/ done, 15 files, 172 tests green. planner/, profile/, todos/, todo/ still to do (context hand-off).
- 2026-11-29 (slice/fixes-tooling/124): Slice 124 part 2 (4a28fac0f): planner/, profile/, todos/, todo/ done (14 files); slice check passed. Slice complete.

### B-1115 · change · Tests: drop word-for-word copy pins in the other apps/web/app/routes/ tests, medications excepted (part of B-907)

- status: ready
- prd: fixes-tooling
- owner: prd/fixes-tooling
- commit: 67ef31b31

- 2026-11-29 (prd/fixes-tooling): Split from B-907 (no word-for-word UI copy pins; keep built text and legally versioned text).
- 2026-11-29 (slice/fixes-tooling/125): Part two (22d2a5b1b): 33 files under app/groups entry, layout, search, setup, providers, provider; app/layout signOut, pullToRefresh, typeface; connectors; marketing (layout, pages, meta); sign-in. Per-file counts in slice 125's hand-off. Inline copy with no export (Delete this note?, Event saved, No providers match, Choose at least one day, the no-recipient error) was dropped or made structural.

### B-1116 · bug · An interval dose answered just before a range starts drops its in-range slot, so visit prep undercounts and yesterday loses an early-answered midnight dose

- status: in-progress
- prd: med-intervals
- owner: prd/med-intervals
- commit:

- 2026-11-29 (prd/med-intervals): Codex P2 on PR #391 (13a0a65), dueDoses.ts:461 intervalDoseSlots: the seed-removal filter drops an instance whose answer is before the range even when its due time (instance.at) is inside it. Filter only instances whose at is also before the range. Not live until wave 4 lands; small.
