# Backlog tracker

Agents keep this file; you review it. **Add new things in [inbox.md](inbox.md)**, not here. Each item below came from an inbox line (or an agent), and has an id, a status, the PRD it belongs to, and notes.

**Statuses:** inbox (new, not triaged) → triaged (a PRD proposed: check it) → in-progress (claimed) → ready (done in its PRD branch) → landed (in `dev`) → staging → live, or dropped.

## PRDs

The PRD registry: **row order is the priority**. Edit it only with `pnpm backlog prd` (`add`, `set`, `move`); `pnpm backlog prd list` shows each topic's state (to-write, planned, running, idle, hold, done), worked out from git and the items. At most three PRD orchestrators run at once.

`Flags`: `hold` (waits on the user), `done`, `standing` (never finishes; runs while it has waiting items), `alone` (nothing else runs beside it). `After`: the topics it comes after. `Hot files`: repo path prefixes it shares.

| PRD | Flags | After | Hot files | Doc and notes |
| --- | ----- | ----- | --------- | ------------- |
| `fixes-ui` | standing | — | — | plan: plans/fixes-ui-plan.md, rules: plans/fixes-rules.md |
| `quick-entry-4` | done | `undo-first`, `code-health-10` | `apps/web/app/components/quick-entry/`, `packages/data/src/domain/assistant/`, `packages/data/src/db/schema/assistant/`, `apps/web/app/lib/assistant/`, `apps/web/app/routes/app/groups/jot/`, `apps/web/app/routes/app/groups/setup/layout/` | — |
| `med-intervals-2` | done | `med-intervals` | `packages/data/src/db/schema/medications/`, `packages/data/src/db/migrations/`, `packages/data/src/domain/sync/scrub.ts`, `packages/api/src/syncRegistry.ts`, `packages/data/src/services/medicationPassService.ts`, `packages/data/src/services/assistantActionService.ts`, `packages/api/src/connectors/tools/todaysDoses.ts`, `packages/api/src/connectors/tools/doseSchedule.ts`, `powersync/sync-config.yaml`, `apps/web/app/lib/sync/schema.ts`, `apps/web/app/lib/medications/` | Interval Med times and as-needed Med times; part 2 of B-938 (B-981) |
| `onboarding-3` | done | `onboarding-2` | `apps/web/app/lib/app-shell/setupNudges`, `apps/web/app/lib/app-shell/gettingStarted`, `apps/web/app/routes/app/groups/layout/`, `apps/web/app/routes/app/groups/settings/members/InviteSheet.tsx`, `apps/web/app/lib/care-groups/urls.ts`, `apps/web/app/lib/care-groups/members.sync.ts`, `packages/data/src/db/schema/app-shell/userPreferences.ts`, `packages/data/src/db/seeds/setupDismissed`, `apps/web/app/routes/app/groups/timeline/` | — |
| `fixes-bug` | standing | — | — | plan: plans/fixes-bug-plan.md, rules: plans/fixes-rules.md |
| `jot` | done | — | `apps/web/app/components/quick-entry/`, `apps/web/app/routes/app/layout/`, `apps/web/app/components/ui/Sheet.tsx`, `apps/web/app/components/ui/ToastView.tsx`, `apps/web/app/lib/app-shell/keyboard.ts`, `apps/web/app/app.css`, `apps/web/app/routes/app/groups/timeline/route.tsx`, `apps/web/app/routes/app/groups/timeline/timelineWithBox`, `apps/web/app/routes/app/groups/timeline/timelineWorld`, `packages/data/src/db/schema/assistant/quickEntry` | — |
| `marketing-3` | done | — | `apps/web/app/routes/marketing/sections/`, `apps/web/app/routes/marketing/home/`, `apps/web/app/routes/marketing/features/`, `apps/web/app/routes/marketing/layout/`, `apps/web/app/routes/marketing/accessibility/`, `apps/web/app/routes/marketing/contact/route.tsx`, `apps/web/app/routes/marketing/site/pages.ts`, `apps/web/app/routes/marketing/routes.ts`, `scripts/browser-checks/marketing.spec.mjs`, `docs/research/` | to write: marketing copy and site refresh (B-887, B-888, B-855, B-836, B-563, B-829); split from the held marketing topic 2026-11-28 by the user |
| `account-security` | done | — | `packages/auth/`, `packages/api/src/rateLimit.ts`, `packages/api/src/procedures.ts`, `packages/api/src/connectors/http.ts`, `packages/api/src/calendars/feed.ts`, `packages/api/src/marketing/publicForms.ts`, `packages/data/src/services/careGroupMemberService.ts`, `packages/data/src/services/careGroupInviteService.ts`, `packages/data/src/services/joinRequestService.ts`, `packages/data/src/services/connectorGrantService.ts`, `packages/data/src/services/groupAdminService.ts`, `packages/data/src/services/accountAdminService.ts`, `packages/data/src/services/adminAuditService.ts`, `packages/data/src/db/roles/`, `packages/notifications/`, `scripts/browser-checks/session-end.spec.mjs`, `scripts/browser-checks/roundtrip.spec.mjs` | to write (B-85: two-factor required for owners, admins and staff; breached-password check) · Depends on: `invites` (done); B-80 (the Devices page) first (soft) · Hot files: `packages/auth`, account settings, group settings Members, `careGroupService` and the access-code and invite flows (owners must enrol) |
| `free-limits` | done | — | `packages/data/src/services/careGroupService.ts`, `packages/data/src/services/groupLimitService.ts`, `packages/data/src/db/schema/admin/appSettings.ts`, `packages/data/src/db/schema/admin/staffRules.ts`, `packages/data/src/db/schema/admin/adminAudit.ts`, `packages/data/src/db/schema/auth/user.ts`, `packages/data/src/db/migrations/`, `packages/data/src/permissions/auth.ts`, `packages/api/src/admin/usersAdmin.ts`, `apps/web/app/routes/admin/user/` | — |
| `onboarding-2` | done | — | `apps/web/app/routes/app/groups/setup/`, `apps/web/app/lib/app-shell/groupSetup`, `apps/web/app/lib/app-shell/setupNudges`, `apps/web/app/lib/app-shell/gettingStarted`, `apps/web/app/lib/app-shell/me.ts`, `apps/web/app/routes/app/groups/layout/`, `apps/web/app/components/ui/toastQueue.ts`, `apps/web/app/routes/app/groups/timeline/GettingStartedCard.tsx`, `apps/web/app/routes/app/groups/timeline/WelcomeCard.tsx`, `apps/web/test/device.tsx`, `packages/data/src/db/schema/app-shell/userPreferences.ts`, `packages/data/src/services/userService.ts`, `packages/data/src/db/seeds/setupDismissed`, `packages/api/src/app-shell/me.ts`, `scripts/browser-checks/first-sync.spec.mjs`, `scripts/browser-checks/invites.spec.mjs`, `apps/web/app/components/providers/` | — |
| `shared-displays` | done | `todo-subtasks-3`, `tags-3` | `apps/web/app/routes/app/groups/search/`, `apps/web/app/components/entry/`, `apps/web/app/components/medications/MedicationCard.tsx`, `apps/web/app/components/medications/index.ts`, `apps/web/app/components/providers/`, `apps/web/app/components/todos/TodoRow.tsx`, `apps/web/app/components/todos/LinkToBox.tsx`, `apps/web/app/routes/app/groups/planner/`, `apps/web/app/routes/app/groups/providers/ProviderListItem.tsx`, `apps/web/app/routes/app/groups/provider/ProviderMedications.tsx`, `apps/web/app/routes/app/groups/medication/MedicationProviders.tsx`, `apps/web/app/routes/app/groups/todo/TodoLinks.tsx`, `apps/web/app/routes/app/groups/todo/TodoEntryLinks.tsx`, `apps/web/app/lib/tags/tagPicker.ts` | — |
| `connectors-3` | done | `planner-3` | `packages/api/src/connectors/tools/`, `packages/api/src/connectors/links`, `packages/api/src/connectors/readTools.int.test.ts`, `packages/api/src/connectors/mcp.int.test.ts`, `packages/api/src/connectors/protocol.test.ts`, `packages/data/src/db/schema/medications/doseRecord`, `packages/data/src/db/schema/medications/dueDoses.ts`, `packages/data/src/db/schema/medications/index.ts`, `packages/data/src/services/assistantActionService.ts`, `packages/data/src/services/medicationService.ts`, `packages/data/src/db/schema/assistant/quickEntryNewItem.ts`, `apps/web/app/components/quick-entry/quickEntryCards.ts` | to write (B-252: a connector tool to read the dosing schedule beyond today; B-253: `add_todo` can make a repeating todo) · Depends on: B-253 after `planner-2` in `dev` (last item B-248); B-252 has none · Hot files: `packages/api/src/connectors/tools/` (`todaysDoses.ts` or a new schedule tool, `writes.ts`), the server instructions |
| `orchestration-split-4` | done | `orchestration-split-3` | `scripts/loops/`, `scripts/ci/`, `scripts/project/project-data.test.mjs`, `vitest.config.ts`, `docs/agents/project-config.md` | Stage 1d of B-543, before the Risa move: the core's tests stand alone in a copy holding only the core files |
| `orchestration-split-3` | done | `orchestration-split-2` | `scripts/loops/`, `scripts/backlog/`, `scripts/ci/`, `scripts/project/`, `scripts/deploy/workflows`, `.githooks/`, `package.json`, `vitest.config.ts`, `.github/workflows/`, `docs/`, `apps/web/test/`, `risa.json` | — |
| `todo-subtasks-2` | done | `todo-subtasks` | `apps/web/app/lib/todos/todoList.ts`, `apps/web/app/lib/todos/plannerTodos.ts`, `apps/web/app/lib/todos/todoStrip.ts`, `apps/web/app/components/todos/`, `apps/web/app/routes/app/groups/todos/`, `apps/web/app/routes/app/groups/planner/`, `apps/web/app/routes/app/groups/timeline/` | — |
| `fixes-nit` | standing | — | `apps/web/app/lib/auth/`, `apps/web/app/routes/account/`, `apps/web/app/routes/sign-in.tsx`, `apps/web/app/routes/app/settings/account/` | plan: plans/fixes-nit-plan.md, rules: plans/fixes-rules.md |
| `test-time-gates` | done | `orchestration-split-2` | `scripts/loops/check-`, `scripts/loops/metrics`, `scripts/loops/land.test.mjs`, `scripts/loops/recover.test.mjs`, `scripts/loops/rotate.test.mjs`, `scripts/loops/dispatch.test.mjs`, `scripts/project/check-body`, `scripts/ci/`, `.github/workflows/ci.yml`, `vitest.config.ts`, `risa.json` | to write (B-837): time limit gates for component tests, unit tests and the local quick check (aim 5 min, warn past 5, fail past 6, slowest files on a breach), with B-772 (trim slow component tests), B-781 (check time apart from waits) and B-370 (guards the quick check always runs). Cut from fixes-tooling by the user 2026-11-26 to run first |
| `test-time-gates-2` | done | `test-time-gates` | `.github/workflows/ci.yml`, `scripts/ci/tiers`, `scripts/ci/component-durations.json`, `scripts/ci/ci.test.mjs`, `scripts/ci/shards.test.mjs`, `scripts/ci/verdict.test.mjs`, `scripts/ci/browser-job.test.mjs`, `scripts/deploy/workflows.test.mjs`, `scripts/loops/time-gate`, `scripts/loops/recover.test`, `scripts/loops/recover-`, `scripts/loops/rotate.test`, `scripts/loops/rotate-` | — |
| `tags` | done | `symptom-catalog` | `packages/data/src/db/schema/tags/`, `packages/data/src/services/todoService.ts`, `packages/api/src/syncRegistry.ts`, `powersync/sync-config.yaml`, `apps/web/app/lib/sync/schema.ts`, `apps/web/app/lib/tags/`, `apps/web/app/lib/timeline/timelineFilters.ts`, `apps/web/app/lib/timeline/timeline.sync.ts`, `apps/web/app/routes/app/groups/timeline/FilterSheet.tsx`, `apps/web/app/routes/app/groups/timeline/TimelineFilters.tsx`, `apps/web/app/routes/app/groups/timeline/TimelineEntryRow.tsx`, `apps/web/app/routes/app/groups/entry/`, `apps/web/app/routes/app/groups/todo/`, `apps/web/app/routes/app/groups/todos/`, `apps/web/app/components/todos/`, `apps/web/app/routes/app/groups/planner/`, `apps/web/app/routes/app/groups/providers/`, `apps/web/app/routes/app/groups/medications/`, `apps/web/app/routes/app/groups/search/`, `scripts/browser-checks/sync-matrix.mjs` | to write (B-548): group-wide tags on every record, filterable on each list and in search; adds a migration |
| `todo-subtasks` | done | `planner-3`, `tags` | `packages/data/src/db/schema/todos/`, `packages/data/src/services/todoService.ts`, `packages/api/src/syncRegistry.ts`, `packages/api/src/connectors/tools/listTodos.ts`, `powersync/sync-config.yaml`, `apps/web/app/lib/sync/schema.ts`, `apps/web/app/lib/todos/`, `apps/web/app/lib/app-shell/unsavedChanges.ts`, `apps/web/app/components/todos/`, `apps/web/app/routes/app/groups/todo/`, `apps/web/app/routes/app/groups/todos/`, `scripts/browser-checks/sync-matrix.mjs` | **On hold 2026-11-24: planning paused by the user to save credits while away (nothing wrong with the topic).** to write (B-550): nested todos, 3 levels in code, parent auto-completes |
| `tags-2` | done | `todo-subtasks` | `packages/data/src/db/schema/tags/`, `packages/data/src/services/tagService.ts`, `packages/data/src/db/seeds/tags`, `packages/api/src/syncRegistry.ts`, `powersync/sync-config.yaml`, `apps/web/app/lib/sync/schema.ts`, `apps/web/app/lib/tags/`, `apps/web/app/components/tags/`, `apps/web/app/components/ui/tagLook`, `apps/web/app/routes/app/groups/entry/EntryPageHeader.tsx`, `apps/web/app/routes/app/groups/todo/`, `apps/web/app/routes/app/groups/todos/edit/`, `apps/web/app/routes/app/groups/provider/`, `apps/web/app/routes/app/groups/providers/edit/`, `apps/web/app/routes/app/groups/medication/MedicationHeader.tsx`, `apps/web/app/routes/app/groups/medications/MedicationTags.tsx`, `apps/web/app/routes/app/groups/timeline/TimelineEntry`, `apps/web/app/routes/app/groups/timeline/edit/` | — |
| `todo-subtasks-3` | done | `todo-subtasks-2` | `packages/data/src/db/schema/todos/`, `packages/data/src/services/todoService.ts`, `packages/data/src/services/calendarFeedService.ts`, `packages/data/src/services/calendarSyncService.ts`, `packages/api/src/connectors/tools/upcoming.ts`, `apps/web/app/lib/todos/`, `apps/web/app/components/todos/`, `apps/web/app/routes/app/groups/todos/`, `apps/web/app/routes/app/groups/todo/`, `apps/web/app/routes/app/groups/planner/` | Subtask rework: nested view on the Todos page and the todo's page, + quick add at any level, due-date rules (B-941, B-942, B-943). Held 2026-11-27: the user approves a summary of its plan before it starts; plan by hand (pnpm prd plan), then release. |
| `todo-links` | done | `todo-subtasks-3` | `apps/web/app/lib/todos/`, `apps/web/app/components/todos/`, `apps/web/app/routes/app/groups/todos/`, `apps/web/app/routes/app/groups/todo/`, `apps/web/app/routes/app/groups/entry/EntryTodos.tsx`, `apps/web/app/routes/app/groups/entry/route.tsx`, `apps/web/app/routes/app/groups/provider/route.tsx`, `apps/web/app/routes/app/groups/medication/route.tsx`, `apps/web/app/lib/core/recentlyViewed.ts`, `apps/web/app/lib/auth/forgetUserData.ts`, `apps/web/app/lib/search/search.sync.ts`, `apps/web/app/lib/search/searchTables.sync.ts`, `packages/data/src/db/schema/search/searchDocument.ts` | Todo link picker on site search (one box, type chips and typed type, richer matching, smart empty state) and quick add todos/subtasks from linkable pages; reuses B-942's quick add |
| `fixes-tooling` | standing | `test-gates` | `packages/data/src/db/seeds/onboardingUser`, `packages/auth/src/emailChangeVerify` | plan: plans/fixes-tooling-plan.md, rules: plans/fixes-rules.md. **On hold 2026-11-24: paused by the user after wave 6 so UI fixes can run (only one fixes topic at a time).** Its tool items moved to Risa with B-543 (2026-11-27); it keeps Caretook's own tests, flakes and check rules. |
| `fixes-perf` | standing | — | — | plan: plans/fixes-perf-plan.md, rules: plans/fixes-rules.md |
| `sync-safety-2` | done | `sync-safety` | `packages/data/src/services/medicationService.ts`, `packages/data/src/services/medicationPassService.ts`, `packages/data/src/services/recipientConditionService.ts`, `packages/data/src/services/timelineEntryService.ts`, `packages/data/src/services/todoService.ts`, `packages/data/src/models/todo`, `packages/data/src/db/schema/medications/medication.ts`, `packages/api/src/syncRegistry.ts`, `apps/web/app/lib/todos/`, `apps/web/app/lib/auth/`, `apps/web/app/routes/sign-in.tsx`, `apps/web/app/lib/sync/index.ts` | planned 2026-11-25 (B-295, B-296, B-383, B-384, B-387, B-730; B-805 answered): change-entry times, repeating-todo races, sign-ins and tabs; held after two skeptic send-backs (the user split B-294 off to sync-safety-3); lift with flags=- once the assumed rows are read |
| `data-rights` | done | — | `packages/data/src/db/schema/core/scrub`, `packages/data/src/db/migrations/`, `packages/data/src/services/careGroupService`, `packages/data/src/services/careGroupInviteService`, `packages/data/src/services/joinRequestService`, `packages/data/src/services/todoService.ts`, `packages/data/src/db/schema/care-groups/careGroupConsent`, `packages/data/src/db/schema/auth/legalAcceptance`, `packages/data/src/db/schema/admin/adminAudit`, `packages/api/src/care-groups/`, `apps/web/app/lib/providers/`, `apps/web/app/lib/medications/`, `apps/web/app/lib/profiles/`, `apps/web/app/lib/todos/`, `apps/web/app/lib/timeline/entryDisplay`, `apps/web/app/lib/appointments/visitPrep`, `apps/web/app/components/entry/`, `apps/web/app/components/providers/`, `apps/web/app/routes/app/groups/entry/`, `apps/web/app/routes/app/groups/periods/`, `apps/web/app/routes/app/groups/provider/`, `apps/web/app/routes/app/groups/medication/`, `apps/web/app/routes/app/groups/profile/`, `apps/web/app/routes/app/groups/todo/`, `apps/web/app/routes/app/groups/todos/`, `apps/web/app/routes/app/groups/timeline/pass/`, `apps/web/app/routes/app/groups/settings/details/`, `scripts/browser-checks/roundtrip.spec.mjs`, `scripts/browser-checks/app-shell.spec.mjs` | plans/data-rights-prd.md; held after two plan send-backs (s49, s51), user chose the carve-out (a243) |
| `data-rights-2` | done | `data-rights`, `account-security-2` | `packages/data/src/services/accountDeletionService.ts`, `packages/data/src/services/exportService.ts`, `packages/data/src/services/careGroupMemberService.ts`, `packages/data/src/errors/care-groups.ts`, `packages/data/src/db/schema/admin/adminAudit.ts`, `packages/api/src/app-shell/`, `packages/api/src/router.ts`, `apps/web/app/routes/app/settings/account/` | Follow-on of data-rights: ownership hand-over and account deletion (B-565, B-53's account half; the user answered a239: block a last owner until hand-over or group delete), export, staff tooling, legal text and change notice, inactive-group scrub, retention sweep, Google calendar removal on delete |
| `account-security-2` | done | `account-security` | `packages/data/src/models/careGroupMember/`, `packages/data/src/services/groupAdminService.ts`, `packages/data/src/services/joinRequestService.ts`, `packages/data/src/services/careGroupInviteService.ts`, `packages/data/src/services/inviteMaker.ts`, `packages/auth/src/limits.ts`, `packages/auth/src/emails.ts`, `packages/auth/src/auth.ts`, `packages/api/src/procedures.ts`, `packages/api/src/rateLimit.ts`, `packages/api/src/callLimits`, `docs/domain/api.md` | — |
| `tags-3` | done | `tags-2` | `apps/web/app/components/tags/`, `apps/web/app/components/todos/TodoRow.tsx`, `apps/web/app/routes/app/groups/planner/UpcomingList.tsx`, `apps/web/app/routes/app/groups/providers/ProviderListItem.tsx`, `apps/web/app/routes/app/groups/medications/MedicationListItem.tsx`, `apps/web/app/components/entry/EntryActions.tsx`, `apps/web/app/lib/care-groups/urls.ts`, `apps/web/app/routes/app/groups/settings/`, `apps/web/app/routes/app/settings/account/AvatarCard.tsx`, `apps/web/app/lib/tags/`, `apps/web/app/lib/search/search.sync.ts`, `apps/web/app/routes/app/groups/search/` | — |
| `symptom-catalog-2` | done | `tags-3` | `packages/data/src/db/schema/timeline/symptomType.ts`, `packages/data/src/models/symptomType/`, `packages/data/src/services/symptomTypeService.ts`, `packages/api/src/timeline/`, `powersync/sync-config.yaml`, `apps/web/app/lib/sync/schema.ts`, `apps/web/app/lib/timeline/symptomTypes.sync.ts`, `apps/web/app/lib/timeline/symptomCatalogPage.sync.ts`, `apps/web/app/components/quick-entry/`, `apps/web/app/routes/app/groups/timeline/`, `apps/web/app/routes/app/groups/settings/`, `apps/web/app/lib/care-groups/urls.ts` | — |
| `symptom-catalog-3` | done | `symptom-catalog-2` | `packages/data/src/db/schema/timeline/symptomCatalog.ts`, `packages/data/src/services/symptomTypeService.ts`, `packages/data/src/services/timelineEntryService.ts`, `packages/data/src/services/assistantActionService.ts`, `packages/api/src/timeline/`, `apps/web/app/lib/timeline/symptomTypes.sync.ts`, `apps/web/app/lib/timeline/timeline.sync.ts`, `apps/web/app/lib/assistant/quickEntry.sync.ts`, `apps/web/app/routes/app/groups/timeline/`, `apps/web/app/routes/app/groups/settings/symptoms/` | — |
| `push-notifications` | hold | `calendars-2` | `packages/notifications/`, `apps/web/app/lib/app-shell/serviceWorker`, `scripts/build/service-worker`, `apps/web/app/routes/app/groups/settings/calendar/`, `apps/web/app/lib/calendars/`, `apps/web/app/lib/auth/session`, `apps/web/app/lib/sync/client`, `apps/web/app/routes/marketing/privacy/`, `apps/web/app/routes/marketing/health-data-privacy/`, `packages/data/src/db/schema/auth/legalRules`, `packages/data/src/db/schema/calendars/`, `packages/data/src/db/schema/notifications/`, `packages/data/src/services/calendar`, `packages/api/src/calendars/`, `packages/auth/src/authUser`, `ops/runbook.md` | to write (B-377): push notifications for event reminders; cut from calendars-2 to keep it small. Its planner asks about a web-push dependency and the push vendors. Builds on calendars-2 slice 3 (the outbox expiry) |
| `code-health` | done | `check-speed`, `orchestration-2` | `packages/data/src/db/schema/`, `packages/data/src/domain/`, `packages/data/src/services/`, `packages/data/src/db/`, `packages/data/package.json`, `package.json`, `apps/web/package.json`, `packages/*/package.json`, `pnpm-lock.yaml`, `apps/web/app/lib/profiles/`, `apps/web/app/routes/app/groups/settings/calendar/`, `scripts/project/check-areas.d/`, `scripts/build/` (slice 6`, `later: import lines across apps/web/app and packages/api)` | [PRD](code-health-prd.md), [plan](code-health-plan.md) (B-361, B-365, B-366, B-367): 6 slices, waves (1, 2, 3, 5) → 4 → 6: exact pins and a test refusing ranges, unused exports removed, the backlog lock held once and a knobs page, tests on pr/ready/review/land, pure logic moved to @caretook/data/domain, then every importer switched (slice 6, alone, after simple-mode lands; it touches import lines across apps/web/app and packages/api). No behaviour change, no migration. Follow-ons: code-health-2, code-health-3 |
| `code-health-2` | done | `code-health`, `simple-mode`, `sync-safety` | `packages/data/src/models/`, `packages/data/src/services/upserted.ts`, `packages/data/src/services/providerService.ts`, `packages/data/src/services/recipientAllergyService.ts`, `packages/data/src/services/recipientConditionService.ts`, `packages/data/src/services/carePeriodService.ts`, `packages/data/src/services/medicationService.ts`, `packages/data/src/services/medicationPassService.ts`, `packages/data/src/services/appointmentSeriesService.ts`, `packages/data/src/services/serviceLayout.test.ts` | plans/code-health-2-prd.md (B-362: soft-delete model factory, create-if-absent upsert); B-363 moved to code-health-4, the device half to code-health-3 (B-1055) |
| `code-health-3` | done | `code-health-2`, `data-rights` | `packages/data/src/models/base/`, `packages/data/test/statements.ts`, `packages/api/src/sync.ts`, `packages/api/src/syncStatements`, `apps/web/app/libLayout.test.ts`, `apps/web/app/lib/sync/schema.ts`, `apps/web/app/lib/care-periods/`, `apps/web/app/routes/app/groups/period/`, `apps/web/app/lib/core/api.ts`, `apps/web/app/lib/core/refusals`, `apps/web/app/lib/timeline/timeline.sync.ts`, `apps/web/app/lib/providers/providers.sync.ts`, `packages/data/src/services/invalid.ts`, `packages/data/src/services/serviceLayout.test.ts`, `packages/data/src/services/carePeriodService.ts`, `packages/data/src/services/providerService.ts`, `scripts/build/planRefs` | **On hold 2026-11-21: planning was burning too much Fable usage (nothing wrong with the topic; B-477).** to write (B-364, B-368, B-369), cut from code-health by its planner, 2026-11-21: device row types derived from the device schema and the layout guard refusing SQL outside *.sync.ts (17 files today), the list count only on request and the sync PATCH's round trips (that slice after sync-safety-2), plan-pointing comments (a count that may only fall, then a sweep) |
| `code-health-6` | done | `code-health-3` | `apps/web/app/libLayout.test.ts`, `apps/web/app/lib/live-notes/notes.sync.ts`, `apps/web/app/lib/tags/tags.sync.ts`, `apps/web/app/routes/app/groups/provider/loadProvider.ts`, `apps/web/app/components/todos/useLinkSearch.ts`, `apps/web/app/routes/app/groups/search/loadSearch.ts`, `apps/web/app/routes/app/groups/search/useEasyOpened.ts`, `apps/web/app/routes/app/groups/search/useSearchPage.ts`, `apps/web/app/lib/search/searchPage.sync.ts`, `apps/web/app/routes/app/groups/planner/`, `apps/web/app/lib/appointments/upcomingQueries.sync`, `apps/web/app/routes/app/groups/entry/loadEntry.ts`, `apps/web/app/routes/app/groups/entry/EntryCancelledBanner.tsx`, `apps/web/app/routes/app/groups/entry/EntryWithRow.tsx`, `apps/web/app/routes/app/groups/entry/useLiveEntry.ts`, `apps/web/app/lib/timeline/entryPage.sync.ts`, `apps/web/app/routes/app/groups/timeline/daySummary`, `apps/web/app/routes/app/groups/timeline/easy`, `apps/web/app/routes/app/groups/timeline/useTimelineData.ts`, `apps/web/app/routes/app/groups/timeline/timelineRows.ts`, `apps/web/app/routes/app/groups/timeline/removeLast.ts`, `apps/web/app/routes/app/groups/timeline/useEasyTiles.ts`, `apps/web/app/routes/app/groups/timeline/RemoveLastEntry.tsx`, `apps/web/app/routes/app/groups/timeline/edit/route.tsx`, `apps/web/app/lib/timeline/daySummary.sync.ts`, `apps/web/app/lib/timeline/easyEntries.sync.ts`, `apps/web/app/lib/timeline/timelineDays.ts`, `apps/web/app/lib/timeline/timeline.sync.ts`, `apps/web/app/routes/app/groups/todo/loadTodo.ts`, `apps/web/app/routes/app/groups/todos/new/route.tsx`, `apps/web/app/lib/todos/todos.sync.ts` | — |
| `code-health-7` | done | `code-health-3`, `contract-migrations`, `code-health-6` | `apps/web/app/lib/core/refusals.test.ts`, `apps/web/app/lib/appointments/appointments.sync.ts`, `apps/web/app/lib/appointments/series.sync.ts`, `apps/web/app/lib/care-periods/carePeriods.sync.ts`, `apps/web/app/lib/assistant/quickEntry.sync.ts`, `apps/web/app/lib/profiles/conditions.sync.ts`, `apps/web/app/lib/todos/entryTodos.sync.ts`, `apps/web/app/lib/tags/tags.sync.ts`, `apps/web/app/lib/todos/todos.sync.ts`, `packages/data/src/services/upserted.ts`, `packages/data/src/services/upserted.int.test.ts`, `packages/data/src/services/todoService.ts`, `packages/data/src/services/serviceLayout.test.ts` | — |
| `code-health-8` | done | `code-health-3` | `scripts/build/planRefs.test.mjs` | — |
| `code-health-12` | done | `code-health-8` | `scripts/build/planRefs.test.mjs` | packages/ half of the plan-reference comment sweep (B-1090) |
| `code-health-13` | done | `code-health-12` | `scripts/build/planRefs.test.mjs`, `packages/data/src/domain/`, `packages/data/src/errors/`, `packages/data/src/google/`, `packages/data/src/permissions/`, `packages/data/src/utils/`, `packages/data/src/services/`, `apps/web/app/lib/medications/` | — |
| `code-health-4` | done | `simple-mode` | `packages/data/src/constants/roles.ts`, `packages/data/src/constants/roleCopies.test.ts`, `packages/data/src/domain/todos/todoRules.ts`, `packages/data/scripts/googleSmoke.ts`, `packages/notifications/src/templates/groupInvite.tsx`, `packages/notifications/src/templates/joinRequests.tsx`, `packages/notifications/src/templates/staffGroupChange.tsx`, `apps/web/app/lib/app-shell/groupSetup.ts`, `apps/web/app/routes/app/groups/layout/setupRedirect.ts`, `apps/web/app/routes/app/groups/settings/assistants/assistants.ts`, `apps/web/app/routes/app/groups/settings/groupSettings.ts`, `apps/web/app/routes/app/groups/settings/members/invites.ts`, `apps/web/app/routes/app/groups/timeline/InviteSomeoneCard.tsx`, `apps/web/app/routes/admin/group/`, `apps/web/app/routes/connectors/connect/ConnectConsent.tsx`, `scripts/eslint/`, `eslint.config.js` | to write (B-363), cut from code-health-2 by its planner, 2026-11-28; the planner's findings are in plans/code-health-2-prd.md Notes. The call-site sweep touches data-rights' and account-security-2's hot files: that part waits for both. |
| `code-health-5` | done | `code-health-4`, `data-rights`, `account-security-2` | `packages/data/src/services/careGroupMemberService.ts`, `packages/data/src/services/careGroupInviteService.ts`, `packages/data/src/services/careGroupService.ts`, `packages/data/src/services/groupAdminService.ts`, `packages/data/src/services/assistantRequestService.ts`, `packages/data/src/services/calendarSettingService.ts`, `packages/api/src/connectors/connect.ts`, `packages/api/src/connectors/tools/groupOverview.ts`, `packages/api/src/connectors/mcp.int.test.ts`, `apps/web/app/routes/app/groups/settings/details/route.tsx`, `apps/web/app/routes/app/groups/profile/profileWorld.tsx`, `scripts/eslint/role-guard.mjs`, `scripts/eslint/rules.test.mjs` | The services' and API's role-name sweep (B-1060), cut from code-health-4 |
| `contract-migrations` | done | `data-rights` | `packages/data/src/db/migrations/`, `packages/data/src/services/todoService.ts`, `packages/data/src/services/entryTodoService.ts`, `packages/data/src/services/timelineEntryService.ts`, `packages/data/src/services/appointmentSeriesService.ts`, `packages/data/src/db/schema/appointments/appointmentSeries.ts`, `packages/data/src/db/schema/care-groups/`, `packages/data/src/permissions/care-groups.ts`, `packages/data/src/db/roles/rolesSql.ts`, `packages/api/src/syncRegistry.ts`, `powersync/sync-config.yaml` | **On hold 2026-11-21: planning was burning too much Fable usage (nothing wrong with the topic; B-477).** Contract steps tracked from fixes-nit (B-379): B-455, B-456, B-457. Migrations: run alone in its wave. To write. |
| `contract-migrations-2` | done | `contract-migrations`, `code-health-4`, `free-limits-2` | `packages/data/src/db/migrations/`, `packages/data/src/db/roles/rolesSql.ts`, `packages/data/src/db/roles/roles.int.test.ts`, `packages/data/src/db/schema/todos/todo.ts`, `packages/data/src/domain/appointments/todoRepeat`, `packages/data/src/domain/todos/todoRules.ts`, `packages/data/src/domain/sync/scrub.ts`, `packages/data/src/db/seeds/todos.ts`, `packages/data/src/db/seeds/tedderFamily.ts`, `apps/web/app/lib/todos/todos.sync.ts`, `packages/api/src/syncEventTodos.int.test.ts` | — |
| `contract-migrations-3` | done | `contract-migrations-2`, `quick-entry-4`, `code-health-7` | `packages/data/src/db/migrations/`, `packages/data/src/db/roles/rolesSql.ts`, `packages/data/src/db/roles/roles.int.test.ts`, `packages/data/src/services/todo.int.test.ts`, `packages/data/src/services/entryTodo.int.test.ts`, `apps/web/app/lib/sync/schema.ts`, `apps/web/app/lib/todos/todos.sync.ts`, `apps/web/app/lib/todos/entryTodos.sync.ts`, `apps/web/app/lib/assistant/quickEntry.sync.ts`, `apps/web/app/lib/timeline/timeline.sync.ts`, `apps/web/app/lib/appointments/appointments.sync.ts`, `packages/api/src/syncRegistry.test.ts` | — |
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
| `marketing-4` | done | `care-booklet` | `apps/web/app/routes/marketing/features/content`, `apps/web/app/routes/marketing/home/content`, `apps/web/app/routes/marketing/faq/content` | Marketing for the printed care booklet (B-1035), once care-booklet lands. Describe two-way (written notes coming back through a connected AI) only for sheets whose read-back has shipped: the weekly medication sheet (B-917) now, the rest with care-booklet-2. **The user reviews and approves the copy during planning:** the planner files an ask (--waits) with each proposed page change and its draft text, and lands the plan only after the user approves. |
| `care-booklet-2` | — | `care-booklet`, `care-booklet-3` | — | Connector read-back: a member's AI reads photos of the hand-filled todo sheet (B-1026) and the booklet's write-in sheets (B-1034). Also the medication chart's time given and whole Med time marks (B-1169) with their read-back (B-1170). Guide pages (B-919) moved to care-booklet-guides 2026-11-29. |
| `med-intervals` | done | `connectors-3` | `packages/data/src/db/schema/medications/`, `apps/web/app/lib/medications/`, `apps/web/app/routes/app/groups/medications/`, `packages/data/src/services/assistantActionService.ts`, `packages/data/src/services/medicationService.ts`, `packages/api/src/connectors/tools/` | Every-N-hours schedules for medications and Med times (B-938). |
| `i18n` | alone | `simple-mode` | `apps/web/app/components/`, `apps/web/app/lib/core/format.ts`, `packages/data/`, `apps/web/app/root.tsx`, `packages/notifications/`, `pnpm-workspace.yaml`, `scripts/build/budget.json` | [PRD](i18n-prd.md), [plan](i18n-plan.md): 11 slices, waves 1 → 2 → (3, 4, 5, 6) → (7, 8, 9, 10) → 11: a per-user language (English and Spanish, AI-drafted, review before launch) in `user.preferences` with a cookie for server rendering; typed catalogs on `i18next` and `react-i18next`; format helpers, error codes and label maps take the language; the app swept area by area; emails, the invite's language, calendar text and the public site at `/es/`; a lint rule against literal text (`eslint-plugin-i18next`, dev). Quick entry is a plain box for non-English users; search matching, the connector and `/admin` stay English (B-209). Slice 8 adds a migration (one nullable invite column); three dependencies approved 2026-11-21; slice 1 needs a stack. **Ready to start** once its start condition holds · Depends on: `list-filters` (last item B-249), `planner-2` (last item B-248), the current `quick-fixes` wave and `simple-mode` (last items B-221, B-400) in `dev`; **runs alone** (tooling-only work beside it) · Hot files: every user-facing string: all `/app`, sign-in and marketing routes, `components/`, `lib/core/format.ts` and the other format helpers, the label maps in `packages/data` schema, `userPreferences.ts`, `root.tsx`, the service worker, `packages/notifications` templates and registry, the invite schema and service, `calendarText.ts`, ESLint config, `pnpm-workspace.yaml`, `scripts/build/budget.json` |
| `tags-4` | done | `tags-3` | `apps/web/app/routes/app/groups/planner/`, `apps/web/app/lib/appointments/urls.ts`, `apps/web/app/lib/tags/tagItems`, `apps/web/app/lib/search/search.sync.ts`, `apps/web/app/routes/app/groups/search/loadSearch.ts`, `apps/web/app/routes/app/groups/search/EntryResultItem.tsx`, `apps/web/app/routes/app/groups/search/ProviderResultItem.tsx`, `packages/data/src/db/schema/app-shell/userPreferences.ts`, `packages/data/src/db/schema/schemaExports.test.ts`, `packages/api/src/app-shell/me.ts`, `packages/api/src/router.int.test.ts`, `apps/web/app/lib/app-shell/me.ts` | — |
| `todo-links-2` | done | `todo-links` | `apps/web/app/lib/todos/todoView`, `apps/web/app/lib/todos/todoTreeView`, `apps/web/app/lib/todos/todoSheets`, `apps/web/app/routes/app/groups/todos/`, `apps/web/app/routes/app/groups/planner/` | — |
| `free-limits-2` | done | `account-security`, `free-limits` | `packages/auth/src/tickets.ts`, `packages/auth/src/limits.ts`, `packages/data/src/db/schema/auth/`, `packages/data/src/db/schema/care-groups/inviteRules.ts`, `packages/data/src/db/migrations/`, `packages/api/src/callLimits.ts`, `packages/api/src/care-groups/groups.ts`, `scripts/browser-checks/invites.spec.mjs` | — |
| `quick-entry-3` | done | — | `apps/web/app/routes/app/layout/`, `apps/web/app/routes/app/groups/layout/`, `apps/web/app/components/quick-entry/`, `apps/web/app/lib/assistant/runCommand`, `packages/data/src/domain/assistant/`, `packages/data/src/db/schema/assistant/quickEntry.ts` | — |
| `quick-entry-find` | hold (2026-11-29: the user holds Jot's advanced commands (find, go to, undo/fix, act on existing) to discuss with alpha testers) | `quick-entry-3` | — | — |
| `jot-search-filter` | hold (2026-11-29: User wants to think more and discuss with alpha testers) | `quick-entry-find` | — | — |
| `undo-first` | done | `quick-entry-3` | `apps/web/app/lib/app-shell/recentActions`, `apps/web/app/lib/todos/`, `apps/web/app/components/todos/`, `apps/web/app/lib/medications/passUndo`, `apps/web/app/lib/timeline/timeline.sync.ts`, `apps/web/app/components/entry/useEntryRemoval`, `apps/web/app/routes/app/groups/entry/EntryPageHeader.tsx`, `apps/web/app/routes/app/groups/timeline/TimelineEntryList.tsx`, `apps/web/app/lib/auth/forgetUserData.ts`, `packages/data/src/models/base/softDeleteModel.ts`, `packages/data/src/models/timelineEntry/`, `packages/data/src/services/timelineEntryService.ts`, `packages/data/src/services/todoService.ts`, `packages/data/src/domain/todos/todoTree.ts`, `packages/api/src/syncRegistry.ts`, `packages/api/src/connectors/tools/listTodos.ts` | — |
| `account-security-3` | done | `account-security-2` | `packages/data/src/services/userService.ts`, `packages/api/src/app-shell/me.ts`, `packages/api/src/callLimits.ts`, `packages/api/src/rateLimit.ts`, `packages/api/src/calendars/googleRoutes.ts`, `packages/api/src/connectors/connect.ts`, `packages/auth/src/auth.ts`, `packages/auth/src/sessionsEnded.ts`, `apps/web/app/routes/app/settings/account/`, `apps/web/app/lib/auth/session.ts`, `apps/web/app/.server/connectors.ts` | — |
| `account-security-4` | done | `account-security-3` | `packages/data/src/db/schema/auth/`, `packages/data/src/permissions/auth.ts`, `packages/data/src/db/roles/personalAccess.ts`, `packages/data/src/db/migrations/`, `packages/auth/src/auth.ts`, `packages/auth/src/twoFactorGate.ts`, `packages/auth/src/client.ts`, `apps/web/app/routes/app/settings/account/`, `apps/web/app/lib/auth/session.ts`, `apps/web/app/routes/sign-in.tsx`, `apps/web/app/lib/auth/authMessages.ts`, `packages/data/src/services/accountAdminService.ts`, `packages/data/src/db/schema/admin/adminAudit.ts`, `packages/api/src/admin/usersAdmin.ts`, `packages/api/src/callLimits.ts`, `apps/web/app/routes/admin/user/` | — |
| `account-security-5` | done | `account-security-4` | `packages/notifications/src/registry.ts`, `packages/notifications/src/outbox.ts`, `packages/notifications/src/templates/`, `packages/auth/src/auth.ts`, `packages/auth/src/emails.ts`, `packages/auth/src/emailChange.ts`, `packages/auth/src/twoFactorGate.ts`, `packages/api/src/callLimits.ts`, `apps/web/app/routes/app/settings/account/`, `apps/web/app/routes/account/verify-email/`, `apps/web/app/lib/auth/authMessages.ts` | email change, cut from B-338; design in plans/account-security-3-prd.md Notes |
| `connectors-6` | done | `account-security-2` | `packages/data/src/services/connectorGrantService.ts`, `packages/data/src/models/connectorGrant/`, `packages/data/src/db/schema/connectors/`, `packages/api/src/connectors/protocol.ts`, `packages/api/src/connectors/http.ts`, `packages/api/src/connectors/connect.ts`, `packages/api/src/connectors/testing.ts`, `packages/api/src/connectors/registry.ts`, `packages/api/src/connectors/tools/index.ts`, `apps/web/app/routes/connectors/connect/`, `apps/web/app/routes/marketing/privacy/content.ts`, `apps/web/app/routes/marketing/health-data-privacy/content.ts` | — |
| `care-booklet-3` | done | `care-booklet`, `med-intervals` | `apps/web/app/routes/app/groups/booklet/`, `apps/web/app/lib/booklet/` | — |
| `data-rights-3` | — | `data-rights-2` | — | — |
| `code-health-9` | done | `code-health-6`, `med-intervals` | `apps/web/app/libLayout.test.ts`, `apps/web/app/lib/care-groups/members.sync.ts`, `apps/web/app/lib/care-groups/useMemberLooks.tsx`, `apps/web/app/lib/care-groups/memberLooks.sync.ts`, `apps/web/app/routes/app/groups/timeline/InviteSomeoneCard.tsx`, `apps/web/app/routes/app/groups/medication/loadMedication.ts`, `apps/web/app/routes/app/groups/timeline/pass/route.tsx`, `apps/web/app/lib/medications/allergies.sync.ts`, `apps/web/app/lib/medications/medicationPasses.sync.ts`, `apps/web/app/lib/medications/medications.sync.ts`, `apps/web/app/lib/medications/medicationFormData.ts`, `apps/web/app/lib/medications/medicationStatusForm.ts`, `apps/web/app/lib/core/refusals.test.ts`, `apps/web/app/lib/core/revalidate`, `packages/data/src/services/medicationService.ts`, `packages/data/src/services/serviceLayout.test.ts`, `apps/web/app/routes/app/groups/medications/new/`, `apps/web/app/routes/app/groups/medications/edit/`, `apps/web/app/routes/app/groups/medications/passes/new/` | — |
| `code-health-10` | done | `code-health-9` | `apps/web/app/routes/app/groups/profile/allergies/`, `apps/web/app/routes/app/groups/profile/basics/`, `apps/web/app/routes/app/groups/profile/contact/`, `apps/web/app/routes/app/groups/profile/emergency/`, `apps/web/app/routes/app/groups/profile/insurance/`, `apps/web/app/routes/app/groups/profile/conditions/`, `apps/web/app/routes/app/groups/provider/route.tsx`, `apps/web/app/routes/app/groups/providers/new/`, `apps/web/app/routes/app/groups/providers/edit/`, `apps/web/app/routes/app/groups/providers/import/`, `apps/web/app/routes/app/groups/setup/`, `apps/web/app/routes/app/groups/todo/route.tsx`, `apps/web/app/routes/app/groups/todos/new/`, `apps/web/app/routes/app/groups/todos/edit/`, `apps/web/app/routes/app/groups/medication/route.tsx`, `apps/web/app/routes/app/groups/period/route.tsx`, `apps/web/app/routes/app/groups/periods/new/`, `apps/web/app/routes/app/groups/periods/edit/`, `apps/web/app/routes/shouldRevalidate.test.ts` | — |
| `code-health-15` | done | `code-health-6` | `apps/web/app/lib/core/contactForm.ts`, `apps/web/app/lib/providers/providerFormData.ts`, `apps/web/app/lib/care-periods/periodFormData.ts`, `apps/web/app/lib/profiles/memberContact.ts`, `apps/web/app/routes/app/groups/profile/detailsFormData.ts`, `apps/web/app/routes/app/groups/profile/basicsFormData.ts`, `apps/web/app/routes/app/groups/todos/todoFormData.ts`, `apps/web/app/routes/admin/user/accountActions.ts`, `apps/web/app/routes/admin/user/helpActions.ts`, `apps/web/app/routes/admin/suppressions/suppressionsData.ts`, `apps/web/app/routes/app/settings/devices/devices.ts`, `apps/web/app/routes/app/groups/settings/assistants/assistants.ts`, `apps/web/app/routes/app/home/route.tsx`, `apps/web/app/routes/marketing/sections/PublicForm.tsx`, `apps/web/app/formReads.test.ts` | — |
| `code-health-11` | — | `code-health-6` | — | — |
| `risa-pin` | done | — | — | — |
| `ci-flakes` | hold (2026-11-29: parked flakes out of fixes-tooling so the standing run stops restarting idle; release on the user's word) | — | — | Parked CI flakes and test-gate gaps; release on the user's word |
| `entry-members` | — | — | — | Members on timeline entries with roles (B-1130); planner-slots builds on it |
| `planner-slots` | — | `entry-members` | — | Open slots, I'll take it, Needs someone and Assigned to me filters |
| `shift-scheduling` | hold (2026-11-29: brainstorm; design after open slots have been used a while (user, 2026-11-29)) | `planner-slots` | — | Brainstorm only |
| `card-avatars` | hold (2026-11-29: design it with the user in an interactive session, not by an unattended planner (user, 2026-11-29)) | — | — | — |
| `undo-first-2` | — | `undo-first` | — | — |
| `care-booklet-4` | — | `care-booklet-3`, `med-intervals-4` | — | — |
| `account-security-6` | — | `account-security-4` | — | — |
| `code-health-14` | — | `code-health-9` | — | — |
| `med-intervals-3` | — | `med-intervals-2` | — | — |
| `med-intervals-4` | — | `med-intervals-3` | — | — |
| `onboarding-4` | — | `onboarding-3`, `code-health-10` | — | — |
| `quick-entry-5` | — | `quick-entry-4` | — | — |
| `care-booklet-guides` | hold (2026-11-29: needs a guide content source; WAY off (user, 2026-11-26)) | `care-booklet`, `care-booklet-3` | — | Printed medication guide pages (B-919), split from care-booklet-2 on the user's word 2026-11-29: needs a source for guide content (vendor or member-written) and a look at what we may print. WAY off (user, 2026-11-26). |
| `jot-parser` | hold | — | — | — |

## Summary

<!-- Generated by `risa backlog` on every write: don't edit this table by hand. -->

| Id | Type | Status | PRD | Owner | Title |
| -- | ---- | ------ | --- | ----- | ----- |
| B-33 | plan | triaged | hosting |  | Production hosting and launch: hosted Postgres, production migrations, PowerSync Cloud, Vercel deploy, staging environment |
| B-40 | chore | triaged | hosting |  | Real app screenshots for the marketing site before launch |
| B-52 | feature | landed | data-rights-2 | prd/data-rights-2 | Ability to download all data from the app to a file for backup or transfer to another device. |
| B-53 | feature | landed | data-rights-2 | prd/data-rights-2 | Ability to delete ALL data from the app. |
| B-54 | feature | triaged | marketing |  | privacy policy and terms of service. |
| B-56 | feature | triaged | documents |  | ability to upload photos of patient drivers license, insurance card, DNR, etc. |
| B-145 | question | triaged | encryption |  | Encrypt the device's local copy? SQLite and the cached user in `localStorage` are unencrypted, for… |
| B-183 | chore | triaged | hosting |  | Mask manual Actions' inputs in public run logs before production (staff emails, Database access and Rotate JWT keys reasons) |
| B-196 | feature | triaged | connectors-4 |  | List Caretook in Anthropic's connector directory and ChatGPT's apps directory, for one-click connecting |
| B-209 | feature | triaged | i18n |  | react-i18next or some other internationalization library to support multiple languages for all text… |
| B-325 | change | triaged | hosting |  | Native readiness: no top safe-area inset on the header or sticky day headers (viewport-fit=cover), and /app is a blank page on cold start for up to about 4 s (HydrateFallback returns null) |
| B-343 | bug | triaged | hosting |  | The break-glass database grant (pnpm db:access grant) very likely fails on Neon: it sends a SCRAM verifier, which the runbook records Neon rejecting |
| B-344 | bug | landed | fixes-bug | prd/fixes-bug | The migrator can silently skip a migration whose journal timestamp is older than the last applied one; nothing guards it |
| B-345 | bug | landed | fixes-bug | prd/fixes-bug | No lock_timeout, statement_timeout or idle_in_transaction_session_timeout anywhere: a migration queued behind a PowerSync snapshot blocks every query on that table |
| B-346 | bug | landed | fixes-bug | prd/fixes-bug | Staging's self-check and mail allowlist fail open when APP_ENV is missing or mistyped in Vercel |
| B-347 | change | triaged | hosting |  | Deploy order: migrate, roles and sync config run before vercel build, so a build failure leaves the database ahead of the code; a smoke failure has no rollback |
| B-348 | chore | triaged | hosting |  | Purge what is never purged: expired session rows (IP, user agent), expired OAuth access and refresh tokens, failed outbox rows, unused oauth_client rows |
| B-349 | bug | landed | fixes-bug | prd/fixes-bug | packages/data/scripts/run.ts prints the raw failure cause to public Action logs (query params: staff emails, reasons, seed password hashes) |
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
| B-565 | feature | landed | data-rights-2 | prd/data-rights-2 | Ownership transfer: a last owner can hand a care group to another member |
| B-750 | bug | triaged | ci-flakes |  | Second-zone failures past the filing cap: test files that fail in America/New_York beyond the release tier's 10 filings |
| B-752 | bug | triaged | ci-flakes | prd/fixes-bug | timelineJump.browser.test.tsx can hang a components shard in CI |
| B-759 | feature | triaged | onboarding-4 |  | Install-the-app tip on mobile browsers: a step in onboarding, then a dismissable tip at sign-in until installed or 'never show again' |
| B-795 | chore | triaged |  |  | Clean Caretook's history of the orchestration tooling and its bloat |
| B-831 | feature | triaged | data-rights-3 |  | Inactive group scrub: a care group with no member sign-in for X days gets a cycle of reminder emails, then its data is scrubbed automatically |
| B-853 | chore | triaged | marketing |  | Connect ChatGPT (Developer mode) and Claude to a care group by hand on staging before the marketing link is shared |
| B-854 | chore | triaged | marketing |  | Confirm Google OAuth verification before the marketing link is shared (Google Calendar connect works only for test users until then) |
| B-896 | feature | landed | quick-entry-4 | prd/quick-entry-4 | Quick entry cheat sheet and vocabulary pages, linked from quick entry (and onboarding), so people learn everything it understands without guessing; just before launch |
| B-919 | feature | triaged | care-booklet-guides |  | Printed medication guide page for each medication, as booklet pages |
| B-938 | feature | in-progress | med-intervals | prd/med-intervals | Interval schedules for medications and Med times: every N hours, changed often (hospice: PRN, then every 6 h, 4 h, 3 h), each next dose due from the last due time or from when it was given |
| B-977 | feature | triaged | hosting |  | Human deploy path run from GitHub: a workflow_dispatch 'Deploy to staging' (cut a release candidate from dev, run the candidate tier, promote on green) and 'Deploy to production' (staging to main PR, release gate, merge), today only the local risa ci candidate cut / promote and pnpm prd ci release |
| B-981 | feature | in-progress | med-intervals-2 | prd/med-intervals-2 | Interval Med times: a Med time every N hours (from due or given) so a group's frequency changes in one edit, and as-needed Med times (B-938 part 2) |
| B-1014 | feature | triaged | documents |  | Per-user storage quota for document uploads: total bytes per user (and per group) on free, checked… |
| B-1026 | feature | triaged | care-booklet-2 |  | Connector: a member's AI reads a photo of a hand-filled printed todo sheet and applies it (ticks done, adds new todos), adding only what isn't already there |
| B-1028 | feature | triaged | care-booklet-4 |  | Printed as-needed dose log: time given, dose, reason and whether it helped, with each medicine's minimum gap printed, as a care booklet page |
| B-1032 | feature | triaged | care-booklet-4 |  | Printed daily routine and preferences sheet from the profile (meals, mobility, sleep, likes and dislikes), as a care booklet page |
| B-1034 | feature | triaged | care-booklet-2 |  | Connector: a member's AI reads photos of the booklet's write-in sheets (Timeline sheet, as-needed dose log, visit notes, medication changes) and applies them, adding only what isn't already there; medication changes wait for a member to confirm |
| B-1040 | change | triaged | undo-first-2 |  | Act first, Undo after, app-wide: reversible actions run without a confirm, a longer Undo and a recent actions list to roll back; only irreversible or high-stakes actions still ask |
| B-1041 | feature | triaged | quick-entry-find |  | Quick entry undo and fix commands: 'undo', 'undo that', 'change that to …', 'delete that' |
| B-1042 | feature | triaged | quick-entry-find |  | Quick entry acts on existing things: 'done <todo>', 'skip <pass>', 'tag that <tag>', 'move <event> to <time>' |
| B-1043 | feature | triaged | quick-entry-find |  | Quick entry find, switch and contact: 'find <text>' opens search, 'switch to <group>', 'call <provider>' opens the dialer |
| B-1044 | feature | triaged | quick-entry-find |  | Quick entry 'go to <provider or medication>' by name (after moving the parser's name matchers into the assistant domain) |
| B-1046 | bug | in-progress | fixes-bug | prd/fixes-bug | Timeline sometimes renders blank: only the Today header and vitals summary show, the rest of the… |
| B-1063 | chore | landed | contract-migrations-3 | prd/contract-migrations-3 | Drop the todo.event_id column and take todo off REPLICATION_WHOLE_TABLES |
| B-1075 | change | triaged | code-health-14 |  | Derive the remaining hand-typed device row types (about 84) from the device schema with code-health-3's DeviceRow helper |
| B-1076 | change | landed | code-health-7 | prd/code-health-7 | Device writers onto the shared refuse, invalid and canWrite (medications, todos, tags, appointments, assistant, entry todos, conditions, care periods): empties code-health-3's refusals guard |
| B-1077 | change | triaged | code-health-11 |  | Services onto the one invalid (about 23 left): empties code-health-3's invalid guard in serviceLayout.test.ts |
| B-1079 | change | landed | code-health-7 | prd/code-health-7 | todoService's upsert onto createIfAbsent (empties serviceLayout.test.ts's todoService exception) |
| B-1092 | feature | triaged | jot-search-filter |  | Jot can search and filter the timeline by symptoms, medication doses, or any other filter we can… |
| B-1093 | feature | triaged | jot-search-filter |  | Jot can search anything, not just filter; may need a keyword to trigger search |
| B-1109 | bug | staging | fixes-bug |  | CI: scripts/project/project-data.test.mjs: this checkout's project data passes the tool's project-data check fails on d… |
| B-1120 | bug | staging | fixes-bug | prd/fixes-bug | Weekly sheet lays out each day by the present schedule only, not the timing that day had, so a mid-week schedule change (clock or interval) prints wrong lines for the earlier days |
| B-1121 | change | staging | fixes-ui | prd/fixes-ui | Name Jot in the marketing copy: the features page's quick-entry section and the home page's one-line logging line say Jot (B-1083's marketing half) |
| B-1123 | chore | landed | contract-migrations-3 | prd/contract-migrations-3 | Take todo.event_id out of the device schema (apps/web/app/lib/sync/schema.ts), TodoRow and LocalTodo in todos.sync.ts, the browser-test fixtures and DEVICE_ONLY_COLUMNS in syncRegistry.test.ts |
| B-1125 | bug | staging | fixes-bug | prd/fixes-bug | Todo Undo toast closed with its x: a tick within 10 s still joins the old offer and reads 'Done: 2 to-dos' |
| B-1126 | bug | staging | fixes-ui | prd/fixes-ui | Jot window jumps up and cuts off its top when the keyboard opens (installed PWA only) |
| B-1128 | bug | staging | fixes-ui | prd/fixes-ui | Jot doesn't focus its input on open; the user should be able to type at once |
| B-1129 | change | triaged | hotfix-jot-nav |  | Tab bar and Jot, design pass 4: tinted inset active tab, Fable's timeline icon and Jot mark,… |
| B-1130 | feature | triaged | entry-members |  | Members on timeline entries with roles: a group role catalog (defaults Going, Driver, With, Phone support, Gave, Assisted, Measured; members add their own), shown as member chips in the With row beside providers; @-mentioning a member in a live note adds them as With |
| B-1131 | feature | triaged | planner-slots |  | Open slots on events: a role with nobody in it ('Driver needed'), an 'I'll take it' button that fills it with you, slots per occurrence on repeating events; Planner filters 'Needs someone' and 'Assigned to me' (events I'm on plus my todos); Today card lines 'Your next' and 'N events need a driver' |
| B-1132 | plan | triaged | shift-scheduling |  | Shift scheduling in the Planner: blocks of time to cover, members signing up for shifts, a week view of the gaps (brainstorm) |
| B-1133 | plan | triaged | card-avatars |  | Avatars on cards: work out with the user what an avatar on an event card or timeline row means (who added it, who's assigned, who was there) and how to show each, in an interactive session |
| B-1135 | bug | staging | fixes-bug | prd/fixes-bug | Reset staging fails: the wipe deletes from admin_audit_log, which the app role can't DELETE since the audit log went append-only (B-332); keep APP_APPEND_ONLY_TABLES out of the wipe |
| B-1136 | change | staging | fixes-ui | prd/fixes-ui | Pull to refresh: pin the spinner to the body so it shows above the fold; set the body background… |
| B-1138 | change | staging | fixes-ui | prd/fixes-ui | Top nav header sticky on scroll, shrinking a bit with smooth motion once the user starts scrolling;… |
| B-1139 | bug | staging | fixes-ui | prd/fixes-ui | New version reload prompt sits too high on every screen size |
| B-1140 | bug | staging | fixes-ui | prd/fixes-ui | Jot first open is still too slow after B-1127's fix |
| B-1141 | change | triaged | undo-first-2 |  | Act first, Undo after, part 2: the recent actions list, the other deletes act first (medication, pass, provider, care period, allergy, condition, Remove my last entry, a series's This and later, the planner's entry delete), Undo of an edit, quick entry sheet closes on Save with the toast Undo, the parent todo tick (ask a544) |
| B-1142 | feature | landed | account-security-5 | prd/account-security-5 | Account settings: change your email (current inbox approves, new inbox confirms); cut from B-338 |
| B-1143 | change | staging | fixes-ui | prd/fixes-ui | The /app header's buttons (search, group menu, account menu) are 32px tall, under the 44px tap target |
| B-1144 | bug | staging | fixes-ui | prd/fixes-ui | Sign-out browser check (session-end) flaked on the staging candidate: tapping a row's kind filter… |
| B-1145 | change | staging | fixes-ui | prd/fixes-ui | Timeline rows: the ⋯ menu sits above the author's avatar in both looks (Condensed puts it to the… |
| B-1146 | feature | triaged | med-intervals-4 |  | As-needed medications: a minimum hours between doses (e.g. at least 4 h), shown on Today and the… |
| B-1147 | bug | staging | fixes-ui | prd/fixes-ui | Jot dialog: the label and close X should sit in the modal's top padding, so the 'Jot down what… |
| B-1148 | bug | staging | fixes-bug | prd/fixes-bug | Jot symptom/vitals parsing misses a unit before the number or with no space: 'bpm 97' and 'bpm97'… |
| B-1149 | bug | landed | fixes-bug | prd/fixes-bug | Printed to-do list (care booklet): nested to-dos' indents look wrong; every depth should print a… |
| B-1150 | change | staging | fixes-ui | prd/fixes-ui | Care booklet contacts page: 'Call first' and 'Care team' side by side, Call first the left column… |
| B-1151 | feature | triaged | account-security-6 |  | Two-factor required for owners, admins and staff (group creation, promotion, a grace period); breached-password check on sign-up, password change and reset; notice emails for two-factor on, off or reset; cut from B-85 |
| B-1152 | feature | triaged | account-security-6 |  | QR code on the two-factor setup card (needs a new dependency, the user's approval); cut from B-85 |
| B-1153 | change | staging | fixes-ui | prd/fixes-ui | Hide Jot from Viewers: no Jot tab in the phone footer nav and no fixed Jot button (bottom right) on tablet and desktop, and its / and Cmd/Ctrl+K shortcuts off; today they see it and get the reader refusal |
| B-1154 | change | staging | fixes-ui | prd/fixes-ui | Pull to refresh on phones: the header and footer navs stay fixed while the page pulls down, which… |
| B-1156 | bug | landed | fixes-tooling | prd/fixes-tooling | CI flake: apps/web/app/routes/app/groups/medications/print/print.browser.test.tsx: the weekly chart Next, Previous and … |
| B-1157 | change | landed | fixes-ui | prd/fixes-ui | Hide the empty Timeline's 'Add an entry' button from Viewers: it opens Jot, where they get the reader refusal |
| B-1158 | chore | in-progress | fixes-nit | prd/fixes-nit | Share useSubmitOnce: lift it out of routes/account/AuthCard.tsx so the two-factor card uses it instead of its own busy guard |
| B-1159 | feature | triaged | med-intervals-3 |  | Interval Med times, part 3: one current-round rule (due now, else the next) for the lookups that pick a round by passId alone (give_pass passDoses, the device's quick-entry give-pass, useQuickEntryPasses, the Dose sheet's asked, log_past_doses roundOf), and the Med time form's Every few hours (B-981, split by the user a561) |
| B-1160 | feature | triaged | med-intervals-4 |  | As-needed Med times: a Med time given as needed, its medications together (B-981's other half, split by the user a561) |
| B-1161 | bug | landed | fixes-ui | prd/fixes-ui | Sign-in two-factor step: a locked account (ACCOUNT_TEMPORARILY_LOCKED, 15 minutes) shows the generic 'wait a minute' message |
| B-1162 | change | landed | code-health-15 | prd/code-health-15 | FormData text reads onto core/form.ts formString: the local text helpers in contactForm, periodFormData, providerFormData, todoFormData, detailsFormData, basicsFormData, helpActions, accountActions, suppressionsData, and the inline typeof reads in devices, assistants, home route, memberContact, PublicForm |
| B-1164 | bug | landed | fixes-bug | prd/fixes-bug | Connector read tools leave record ids (and nextCursor) out of their text, so an assistant that reads only text can't append, update, tag or page |
| B-1165 | bug | landed | fixes-bug | prd/fixes-bug | Server search: a quoted phrase with a hyphenated word finds nothing when a word comes before it ("dentist follow-up") |
| B-1166 | change | triaged | quick-entry-5 |  | Jot decides by the text's length whether words go in the title or the body, the same way for notes and events |
| B-1167 | bug | landed | fixes-bug | prd/fixes-bug | Connector dose and overview read tools (todays_doses, dose_schedule, past_doses, latest_vitals, group_overview) leave record ids out of their text (rest of B-1164) |
| B-1168 | change | landed | fixes-ui | prd/fixes-ui | Tabs redesigned to match the phone footer nav: a floating rounded bar with the active tab as an inset tinted pill, keeping each section's accent colour for the active highlight |
| B-1169 | change | triaged | care-booklet-2 |  | Medication chart (weekly sheet): room to write the time given on each dose, and each Med time's header row markable once per day (G, S or R, time, initials) when every med in it got the same answer |
| B-1170 | feature | triaged | care-booklet-2 |  | Connector: log_past_doses takes the time given written on the medication chart, and one Med time mark answers all its doses, instead of logging each at its scheduled time |
| B-1171 | change | landed | fixes-ui | prd/fixes-ui | Care booklet page picker: one 'Unselect all' button that turns into 'Select all' |
| B-1172 | change | landed | fixes-ui | prd/fixes-ui | Every individual print page links to the Print care booklet screen |
| B-1173 | bug | triaged | hosting |  | seedRefusal and resetRefusal trust the APP_ENV label, not which database they're connected to |
| B-1174 | bug | landed | fixes-bug | prd/fixes-bug | logError's framesOf keeps any message line that starts with 'at', so a multi-line error message can leak a line into server logs |
| B-1175 | bug | landed | fixes-bug | prd/fixes-bug | Better Auth's own logger prints a raw DrizzleQueryError with its query and params |
| B-1176 | bug | landed | fixes-bug | prd/fixes-bug | The admin-grant and db-access workflows show the operator-typed email and reason in public Action logs |
| B-1177 | bug | landed | fixes-bug | prd/fixes-bug | Unbatched cron purges (purgeSent, rateLimitService.purge) could time out forever on a large backlog under the app role's 30s statement_timeout |
| B-1178 | bug | landed | fixes-tooling | prd/fixes-tooling | app-shell.spec's Easy helper step counts and soft-deletes seeded entries when run within a minute of datastore:reset |
| B-1179 | change | landed | fixes-ui | prd/fixes-ui | Condensed provider rows get a second row for their tags, badges and icons, so the name isn't cut off |
| B-1180 | bug | landed | fixes-bug | prd/fixes-bug | entry.server.tsx prints a render error raw (console.error), which can carry values into server logs |
| B-1181 | bug | landed | fixes-bug | prd/fixes-bug | Better Auth's core logger outside an endpoint has no setting, so adapter messages on $context calls (JSON parse errors, staff emails) could print values |
| B-1182 | bug | landed | fixes-ui | prd/fixes-ui | Primary count badge on tabs is 4.13:1 in dark (wants 4.5:1) |
| B-1183 | change | triaged | onboarding-4 |  | The first-entry setup nudge opens Jot ('Jot down your first entry?'), for setters and invited members |
| B-1184 | feature | landed | quick-entry-4 | prd/quick-entry-4 | Jot's sheet has a ? icon button that opens the quick tips any time, also after they stop showing by themselves |
| B-1185 | change | landed | fixes-ui |  | Phone footer nav: the Jot circle sits a few px higher |
| B-1186 | bug | landed | fixes-bug | prd/fixes-bug | An invite sign-up whose credential write fails after the user row is made leaves an account with no password and answers as if it already existed |
| B-1187 | bug | landed | fixes-bug | prd/fixes-bug | A server render error inside a Suspense boundary is never logged for bots and the SPA shell (shellRendered is only set at onAllReady) |
| B-1188 | bug | triaged | jot-parser |  | Jot reads dictated lines wrong: a comma after to-do, numbers as words, dash variants, to-dos, to-do list, a final period |
| B-1189 | bug | triaged | jot-parser |  | Jot misreads: an event's end time as its title, 'appointment with', 'after breakfast' and 'since lunch' in a symptom's name, 'no fever', 'remind Sam to' |
| B-1190 | plan | triaged | jot-parser |  | In-depth planning and testing of Jot before launch |
| B-1191 | bug | landed | fixes-bug | prd/fixes-bug | Mail skipped when a group is deleted is never purged: skipGroupMail sets no sent_at, which purgeSent filters on |
| B-1192 | change | triaged | data-rights-3 |  | After an account is deleted, its address can stay in email_suppression, dev_mail, contact messages, the waitlist and mail to others that names the person |
| B-1193 | bug | triaged | data-rights-3 |  | Deleting an account could deadlock with a join approval or invite accept on the same account and group (different lock order) |
| B-1194 | bug | landed | fixes-bug | prd/fixes-bug | An access code's concurrent sign-up with one inbox errors (500) instead of answering as an existing account |
| B-1195 | bug | dropped | fixes-bug | prd/fixes-bug | A one-use invite link can't be retried after its sign-up's account write fails |
| B-1196 | change | landed | fixes-ui |  | Sheet titles sit in the card's left corner, mirroring Close (Jot and every card sheet) |
| B-1197 | bug | landed | fixes-bug | prd/fixes-bug | Text on solid primary in dark is about 4.13:1 (wants 4.5:1): check primary buttons and other solid-primary surfaces |
| B-1198 | bug | landed | fixes-bug | prd/fixes-bug | A server render error thrown in a Suspense boundary on the first pass is logged in no mode |
| B-1199 | bug | triaged | data-rights-3 |  | A very large data export may exceed the hosting platform's response size limit (account.export returns the whole file in one JSON answer) |
| B-1200 | change | triaged | hosting |  | Native download of the data export: an <a download> on a blob URL may need a native save or share in Capacitor |
| B-1201 | bug | landed | fixes-bug | prd/fixes-bug | Mail being sent when its group is deleted can be sent again after the deletion, and skipped invite mail keeps its body until the purge |
| B-1202 | bug | landed | fixes-bug | prd/fixes-bug | An invite link's sign-up answer can still differ by whether the address has an account, when the account write is made to fail (B-333) |
| B-1203 | bug | triaged | data-rights-3 |  | After an account is deleted, another signed-in device with unsent changes may keep its closed local copy with no owner left to reopen it |
| B-1204 | change | triaged | data-rights-3 |  | No integration test calls account.delete and account.deleteBlockers through the router (only the service and the card are tested) |
| B-1205 | bug | landed | fixes-tooling | prd/fixes-tooling | CI flake: apps/web/app/routes/app/groups/period/period.browser.test.tsx: deleting Delete asks first, saying the period before runs on; then the list, without it, and the delete is queued |
| B-1206 | change | landed | fixes-bug | prd/fixes-bug | Sign-in page in a browser shows the marketing header (not in the installed PWA) |
| B-1207 | bug | triaged | data-rights-3 |  | Group deletion mail leftovers: a non-sensitive row in sending keeps its body until the purge, a batch already claimed can still send once, and the purge's undated statement was never EXPLAINed |
| B-1208 | change | dropped | fixes-bug | prd/fixes-bug | Marketing header on phones shows a visible Log in button, not only in the hamburger menu |
| B-1209 | change | landed | fixes-bug | prd/fixes-bug | Marketing header's hamburger menu opens and closes with motion |
| B-1210 | bug | landed | fixes-ui | prd/fixes-ui | Primary used as text in dark is low contrast: the feeling tiles' checked text measures 2.95:1, and link-primary/text-primary text wasn't measured (wants 4.5:1; text-primary-ink is the existing fix) |
| B-1211 | change | landed | fixes-ui | prd/fixes-ui | Home page: a 6th intro card for Jot, the timeline card without its Jot mention, and a new title for the planner card |
| B-1212 | change | landed | fixes-ui | prd/fixes-ui | Marketing copy: home, FAQ and About say you delete your account yourself in Settings, not by writing to us |
| B-1213 | change | landed | fixes-ui | prd/fixes-ui | Marketing: Join the waitlist (header and hero) scrolls smoothly to the form instead of jumping |
| B-1214 | bug | landed | fixes-bug | prd/fixes-bug | Medication delete may leave its page open when the live query reports it before the action answers (MedicationStatusActions' onDone) |
| B-1215 | bug | landed | fixes-bug | prd/fixes-bug | Medication page: after a refused Delete, someone else's later delete sends you to the list silently instead of saying it was deleted |
| B-1216 | bug | landed | fixes-ui | prd/fixes-ui | Primary icons on a primary tint or a dark card are under 3:1 in dark |
| B-1217 | change | landed | fixes-ui | prd/fixes-ui | The checked feeling tile looks quieter than its unchecked neighbours in dark |
| B-1218 | bug | landed | fixes-bug | prd/fixes-bug | Todo page: after a refused Delete or skip, someone else's later delete sends you to the list silently instead of saying it was deleted |
| B-1219 | bug | landed | fixes-bug | prd/fixes-bug | CI's hang watchdog keeps a stray timer for a file run in two zone projects, failing the shard once it passes 300 s |
| B-1220 | bug | landed | fixes-bug | prd/fixes-bug | Deleted medication's page still shows Edit and the actions menu, Delete included |
| B-1221 | bug | landed | fixes-ui | prd/fixes-ui | Marketing jump links' hover text (text-primary) is under 4.5:1 in dark |
| B-1222 | bug | landed | fixes-bug | prd/fixes-bug | With two-factor on, opening a verification link says you're signed in, but Continue leads to sign-in without the code step |
| B-1223 | bug | landed | fixes-bug | prd/fixes-bug | Keyboard focus is lost when a medication's dialog or menu closes because someone else deleted it |
| B-1224 | bug | landed | fixes-nit | prd/fixes-nit | Changing your email: an account that isn't verified would skip the old inbox's approval (no known way to be signed in unverified) |
| B-1225 | bug | landed | fixes-tooling | prd/fixes-tooling | CI flake: apps/web/test/device.browser.test.tsx: settle a screen that never stops changing: settle times out, saying why |
| B-1226 | bug | landed | fixes-nit | prd/fixes-nit | Entry page: deleting it yourself can briefly focus the deleted notice before the page leaves |
| B-1227 | bug | landed | fixes-bug | prd/fixes-bug | Reopening a used verification link while signed out says you're signed in, but Continue leads to sign-in |
| B-1228 | bug | landed | fixes-tooling | prd/fixes-tooling | CI flake: packages/data/src/services/assistantAction.int.test.ts: assistantActionService.run refuses a deleted conditio… |
| B-1229 | bug | landed | fixes-tooling | prd/fixes-tooling | onboardingUser.int.test.ts compares whole unordered reads: othersRows has no ORDER BY |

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

- status: landed
- prd: data-rights-2
- owner: prd/data-rights-2
- commit: 65f7574fd

- 2026-11-18 (Robert Bo Davis): Proposed for a new PRD 'data-rights' (to write): export everything you can see (per group and per account) to a file. Compliance (AGENTS.md) already requires user data deletion; export belongs with it.
- 2026-11-25 (plan/data-rights): plan/data-rights (2026-11-25): moved to the follow-on data-rights-2 to keep data-rights at six slices; data-rights builds scrub-on-delete, hand-over, group and account deletion and kept consent evidence (plans/data-rights-prd.md, Out of scope). data-rights-2 also adds the retention sweep and removing Caretook's Google calendar on delete.
- 2026-11-28 (plan/data-rights-2): plan/data-rights-2 (2026-11-28): planned in plans/data-rights-2-plan.md (5 slices). a443 (as recommended): a deleted account's records in shared groups stay as Former member; staff delete them on request (data-rights-3). B-565: no new control, the role menu is the hand-over (slice 1 pins it).

### B-53 · feature · Ability to delete ALL data from the app.

- status: landed
- prd: data-rights-2
- owner: prd/data-rights-2
- commit: 402f60759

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

### B-343 · bug · The break-glass database grant (pnpm db:access grant) very likely fails on Neon: it sends a SCRAM verifier, which the runbook records Neon rejecting

- status: triaged
- prd: hosting
- owner:
- commit:

- 2026-11-21 (Robert Bo Davis): Code review 2026-11-21, from a reviewer's reading, not re-verified by the backlog session. dbAccessService.ts:105, db/roles/scram.ts, ops/runbook.md:130. The Database access Action has never run. Run grant and revoke once on staging. Also: staff_<slug> role names can collide (a.b@ and a_b@), and VALID UNTIL never ends an open connection.

### B-344 · bug · The migrator can silently skip a migration whose journal timestamp is older than the last applied one; nothing guards it

- status: landed
- prd: fixes-bug
- owner: prd/fixes-bug
- commit: 3f1197d66

- 2026-11-21 (Robert Bo Davis): Code review 2026-11-21, from a reviewer's reading, not re-verified by the backlog session. drizzle-orm 0.45 applies by 'when', with no per-file check; parallel PRDs renumber migrations. Fix idea: a unit test that 'when' strictly increases in file order, and a deploy step comparing the journal count with drizzle.__drizzle_migrations. The reviewer could not read the journal, so today's state is unverified. Also: all pending migrations run in one transaction (the runbook says one each).
- 2026-11-29 (Robert Bo Davis): Moved from hosting (held) to fixes-bug on the user's word, 2026-11-29: 'Release everything you recommend.' These are code fixes that needn't wait for the launch. Not rechecked against today's code since the 2026-11-21 review: confirm each still exists first. Anything needing a setting or command on a live service (Vercel, Neon) is the user's step, not the slice's.

### B-345 · bug · No lock_timeout, statement_timeout or idle_in_transaction_session_timeout anywhere: a migration queued behind a PowerSync snapshot blocks every query on that table

- status: landed
- prd: fixes-bug
- owner: prd/fixes-bug
- commit: 26fdf58e9

- 2026-11-21 (Robert Bo Davis): Code review 2026-11-21, from a reviewer's reading, not re-verified by the backlog session. db/client.ts, migrate.ts, roles/rolesSql.ts. ALTER ROLE caretook_app SET … in rolesSql, and SET lock_timeout in the migrate script. Related: enum CHECKs are dropped and re-added validated under ACCESS EXCLUSIVE (use NOT VALID then VALIDATE).
- 2026-11-29 (Robert Bo Davis): Moved from hosting (held) to fixes-bug on the user's word, 2026-11-29: 'Release everything you recommend.' These are code fixes that needn't wait for the launch. Not rechecked against today's code since the 2026-11-21 review: confirm each still exists first. Anything needing a setting or command on a live service (Vercel, Neon) is the user's step, not the slice's.
- 2026-11-29 (prd/fixes-bug): Left out of slice 120: enum CHECKs re-added validated under ACCESS EXCLUSIVE (NOT VALID then VALIDATE): a new item if wanted.

### B-346 · bug · Staging's self-check and mail allowlist fail open when APP_ENV is missing or mistyped in Vercel

- status: landed
- prd: fixes-bug
- owner: prd/fixes-bug
- commit: 26fdf58e9

- 2026-11-21 (Robert Bo Davis): Code review 2026-11-21, from a reviewer's reading, not re-verified by the backlog session. apps/web/app/.server/deployEnv.ts:251, packages/notifications/src/config.ts:88. Require APP_ENV whenever VERCEL is set. The seed guard also trusts the APP_ENV label, not the database's identity.
- 2026-11-29 (Robert Bo Davis): Moved from hosting (held) to fixes-bug on the user's word, 2026-11-29: 'Release everything you recommend.' These are code fixes that needn't wait for the launch. Not rechecked against today's code since the 2026-11-21 review: confirm each still exists first. Anything needing a setting or command on a live service (Vercel, Neon) is the user's step, not the slice's.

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

- status: landed
- prd: fixes-bug
- owner: prd/fixes-bug
- commit: 26fdf58e9

- 2026-11-21 (Robert Bo Davis): Code review 2026-11-21, from a reviewer's reading, not re-verified by the backlog session. run.ts:18. Extends B-183.
- 2026-11-29 (Robert Bo Davis): Moved from hosting (held) to fixes-bug on the user's word, 2026-11-29: 'Release everything you recommend.' These are code fixes that needn't wait for the launch. Not rechecked against today's code since the 2026-11-21 review: confirm each still exists first. Anything needing a setting or command on a live service (Vercel, Neon) is the user's step, not the slice's.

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
- 2026-11-29 (Robert Bo Davis): Backlog session, 2026-11-29: self-service deletion (B-53) and download (B-52) are on dev, so these lines go stale when they deploy: privacy/content.ts 'Deleting your information' (by writing to us; 'there is no self-service account deletion yet'), health-data-privacy/content.ts ('During early access, deletion is by request'), terms/content.ts ('ask us to delete your account'). Privacy's 'entries you added stay with that group' carries a [Review] marker the built behaviour now answers. A legal text change may bump legal versions (legalVersions.test.ts).
- 2026-11-29 (prd/fixes-ui): fixes-ui slice 146 (B-1212), 2026-11-29: home, FAQ and About now say deletion is self-service, so until this item is done the FAQ and privacy/content.ts (185, 187: 'no self-service account deletion yet') disagree once that wave deploys. The FAQ's 'Former member' and only-owner lines are the wording to match.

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

- status: landed
- prd: data-rights-2
- owner: prd/data-rights-2
- commit: 99478f6fd

- 2026-11-22 (plan/onboarding): Split from B-360's review note (2026-11-22): careGroupMemberService says the last owner must hand over ownership first, and no flow does. Related to the open question on a last owner deleting their account.
- 2026-11-22 (Robert Bo Davis): Triage: data-rights, because it decides what account deletion does for a last owner (the open question in AGENTS.md).
- 2026-11-25 (plan/data-rights): plan/data-rights (2026-11-25): planned in plans/data-rights-plan.md. User answered (a238-a240, as recommended): scrub at once, names too, already-deleted rows included; a last owner hands over or deletes first; consent evidence kept with bare ids until a retention period.
- 2026-11-25 (plan/data-rights): plan/data-rights (2026-11-25): moved to data-rights-2 with account deletion, after the plan skeptic (s49) found data-rights too big; the user's answer (a239) needs it: a last owner hands over or deletes the group before deleting their account.
- 2026-11-28 (plan/data-rights-2): plan/data-rights-2 (2026-11-28): planned in plans/data-rights-2-plan.md (5 slices). a443 (as recommended): a deleted account's records in shared groups stay as Former member; staff delete them on request (data-rights-3). B-565: no new control, the role menu is the hand-over (slice 1 pins it).

### B-750 · bug · Second-zone failures past the filing cap: test files that fail in America/New_York beyond the release tier's 10 filings

- status: triaged
- prd: ci-flakes
- owner:
- commit:

- 2026-11-24 (prd/test-health-2): Standing umbrella for release.mjs ZONE_OVERFLOW_ITEM (moved off B-372 by test-health-2 slice 6). Each overflow note lists the extra files; split each into its own fixes-bug item when triaged.
- 2026-11-27 (Robert Bo Davis): Parked 2026-11-27 by the backlog sweep (standing order): not runnable, so fixes-bug kept restarting idle. B-750 waits for overflow notes naming files; B-752 waits for a recurrence named by B-753's watchdog. Move back to fixes-bug when there is something to act on.
- 2026-11-29 (Robert Bo Davis): Moved from fixes-tooling to ci-flakes (held): parked, so fixes-tooling stops restarting with nothing runnable (fixes-tooling orchestrator's lane check, 2026-11-29).

### B-752 · bug · timelineJump.browser.test.tsx can hang a components shard in CI

- status: triaged
- prd: ci-flakes
- owner: prd/fixes-bug
- commit:

- 2026-11-24 (Robert Bo Davis): CI full run 45407562750 (prd/symptom-catalog, cbb5b074): components-2 printed its last line from this file at 13:55:18 (test 3, 'a fresh load of the URL scrolls...'), every other file in the shard finished by 13:58:05, then nothing until the job was cancelled at 14:10. It's the only one of the 187 component test files that never reported. No test timeout fired, so suspect a step that leaves the runner's page: the later tests use Back and history (tests 8-10). The rerun on the same commit (45411480362) passed. Fix the hang, don't rerun past it.
- 2026-11-24 (Robert Bo Davis): Triage: kept in fixes-bug (a CI hang in the timeline jump browser test).
- 2026-11-25 (slice/fixes-bug/68): Slice 68 (fixes-bug): no cause found in the file, no change made. CI log of job 138492364178: each test logs PowerSync's 'Multiple tab support' warning as its database opens; test 3 opened at 13:55:18.21, test 4 never did, so the stop is in test 3 or its afterEach, not the Back/history tests 8-10. Every await in test 3 and in openTimeline/settle/closeDevices is under Vitest's browser-side test or hook timer (15 s / its hook timeout), and the harness routes through createRoutesStub (a memory router), so Back never touches the runner's history and nothing in the file or the timeline screen navigates the frame (no location.* in the screen; entry.client's staleChunk isn't loaded). A timer that never fires means the tab's main thread stopped (a sync or microtask-only loop, or wa-sqlite on the main thread, useWebWorker:false) or the tester frame was lost; Chrome answers Vitest 5's websocket heartbeat from the network stack, so neither is detected. Not reproduced: 8 repeats of the whole file in both zone projects and 15 of test 3 alone all passed. No in-page timeout can catch this; the node-side watchdog of B-753 is what would fail it with its name. Only hang of its kind in the last 200 CI runs (the other two cancelled components runs were cancelled by hand at 6 min).
- 2026-11-25 (prd/fixes-bug): fixes-bug slice 68 (2026-11-25): no fix; the hang is in test 3 or its teardown (not the Back tests), not reproducible (file x8 both zones, test 3 x15). An in-page timeout can't catch a frozen page; wait for B-753's Node-side watchdog to name it if it recurs. Kept open, back to triaged.
- 2026-11-27 (Robert Bo Davis): Parked 2026-11-27 by the backlog sweep (standing order): not runnable, so fixes-bug kept restarting idle. B-750 waits for overflow notes naming files; B-752 waits for a recurrence named by B-753's watchdog. Move back to fixes-bug when there is something to act on.
- 2026-11-29 (Robert Bo Davis): Moved from fixes-tooling to ci-flakes (held): parked, so fixes-tooling stops restarting with nothing runnable (fixes-tooling orchestrator's lane check, 2026-11-29).
- 2026-11-29 (prd/fixes-bug): The watchdog named a file (2026-11-29, prd/fixes-bug, components-5, run 46346568248): apps/web/app/routes/app/groups/timeline/timelineHeader.browser.test.tsx, still running past 300 s, though its log shows 33 of 33 passed in both zone projects before that. Not reproducible: alone 3 times in each zone (33 of 33, about 20 s each), and the same tip's repeated tier is green (46347712384). Cause unknown. Different file from this item's; possibly the same class of hang.
- 2026-11-29 (prd/code-health-7): Recurred 2026-11-29 on prd/code-health-7 (components-5, run 46348949183, a5112863): timelineHeader.browser.test.tsx called hung past 300 s by the watchdog, its log showing 33 tests passed in chromium (45.7 s) minutes before. The branch touches no timeline route or component; blame's narrowed run on dev is green (46349616794). Cause unknown.
- 2026-11-29 (prd/code-health-7): Correction to prd/code-health-7's note above: that timelineHeader stop is a watchdog bug, B-1219 (CI's hang watchdog keeps a stray timer for a file run in two zone projects), not a hang of the file. fixes-bug's 46346568248 looks the same. timelineJump's own hang here is separate.

### B-759 · feature · Install-the-app tip on mobile browsers: a step in onboarding, then a dismissable tip at sign-in until installed or 'never show again'

- status: triaged
- prd: onboarding-4
- owner:
- commit:

- 2026-11-24 (Robert Bo Davis): From the user (2026-11-24). Show only in a mobile browser that isn't already running the installed app (display-mode: standalone / navigator.standalone). (1) Onboarding: when the setup flow runs on a mobile device, one step explains installing Caretook to the home screen. (2) Sign-in: each time the user signs in from a mobile browser that isn't the installed app, a dismissable tip. Dismiss means it comes back at the next sign-in; 'Never show me again' stops it for good (store it per user, e.g. in user preferences, so it holds across devices). Android: the button triggers the browser's install prompt (beforeinstallprompt). iOS can't be triggered: show the Share, Add to Home Screen steps. Why: the app is already installable (B-360: site.webmanifest, standalone, service worker) but nothing tells people; installing also protects the offline copy from iOS clearing storage of sites unused for about a week. Toast/tip may use B-669 the shared toast system.
- 2026-11-25 (plan/onboarding-2): Moved to onboarding-3 by the onboarding-2 planner (2026-11-25): onboarding-2 is at six slices. Its install step joins onboarding-2's setup pages (routes/app/groups/setup/) and the sign-in tip can use the two-action toast slice 4 adds.
- 2026-11-29 (plan/onboarding-3): Moved to onboarding-4 by the onboarding-3 planner (2026-11-29): onboarding-3 is at six slices and shares no code with it. For its planner: a dismissal 'until the next sign-in' can be a local key under caretook:settings:<user>, which sign-out clears, so no sign-in file changes; the Never choice is a preference. The setup step touches routes/app/groups/setup/ (code-health-10's hot file while it runs) and must not count as an unfinished step.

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

### B-896 · feature · Quick entry cheat sheet and vocabulary pages, linked from quick entry (and onboarding), so people learn everything it understands without guessing; just before launch

- status: landed
- prd: quick-entry-4
- owner: prd/quick-entry-4
- commit: be34d61fc

- 2026-11-26 (Robert Bo Davis): User's word 2026-11-26: two pages, an 'ez entry cheatsheet' (examples by kind: vitals, symptoms, doses, notes, events, passes, todos; times, units, several at once) and an 'ez entry vocabulary' (the words and units it knows). Link from quick entry itself and somewhere sensible (help, onboarding). Build from the parser's own tables (schema/quickEntry.ts) or test them against it, so the pages can't drift. Timing: just before launch, once the parser settles. Triage: onboarding-3 (held), with the other learn-the-app nudges.
- 2026-11-28 (Robert Bo Davis): Moved to hosting, the held pre-launch topic, on the user's word (2026-11-28): the cheat sheet comes just before launch.
- 2026-11-28 (Robert Bo Davis): 2026-11-28: moved to quick-entry-3 as its 'what can I say' help command plus the cheat sheet (user picked help into the quick entry plan).
- 2026-11-28 (plan/quick-entry-3): 2026-11-28: moved to quick-entry-4's last slice (skeptic: help should list every command, so it lands after them). Keep: linked from the box and onboarding; built from and tested against the parser's tables (kinds, units, vocabulary, pages, commands).
- 2026-11-29 (Robert Bo Davis): User 2026-11-29: onboarding-3 no longer waits for quick-entry-4; the cheat sheet's slice adds its own link from onboarding.
- 2026-11-29 (plan/quick-entry-4): Planned in plans/quick-entry-4-prd.md and -plan.md (2026-11-29, six slices): a guide built from the parser's tables, the cheat sheet and words pages, links from the box, tips and setup's last page, and 'help' / 'what can I say'. Covers what the parser reads today; the held commands join through the tables.
- 2026-11-29 (Robert Bo Davis): User 2026-11-29: 'I want the what can I say, but we'll need to refine the examples a bit'. Slice 1's examples await the user's wording, in discussion with the backlog session.
- 2026-11-29 (Robert Bo Davis): Examples proposed to the user 2026-11-29, each tried through the parser, AWAITING the user's markup (they said 'refine the examples a bit'; don't take them as approved).
Tips panel: 'bp 130/85 hr 72' | 'gave metformin at 8am' | 'pain 4 left knee' | 'Dr Lee Friday 2pm' | 'todo call pharmacy tomorrow' | 'gave metformin, bp 130/85, slept well'.
Cheat sheet. Vitals: bp 130/85 hr 72 | temp 37.4 C | sugar 142 before breakfast | o2 96% | weight 154 lb. Symptoms: pain 4 left knee | headache yesterday 8pm. Medications: gave metformin | gave tylenol at 2pm | skipped metformin | refused metformin | gave evening meds. Notes: slept well | n: slept well, ate half of breakfast. Events: Dr Lee Friday 2pm | e: PT Tuesday 10am. Todos: todo call pharmacy tomorrow | todo water plants every Monday | todo pick up meds for Sam tomorrow. Times: bp 130/85 this morning. Several at once: gave metformin at 8am, bp 130/85, slept well. Commands: go to meds | go to last tuesday | planner in a new tab.
Asked, unanswered: write to-do rather than todo in the examples; the group's own names on the cheat sheet, or the plan's fixed ones.
- 2026-11-29 (Robert Bo Davis): User 2026-11-29, of the examples above and the two wording recommendations: 'those suggestions work for now. we'll revise them once we don the final testing of jot an it is feature complete. We can go ahead and build the cheat sheet and all fucntionality now and revise content later'. So the examples no longer wait: build slice 1 and the rest with them. Read as covering both recommendations put to the user: 'to-do' rather than 'todo' in the examples (Jot reads both), and fixed example names, not the group's own. Keep the examples in one place so they are easy to revise (B-1190).
- 2026-11-29 (prd/quick-entry-4): Wave 1 landed 2026-11-29 (7a57d0111): slice 1, the guide. Two example lines added that the user hasn't seen: 'new med lisinopril 10 mg tablet' and 'add provider Dr Kim cardiology 555-0100'; titles and says texts are the agent's. Slice 2 (the page) is merged on prd/quick-entry-4.
- 2026-11-29 (prd/quick-entry-4): Wave 2 landed 2026-11-29 (067aa83): slice 2, the cheat sheet page at /jot. Waves 3 and 4 remain (words, box link, help commands, setup link, ? button).
- 2026-11-29 (prd/quick-entry-4): The six tips-panel lines are in slice 7's scope (2026-11-29).
- 2026-11-29 (prd/quick-entry-4): Wave 3 landed 2026-11-29 (a6d7566b9, PR #478): words page, links from the box, tips and setup, help phrases. Left: slice 7 (wave 4), the ? button (B-1184) and the six tips lines.

### B-919 · feature · Printed medication guide page for each medication, as booklet pages

- status: triaged
- prd: care-booklet-guides
- owner:
- commit:

- 2026-11-26 (Robert Bo Davis): User 2026-11-26: WAY off; after the care booklet. Needs a source for guide content (vendor or member-written) and a look at what we may print.
- 2026-11-28 (Robert Bo Davis): Split to care-booklet-2 (held, after care-booklet) on the user's word 2026-11-28, so the booklet runs without it.
- 2026-11-29 (Robert Bo Davis): User 2026-11-29: 'can we move guide pages out of care-booklet-2 and release it'. Moved to care-booklet-guides (held, same reason as before).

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
- 2026-11-29 (prd/med-intervals): med-intervals landed the interval kind for medications: engine, Today, history, connector (past doses, add_medication), weekly sheet. med-intervals-2 (B-981) finishes Med times.

### B-977 · feature · Human deploy path run from GitHub: a workflow_dispatch 'Deploy to staging' (cut a release candidate from dev, run the candidate tier, promote on green) and 'Deploy to production' (staging to main PR, release gate, merge), today only the local risa ci candidate cut / promote and pnpm prd ci release

- status: triaged
- prd: hosting
- owner:
- commit:

- 2026-11-29 (Robert Bo Davis): Moved from fixes-tooling to hosting (held): a deploy-path feature, not a fix.

### B-981 · feature · Interval Med times: a Med time every N hours (from due or given) so a group's frequency changes in one edit, and as-needed Med times (B-938 part 2)

- status: in-progress
- prd: med-intervals-2
- owner: prd/med-intervals-2
- commit:

- 2026-11-27 (plan/med-intervals): Split from B-938 by the med-intervals planner (2026-11-27): med-intervals builds the shared interval rule, intervalSlots engine and per-medication intervals; this adds the rule to medication_pass (a migration, a synced column, the device schema and sync-config), a passTimingChanged change entry, round anchoring for from-given Med times (round ids per instance), the Med time form, and as-needed Med times (skeptic a334 deferred them here). Plan it after med-intervals lands.
- 2026-11-29 (plan/med-intervals-2): Planned (plan/med-intervals-2, 2026-11-29): the user split interval Med times (a561 'Rework and split', after skeptic send-backs s147, s148): med-intervals-2 = storage, engine, server and device reads (B-981, 6 slices); med-intervals-3 = current-round rule, round lookups, Med time form (B-1159); med-intervals-4 = as-needed Med times (B-1160) and the as-needed minimum gap (B-1146); care-booklet-4 now after med-intervals-4.
- 2026-11-29 (prd/med-intervals-2): Wave 1 (slice 1, the pure timing) landed as 31bbed141; slices 2 and 4 merged, landing next.
- 2026-11-29 (prd/med-intervals-2): Wave 2 (slices 2 and 4) landed as e0870795c.
- 2026-11-29 (prd/med-intervals-2): Wave 3 (slices 3, 5, 6) landed as bc0ebc853 (PR 465): the service saves timing, the server and device read through interval Med times. med-intervals-2 is complete: the engine lands inert; med-intervals-3 (B-1159: current-round rule and the form) and med-intervals-4 (B-1160, B-1146) finish B-981.

### B-1014 · feature · Per-user storage quota for document uploads: total bytes per user (and per group) on free, checked…

- status: triaged
- prd: documents
- owner:
- commit:

- 2026-11-28 (Robert Bo Davis): From the inbox: Per-user storage quota for document uploads: total bytes per user (and per group) on free, checked before upload, with usage shown in settings / For B-56 (document uploads, not built yet). Also a per-file size cap. Deletions free their bytes.

### B-1026 · feature · Connector: a member's AI reads a photo of a hand-filled printed todo sheet and applies it (ticks done, adds new todos), adding only what isn't already there

- status: triaged
- prd: care-booklet-2
- owner:
- commit:

- 2026-11-28 (Robert Bo Davis): User 2026-11-28: 'eventually processable by a connected agent via photo upload'. Follows B-917 (the same for the weekly medication sheet, connectors-3). Needs B-1024's printed todo sheet first, so care-booklet-2 (held, after care-booklet).

### B-1028 · feature · Printed as-needed dose log: time given, dose, reason and whether it helped, with each medicine's minimum gap printed, as a care booklet page

- status: triaged
- prd: care-booklet-4
- owner:
- commit:

- 2026-11-28 (Robert Bo Davis): User 2026-11-28: the goal is that someone who isn't in Caretook can manage the patient's care from the printed booklet (B-918) with written notes and all the info they need; anything written by hand comes back through a connected agent (B-1034, B-1026). Write-in sheets keep marks easy for an AI to read.
- 2026-11-28 (Robert Bo Davis): Pairs with med-intervals (B-938 as-needed and interval schedules) for the minimum gap.
- 2026-11-28 (plan/care-booklet): Cut to care-booklet-3 (after care-booklet) by the care-booklet planner: the PRD stays small. Builds on care-booklet's page contract (one page file per sheet in routes/app/groups/booklet/pages/; order numbers reserved in its PRD). Routine needs new profile fields (a migration); the as-needed log's minimum gap has no field yet.
- 2026-11-29 (plan/care-booklet-3): Moved to care-booklet-4 (after care-booklet-3 and med-intervals) by the care-booklet-3 planner: both need new stored fields (B-1028 a minimum gap on as-needed medications; B-1032 routine and preference fields on the profile, a migration), about five slices together; care-booklet-3 keeps the five sheets on existing data. See plans/care-booklet-3-prd.md Notes.

### B-1032 · feature · Printed daily routine and preferences sheet from the profile (meals, mobility, sleep, likes and dislikes), as a care booklet page

- status: triaged
- prd: care-booklet-4
- owner:
- commit:

- 2026-11-28 (Robert Bo Davis): User 2026-11-28: the goal is that someone who isn't in Caretook can manage the patient's care from the printed booklet (B-918) with written notes and all the info they need; anything written by hand comes back through a connected agent (B-1034, B-1026). Write-in sheets keep marks easy for an AI to read.
- 2026-11-28 (Robert Bo Davis): The profile may not hold routine and preference fields yet; the planner checks and adds them if needed.
- 2026-11-28 (plan/care-booklet): Cut to care-booklet-3 (after care-booklet) by the care-booklet planner: the PRD stays small. Builds on care-booklet's page contract (one page file per sheet in routes/app/groups/booklet/pages/; order numbers reserved in its PRD). Routine needs new profile fields (a migration); the as-needed log's minimum gap has no field yet.
- 2026-11-29 (plan/care-booklet-3): Moved to care-booklet-4 (after care-booklet-3 and med-intervals) by the care-booklet-3 planner: both need new stored fields (B-1028 a minimum gap on as-needed medications; B-1032 routine and preference fields on the profile, a migration), about five slices together; care-booklet-3 keeps the five sheets on existing data. See plans/care-booklet-3-prd.md Notes.
- 2026-11-29 (Robert Bo Davis): User 2026-11-29 (ask tool): 'Leave it'. Offered as its own earlier PRD; it stays in care-booklet-4.

### B-1034 · feature · Connector: a member's AI reads photos of the booklet's write-in sheets (Timeline sheet, as-needed dose log, visit notes, medication changes) and applies them, adding only what isn't already there; medication changes wait for a member to confirm

- status: triaged
- prd: care-booklet-2
- owner:
- commit:

- 2026-11-28 (Robert Bo Davis): User 2026-11-28: 'Anything they write by hand should come back to carebook from a connected agent.' Follows B-917 (weekly medication sheet, connectors-3) and B-1026 (todo sheet). Needs the care-booklet sheets first, so care-booklet-2.
- 2026-11-29 (Robert Bo Davis): care-booklet-2 released by the user 2026-11-29. For its planner: the as-needed dose log sheet (B-1028) is care-booklet-4's and not built yet (it waits for med-intervals-4), so leave its read-back out of care-booklet-2 and file it to follow care-booklet-4.

### B-1040 · change · Act first, Undo after, app-wide: reversible actions run without a confirm, a longer Undo and a recent actions list to roll back; only irreversible or high-stakes actions still ask

- status: triaged
- prd: undo-first-2
- owner:
- commit:

- 2026-11-28 (Robert Bo Davis): User 2026-11-28: 'I'd like to eventually move away from "confirmations" and into "default action taken let me know if you want to roll back" so a user can use the site as much as possible hands free.' Chose app-wide.
- 2026-11-28 (plan/quick-entry-3): 2026-11-28: follow-on of quick-entry-3; its PRD's 'The whole plan' section sets this topic's scope and the confirms that go and stay. Plan from it.
- 2026-11-29 (plan/undo-first): 2026-11-29 (plan/undo-first): planned in plans/undo-first-prd.md and -plan.md (6 slices). B-1040's rest (recent actions list, the other deletes, Undo of an edit, quick entry sheet closing on Save, the parent tick per ask a544) goes to undo-first-2, on its own item.
- 2026-11-29 (prd/undo-first): 2026-11-29 (prd/undo-first): undo-first landed its part (PRs #442, #445, #448): the one Undo store with a 20 s toast, entry and todo deletes act first with Undo, your own delete restored on the server; B-1050 too. This item is the umbrella; B-1141 is the remaining scope. Plan that scope once, from B-1141, and close both together.

### B-1041 · feature · Quick entry undo and fix commands: 'undo', 'undo that', 'change that to …', 'delete that'

- status: triaged
- prd: quick-entry-find
- owner:
- commit:

- 2026-11-28 (Robert Bo Davis): User 2026-11-28: 'The ez entry box is very close to graduation from a "timeline feature" to a "alternative primary interface to the site"... Lets plan "BIG" and then slice into manageable steps'. Planned inline in the backlog session.
- 2026-11-28 (plan/quick-entry-3): 2026-11-28: follow-on of quick-entry-3; its PRD's 'The whole plan' section sets this topic's scope and the confirms that go and stay. Plan from it.
- 2026-11-29 (Robert Bo Davis): 2026-11-29: moved here with Jot's other advanced commands; held by the user's word ('hold all the jot advanced options').

### B-1042 · feature · Quick entry acts on existing things: 'done <todo>', 'skip <pass>', 'tag that <tag>', 'move <event> to <time>'

- status: triaged
- prd: quick-entry-find
- owner:
- commit:

- 2026-11-28 (Robert Bo Davis): User 2026-11-28: 'The ez entry box is very close to graduation from a "timeline feature" to a "alternative primary interface to the site"... Lets plan "BIG" and then slice into manageable steps'. Planned inline in the backlog session.
- 2026-11-28 (plan/quick-entry-3): 2026-11-28: follow-on of quick-entry-3; its PRD's 'The whole plan' section sets this topic's scope and the confirms that go and stay. Plan from it.
- 2026-11-29 (Robert Bo Davis): 2026-11-29: moved here with Jot's other advanced commands; held by the user's word ('hold all the jot advanced options').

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

### B-1063 · chore · Drop the todo.event_id column and take todo off REPLICATION_WHOLE_TABLES

- status: landed
- prd: contract-migrations-3
- owner: prd/contract-migrations-3
- commit: 6744324ca

- 2026-11-28 (plan/contract-migrations): B-625 step three. Precondition: contract-migrations-2 on origin/staging. Hand-written custom migration.
- 2026-11-29 (plan/contract-migrations-2): The drop must come after scrub_todo() stops naming event_id (contract-migrations-2 slice 5 replaces the trigger; check it before the drop).
- 2026-11-29 (plan/contract-migrations-3): Planned in plans/contract-migrations-3-plan.md: B-1063 is slices 1 to 3 (a612, 2026-11-29: the user chose to drop the column), B-1123 slices 4 to 7.

### B-1075 · change · Derive the remaining hand-typed device row types (about 84) from the device schema with code-health-3's DeviceRow helper

- status: triaged
- prd: code-health-14
- owner:
- commit:

- 2026-11-28 (plan/code-health-3): Cut from B-364 by the code-health-3 planner, 2026-11-28.
- 2026-11-28 (plan/code-health-6): Moved to code-health-9 by the code-health-6 planner, 2026-11-28: code-health-6 derives only the row types of the queries it moves; the rest (about 70, many in lib/medications/) and a guard refusing new hand-typed device rows go here, after med-intervals.
- 2026-11-29 (plan/code-health-9): Moved to code-health-14 by the code-health-9 planner, 2026-11-29: B-1086 and B-1088 fill code-health-9's six slices; with med-intervals done, the medications rows go with the rest. Counts for the next planner in plans/code-health-9-prd.md Notes.

### B-1076 · change · Device writers onto the shared refuse, invalid and canWrite (medications, todos, tags, appointments, assistant, entry todos, conditions, care periods): empties code-health-3's refusals guard

- status: landed
- prd: code-health-7
- owner: prd/code-health-7
- commit: d9a74d229

- 2026-11-28 (plan/code-health-3): Cut from B-1055 by the code-health-3 planner, 2026-11-28.
- 2026-11-28 (plan/code-health-7): Planned by the code-health-7 planner, 2026-11-28: five slices in three waves (plans/code-health-7-plan.md).

### B-1077 · change · Services onto the one invalid (about 23 left): empties code-health-3's invalid guard in serviceLayout.test.ts

- status: triaged
- prd: code-health-11
- owner:
- commit:

- 2026-11-28 (plan/code-health-3): Cut from B-1055 by the code-health-3 planner, 2026-11-28; contract-migrations' and account-security-2's service files wait for them.
- 2026-11-28 (plan/code-health-7): Moved by the code-health-7 planner, 2026-11-28: with one shared guard per sweep and about four files a slice, the four items needed about fifteen slices; code-health-7 keeps B-1076 and B-1079. Counts and file lists for the next planner are in plans/code-health-7-prd.md Notes. The medications files are B-1088 (code-health-9).

### B-1079 · change · todoService's upsert onto createIfAbsent (empties serviceLayout.test.ts's todoService exception)

- status: landed
- prd: code-health-7
- owner: prd/code-health-7
- commit: d9a74d229

- 2026-11-28 (plan/code-health-3): Cut from B-1055 by the code-health-3 planner, 2026-11-28: todoService.ts is contract-migrations' hot file; after it lands.
- 2026-11-28 (plan/code-health-7): Planned by the code-health-7 planner, 2026-11-28: five slices in three waves (plans/code-health-7-plan.md).

### B-1092 · feature · Jot can search and filter the timeline by symptoms, medication doses, or any other filter we can…

- status: triaged
- prd: jot-search-filter
- owner:
- commit:

- 2026-11-28 (prd/care-booklet): From the inbox: Jot can search and filter the timeline by symptoms, medication doses, or any other filter we can easily make possible
- 2026-11-29 (Robert Bo Davis): Held 2026-11-29 on the user's word: they need to think about this more and discuss it with alpha testers.

### B-1093 · feature · Jot can search anything, not just filter; may need a keyword to trigger search

- status: triaged
- prd: jot-search-filter
- owner:
- commit:

- 2026-11-29 (Robert Bo Davis): Held 2026-11-29 on the user's word: they need to think about this more and discuss it with alpha testers.

### B-1109 · bug · CI: scripts/project/project-data.test.mjs: this checkout's project data passes the tool's project-data check fails on d…

- status: staging
- prd: fixes-bug
- owner:
- commit: 6b5e0d389

- 2026-11-29 (prd/fixes-tooling): [ci-key 943795992e9d] Fails on dev too; found by prd/fixes-tooling in https://github.com/caretook/caretook.com/actions/runs/46232324238. First failure: AssertionError: the check's lines: expected 'scripts/project/prompt-golden.txt:667…' to contain 'project-check: ok' at /home/runner/work/caretook.com/caretook.com/scripts/project/project-data.test.mjs:27:59 at file:///home/runner/work/caretook.com/caretook.com/node_modules/.pnpm/vitest@5.1.0_@types+node@24.19.2_@vitest+browser-playwright@5.1.0_@vitest+ui@5.1.0_vite_4ad326831fd8730b7608e0cf2df5ee30/node_modules/vitest/dist/chunks/run.CjdgFZiW.js:1632:35 at file:///home/runner/work/ca…
- 2026-11-29 (prd/fixes-bug): Same ci-key as B-1101; run 46232324238 (head 2bb32437) predates the fix 50fa546d1 (pin Risa v0.3.0). On prd/fixes-bug synced with dev, project-data.test.mjs passes with HOME/XDG pointed at an empty dir. Closed as fixed by 50fa546d1.

### B-1120 · bug · Weekly sheet lays out each day by the present schedule only, not the timing that day had, so a mid-week schedule change (clock or interval) prints wrong lines for the earlier days

- status: staging
- prd: fixes-bug
- owner: prd/fixes-bug
- commit: e45940031

- 2026-11-29 (prd/med-intervals): From med-intervals slice 7: loadWeeklyData loads no scheduleChanges; the PRD says the sheet reads the timing each day had. Fix: read scheduleHistory per day in weeklySheet.ts.

### B-1121 · change · Name Jot in the marketing copy: the features page's quick-entry section and the home page's one-line logging line say Jot (B-1083's marketing half)

- status: staging
- prd: fixes-ui
- owner: prd/fixes-ui
- commit: 75106c215

- 2026-11-29 (plan/jot): Split from B-1083 by the jot planner (2026-11-29): marketing-4 holds the features and home content files as hot files. Run only after jot lands in dev and marketing-4's worktree is gone.

### B-1123 · chore · Take todo.event_id out of the device schema (apps/web/app/lib/sync/schema.ts), TodoRow and LocalTodo in todos.sync.ts, the browser-test fixtures and DEVICE_ONLY_COLUMNS in syncRegistry.test.ts

- status: landed
- prd: contract-migrations-3
- owner: prd/contract-migrations-3
- commit: f6f36fe84

- 2026-11-29 (plan/contract-migrations-2): Device half of B-1062, cut at planning (plans/contract-migrations-2-plan.md): about four slices. Also the releaseEvent comment in apps/web/app/lib/timeline/timeline.sync.ts, the eventId link check in apps/web/app/lib/todos/todos.sync.ts, and quickEntry.sync.ts's eventId: null on the todo row. The todo inputs' eventId (a link) stays unless this topic decides otherwise. No precondition: no stream carries the column.
- 2026-11-29 (plan/contract-migrations-3): Planned in plans/contract-migrations-3-plan.md: B-1063 is slices 1 to 3 (a612, 2026-11-29: the user chose to drop the column), B-1123 slices 4 to 7.

### B-1125 · bug · Todo Undo toast closed with its x: a tick within 10 s still joins the old offer and reads 'Done: 2 to-dos'

- status: staging
- prd: fixes-bug
- owner: prd/fixes-bug
- commit: 4d1904aa4

- 2026-11-29 (prd/fixes-ui): From fixes-ui slice 122 (B-1052): the toast queue's public API doesn't say when a toast closes, so lib/todos/todoUndo.ts keeps the offer for its 10 s after the user dismisses it.

### B-1126 · bug · Jot window jumps up and cuts off its top when the keyboard opens (installed PWA only)

- status: staging
- prd: fixes-ui
- owner: prd/fixes-ui
- commit: 090242e73

- 2026-11-29 (Robert Bo Davis): From the inbox: Focusing the Jot input opens the iOS keyboard, and the whole centred Jot window shifts up the page so its top (the input's top edge) is clipped under the status bar. Seen only in the installed PWA (standalone), not in Safari. Screenshot 2026-11-29 08:43 on iPhone, dark theme, a vital draft 'No 130/78'. Likely the centring vs the visual viewport in standalone mode; see lib/app-shell/keyboard.ts and the Jot window from jot (B-1083). (inbox key 3beceb0a313a)
- 2026-11-29 (Robert Bo Davis): Proposed fixes-ui: a layout fault in the Jot window (B-1083's, jot is closed), no data at stake; small enough for a wave.
- 2026-11-29 (Robert Bo Davis): Proposed fixes-ui: a layout fault in the Jot window (B-1083's; jot is closed), no data at stake; small enough for a wave.

### B-1128 · bug · Jot doesn't focus its input on open; the user should be able to type at once

- status: staging
- prd: fixes-ui
- owner: prd/fixes-ui
- commit: a446723f5

- 2026-11-29 (Robert Bo Davis): From the inbox: User 2026-11-29: 'need to focus on input box on open so user can immediately start typing.' On iOS the keyboard opens only when focus() runs inside the tap's own handler, so focus synchronously in the click, not after an await or a lazy load (ties in with the first-open slowness item). (inbox key e0cbf8875d26)
- 2026-11-29 (Robert Bo Davis): Proposed fixes-ui (with B-1126, same Jot window): focus the input on open, synchronously in the tap so iOS raises the keyboard. Depends on B-1127 (fixes-perf) if the input waits on a lazy load.

### B-1129 · change · Tab bar and Jot, design pass 4: tinted inset active tab, Fable's timeline icon and Jot mark,…

- status: triaged
- prd: hotfix-jot-nav
- owner:
- commit:

- 2026-11-29 (Robert Bo Davis): From the inbox: Tab bar and Jot, design pass 4: tinted inset active tab, Fable's timeline icon and Jot mark, thinner bar; Jot floats lower right on tablet and desktop / Approved by the user 2026-11-29 ('That is it. Send it. I want it Asap.'). Spec: /Users/bo/git/caretook/caretook.com/.local/jot-footer-nav/pass-4.html (mockup, approved) and README.md + icons/ there (Fable's handoff; use only the parts below). Mockup: https://claude.ai/artifact/8XCMiZFJSaMVT5KMWZJpbk. Phone tab bar: 48px tall (was 3.5rem); active tab a tinted pill inset 4px (primary 16% light / 34% dark, icon primary deepened / lightened), not solid primary; Timeline icon = Fable's icons/timeline.svg; other tabs stay lucide. Jot circle stays 68px, raised 14px above the bar's top (overhangs ~6px below); its mark = Fable's icons/jot.svg on a primary disc, 1.5px white rim (90% light / 30% dark) and a primary glow; colours from theme tokens, not Fable's hexes. Tablet and desktop: Jot leaves the header and is a fixed 56px button lower right, 24px in plus safe area; toasts clear it. Header current section uses the same tint. (inbox key 7838ba089cf4)
- 2026-11-29 (Robert Bo Davis): Hotfix on the user's word (ASAP), hotfix/jot-nav. Safe alongside fixes-perf (it touches only quick-entry suggestions, not the tab bar or header).
- 2026-11-29 (Robert Bo Davis): From the user 2026-11-29: 'no text beside the desktop or tablet icon' (the floating Jot button has no label or hint text beside it). From the user 2026-11-29: 'Change the icon order in header and footer nav bars. timeline, planner, medications, provider' (GROUP_SECTIONS order: Timeline, Planner, Medications, Providers; the phone bar splits it Timeline, Planner | Jot | Medications, Providers).

### B-1130 · feature · Members on timeline entries with roles: a group role catalog (defaults Going, Driver, With, Phone support, Gave, Assisted, Measured; members add their own), shown as member chips in the With row beside providers; @-mentioning a member in a live note adds them as With

- status: triaged
- prd: entry-members
- owner:
- commit:

- 2026-11-29 (Robert Bo Davis): From a tester conversation 2026-11-29: 'who is supposed to go to appt, who gave/assisted/watched med', 'who was with grandpa when he took his statin', BP normal when Judy reads it and high when Mark does. Proposed shape: a link table entry+member(or typed name, like todo assignee)+role, the provider-link pattern; doses and vitals default Gave/Measured to the logger, changeable; then filter a vital's history by who measured. Events are entries, so it serves the Planner too. Needs a PRD (to write).

### B-1131 · feature · Open slots on events: a role with nobody in it ('Driver needed'), an 'I'll take it' button that fills it with you, slots per occurrence on repeating events; Planner filters 'Needs someone' and 'Assigned to me' (events I'm on plus my todos); Today card lines 'Your next' and 'N events need a driver'

- status: triaged
- prd: planner-slots
- owner:
- commit:

- 2026-11-29 (Robert Bo Davis): From the same tester conversation 2026-11-29: 'can I find what is assigned to me?', 'I can't sign up to take grandma to dialysis', 'way to filter to see if there are holes to fill? The yes/no?'. Builds on entry-members (the role link). Later idea: reminders and a personal calendar feed for events you're on.

### B-1132 · plan · Shift scheduling in the Planner: blocks of time to cover, members signing up for shifts, a week view of the gaps (brainstorm)

- status: triaged
- prd: shift-scheduling
- owner:
- commit:

- 2026-11-29 (Robert Bo Davis): The user, 2026-11-29: 'schedule shifts is a good idea, but gets complicated QUICK.' Held: design after open slots (planner-slots) have been used a while.

### B-1133 · plan · Avatars on cards: work out with the user what an avatar on an event card or timeline row means (who added it, who's assigned, who was there) and how to show each, in an interactive session

- status: triaged
- prd: card-avatars
- owner:
- commit:

- 2026-11-29 (Robert Bo Davis): The user, 2026-11-29: 'lets think about avatars on cards later. Add a backlog entry for figuring them out in an interactive session with me later.' Context: a tester read the event card's author avatar as 'assigned to'; the user: 'that icon isn't really assigned to, it is who input it.' Ties to B-1130 (members with roles) and B-1131 (open slots). Plan it inline with the user, never unattended.

### B-1135 · bug · Reset staging fails: the wipe deletes from admin_audit_log, which the app role can't DELETE since the audit log went append-only (B-332); keep APP_APPEND_ONLY_TABLES out of the wipe

- status: staging
- prd: fixes-bug
- owner: prd/fixes-bug
- commit: 9c0595ea3

- 2026-11-29 (Robert Bo Davis): Run 46283259367 (2026-11-29 16:18Z): DELETE FROM admin_audit_log, permission denied (42501), resetStaging.ts:106. Last success 2026-11-28 13:37Z, before append-only reached staging in rc/20261129-1327. Fix: wipeStaging skips APP_APPEND_ONLY_TABLES (rolesSql.ts) like KEPT_TABLES; the audit FKs already SET NULL on user/group delete. Add a test that the wipe never names an append-only table.

### B-1136 · change · Pull to refresh: pin the spinner to the body so it shows above the fold; set the body background…

- status: staging
- prd: fixes-ui
- owner: prd/fixes-ui
- commit: 090242e73

- 2026-11-29 (Robert Bo Davis): From the inbox: Pull to refresh: pin the spinner to the body so it shows above the fold; set the body background (and whatever else shows during the pull) to primary so the pull shows color / 2026-11-29, the user: 'the reload spinner on "pull to refresh" should pin to the body so it appears above the fold. Also set body color and whatever else needs to be set to primary so pull shows some more color.' Code: apps/web/app/routes/app/layout/PullToRefresh.tsx, usePullToRefresh.ts. (inbox key 1fd8495b3fd3)
- 2026-11-29 (Robert Bo Davis): Triaged to fixes-ui: look and layout of the app frame's pull to refresh; small.

### B-1138 · change · Top nav header sticky on scroll, shrinking a bit with smooth motion once the user starts scrolling;…

- status: staging
- prd: fixes-ui
- owner: prd/fixes-ui
- commit: 6ba81b705

- 2026-11-29 (prd/med-intervals): From the inbox: Top nav header sticky on scroll, shrinking a bit with smooth motion once the user starts scrolling; Timeline's sticky headers adjust to it; search and menus stay reachable while scrolling / 2026-11-29, the user: 'I'd like the top nav header to be sticky on scroll, but to shrink down a bit with pretty motion when the user starts scrolling. Obviously timeline headers will need to adjust. I don't want users to lose access to search and their menus while scrolling.' Related: B-325 (no top safe-area inset on the header or sticky day headers); respect reduced motion. (inbox key 619c9d6fbd91)
- 2026-11-29 (Robert Bo Davis): Triaged to fixes-ui: app frame layout and motion, a few files (app layout header, Timeline sticky day headers). If it grows past a fix, move it to an app-shell topic.

### B-1139 · bug · New version reload prompt sits too high on every screen size

- status: staging
- prd: fixes-ui
- owner: prd/fixes-ui
- commit: 6ba81b705

- 2026-11-29 (Robert Bo Davis): From the inbox: 2026-11-29, the user: 'Also the new version reload prompt is way too high up on all screen sizes.' Code near apps/web/app/lib/app-shell/serviceWorkerRegister.ts. (inbox key bfa7d66dc8ed)
- 2026-11-29 (Robert Bo Davis): Triaged to fixes-ui: placement of the app frame's reload prompt.

### B-1140 · bug · Jot first open is still too slow after B-1127's fix

- status: staging
- prd: fixes-ui
- owner: prd/fixes-ui
- commit: 660c44e22

- 2026-11-29 (Robert Bo Davis): From the inbox: 2026-11-29, the user (on staging with 859711b98): 'jot open time on initial click is still way too slow'. B-1127's fix (slice 17) only deferred the suggestions until after the paint; it didn't preload the lazy Jot chunk. Next: measure what the first tap waits on (chunk fetch, parser, local database queries), preload the chunk when the app is idle or on pointerdown, and render the window and input with no waiting. Coordinate with B-1128 (focus on open, fixes-ui, in progress). (inbox key e9a489314fef)
- 2026-11-29 (Robert Bo Davis): Triaged to fixes-perf: speed, follow-up of B-1127 there.
- 2026-11-29 (Robert Bo Davis): 2026-11-29: moved to fixes-ui on the user's word ('move it to fixes-ui'), to be picked up in the running wave.

### B-1141 · change · Act first, Undo after, part 2: the recent actions list, the other deletes act first (medication, pass, provider, care period, allergy, condition, Remove my last entry, a series's This and later, the planner's entry delete), Undo of an edit, quick entry sheet closes on Save with the toast Undo, the parent todo tick (ask a544)

- status: triaged
- prd: undo-first-2
- owner:
- commit:

- 2026-11-29 (plan/undo-first): 2026-11-29 (plan/undo-first): the rest of B-1040, cut from undo-first to keep it at six slices; scope in plans/undo-first-prd.md, The whole plan.
- 2026-11-29 (plan/undo-first): a544 defaulted to: allow the parent's tick, also ticking its open subtasks with one Undo, only those the member could tick; else it stays disabled.

### B-1142 · feature · Account settings: change your email (current inbox approves, new inbox confirms); cut from B-338

- status: landed
- prd: account-security-5
- owner: prd/account-security-5
- commit: 66eeca757

- 2026-11-29 (plan/account-security-3): Cut from B-338 by account-security-3's planner (2026-11-29) to keep that PRD at six slices; B-338 ships name and password. Design and skeptic s141's fixes in plans/account-security-3-prd.md, Notes (for account-security-5's planner).
- 2026-11-29 (plan/account-security-5): Planned in plans/account-security-5-prd.md (2026-11-29): five slices (two emails, sending, the confirm step's checks, the Email card, the link's results); runs after account-security-4 for its two-factor gate on /verify-email. Skeptic s151 go.

### B-1143 · change · The /app header's buttons (search, group menu, account menu) are 32px tall, under the 44px tap target

- status: staging
- prd: fixes-ui
- owner: prd/fixes-ui
- commit: d15aab844

- 2026-11-29 (prd/fixes-ui): From fixes-ui slice 127 (B-1138): the sticky header keeps its controls' size when compact, but they were 32px before; enlarging them changes the layout headerFit covers. Follow-up, not done in wave 28.

### B-1144 · bug · Sign-out browser check (session-end) flaked on the staging candidate: tapping a row's kind filter…

- status: staging
- prd: fixes-ui
- owner: prd/fixes-ui
- commit: 8058c1116

- 2026-11-29 (Robert Bo Davis): From the inbox: Sign-out browser check (session-end) flaked on the staging candidate: tapping a row's kind filter didn't navigate; maybe the sticky shrinking header (B-1138) moves the row mid-tap / 2026-11-29: candidate rc/20261129-1733 (PR #433, 7227dd19, run 46290295908) braked: check:session-end is on the brake list; it failed (TimeoutError page.waitForURL at scripts/browser-checks/session-end.spec.mjs:244, after kindFilter.click()) and passed on the rerun. The header became sticky and shrinks on scroll in the same landing (B-1138, slice 127, PR #432), so the row may move as it's tapped. Earlier fix on this step: B-1054. The user chose: hold staging, send to fixes-ui; after the fix lands, close PR #433 and cut again. (inbox key bd0d3d7d43f5)
- 2026-11-29 (Robert Bo Davis): Triaged to fixes-ui on the user's word (hold staging, send to UI fixes): a likely side effect of B-1138; blocks the staging deploy.
- 2026-11-29 (slice/fixes-ui/131): Cause: test race, not the header. session-end read the first row's kind href, then clicked a fresh .first(); the locally written unsent note became the first row between, so the tap went to ?kind=note (CI log: navigated to kind=note). Fixed in the spec; component test added that a row link tapped across the compact switch filters.

### B-1145 · change · Timeline rows: the ⋯ menu sits above the author's avatar in both looks (Condensed puts it to the…

- status: staging
- prd: fixes-ui
- owner: prd/fixes-ui
- commit: 037ec6bd8

- 2026-11-29 (Robert Bo Davis): From the inbox: Timeline rows: the ⋯ menu sits above the author's avatar in both looks (Condensed puts it to the left today), from one shared actions-and-avatar piece / 2026-11-29, the user: 'why is the ... menu to the left of the user avatar on condensed and above on full view of the timeline? it should be above on both and they should share a component'. Today apps/web/app/components/entry/TimelineEntryRow.tsx (B-1015) stacks the ⋯ over the avatar in Full and lines them up on the first text line in Condensed, by design (its doc comment). Change: one shared aside (⋯ above avatar) for both looks; update the comment and the timeline/components docs. Check the condensed row's height and tap room (44px targets, see B-1143). (inbox key d5e56ec3c782)
- 2026-11-29 (Robert Bo Davis): Triaged to fixes-ui: layout of the shared timeline row.

### B-1146 · feature · As-needed medications: a minimum hours between doses (e.g. at least 4 h), shown on Today and the…

- status: triaged
- prd: med-intervals-4
- owner:
- commit:

- 2026-11-29 (Robert Bo Davis): From the inbox: As-needed medications: a minimum hours between doses (e.g. at least 4 h), shown on Today and the medication as when the next dose is allowed, and in the schedule text; the same stored field the printed as-needed dose log (B-1028) needs (user, 2026-11-29) (inbox key 5acbeb92654e)
- 2026-11-29 (Robert Bo Davis): Triaged to med-intervals-2: same schedule jsonb and form as interval Med times (B-981); lands before care-booklet-4, whose as-needed dose log (B-1028) prints this gap
- 2026-11-29 (plan/med-intervals-2): Planned (plan/med-intervals-2, 2026-11-29): the user split interval Med times (a561 'Rework and split', after skeptic send-backs s147, s148): med-intervals-2 = storage, engine, server and device reads (B-981, 6 slices); med-intervals-3 = current-round rule, round lookups, Med time form (B-1159); med-intervals-4 = as-needed Med times (B-1160) and the as-needed minimum gap (B-1146); care-booklet-4 now after med-intervals-4.

### B-1147 · bug · Jot dialog: the label and close X should sit in the modal's top padding, so the 'Jot down what…

- status: staging
- prd: fixes-ui
- owner: prd/fixes-ui
- commit: 037ec6bd8

- 2026-11-29 (Robert Bo Davis): From the inbox: Jot dialog: the label and close X should sit in the modal's top padding, so the 'Jot down what happened' box looks evenly centered in the modal (equal space on every side) when the dialog is just that box (user, 2026-11-29) (inbox key 811dcd95f56f)
- 2026-11-29 (Robert Bo Davis): Triaged to fixes-ui: layout of the Jot dialog's header (look, layout); check the shared modal header in ui/ so every modal gets it, per one shared display

### B-1148 · bug · Jot symptom/vitals parsing misses a unit before the number or with no space: 'bpm 97' and 'bpm97'…

- status: staging
- prd: fixes-bug
- owner: prd/fixes-bug
- commit: 3cd3382b1

- 2026-11-29 (Robert Bo Davis): From the inbox: Jot symptom/vitals parsing misses a unit before the number or with no space: 'bpm 97' and 'bpm97' fail while '97bpm' and '97 bpm' work; '97hr' fails while '97 hr' works. Fix every match type (all units and kinds) and add table tests covering each spacing and order: number then unit with and without a space, unit then number with and without a space (user, 2026-11-29) (inbox key 82900d6c8ce2)
- 2026-11-29 (Robert Bo Davis): Triaged to fixes-bug: wrong parse of what the user typed (wrong behaviour or data); the fix is the matcher plus a table test over every unit and kind for each spacing and order

### B-1149 · bug · Printed to-do list (care booklet): nested to-dos' indents look wrong; every depth should print a…

- status: landed
- prd: fixes-bug
- owner: prd/fixes-bug
- commit: c63b2ddd4

- 2026-11-29 (Robert Bo Davis): From the inbox: Printed to-do list (care booklet): nested to-dos' indents look wrong; every depth should print a clear, even step under its parent (now capped at two levels) (inbox key 1dc5b6b64b1a)
- 2026-11-29 (Robert Bo Davis): Booklet todos.tsx: INDENT stops at pl-14 (depth 2); user says indents look wrong.

### B-1150 · change · Care booklet contacts page: 'Call first' and 'Care team' side by side, Call first the left column…

- status: staging
- prd: fixes-ui
- owner: prd/fixes-ui
- commit: 029263a00

- 2026-11-29 (Robert Bo Davis): From the inbox: Care booklet contacts page: 'Call first' and 'Care team' side by side, Call first the left column and Care team the right, each list one column reading down (now each list splits into two columns, hard to read) (inbox key 793d87eb8bcb)
- 2026-11-29 (Robert Bo Davis): Booklet contacts.tsx: LIST grid is sm/print:grid-cols-2 per list; make the two lists the columns instead. B-1149 Booklet todos.tsx: INDENT stops at pl-14 (depth 2); user says indents look wrong.

### B-1151 · feature · Two-factor required for owners, admins and staff (group creation, promotion, a grace period); breached-password check on sign-up, password change and reset; notice emails for two-factor on, off or reset; cut from B-85

- status: triaged
- prd: account-security-6
- owner:
- commit:

- 2026-11-29 (plan/account-security-4): Cut from B-85 by account-security-4's planner (2026-11-29) to keep that PRD at six slices. Design notes in plans/account-security-4-prd.md Notes. Staff reset is admins only (a562, skeptic s149).

### B-1152 · feature · QR code on the two-factor setup card (needs a new dependency, the user's approval); cut from B-85

- status: triaged
- prd: account-security-6
- owner:
- commit:

- 2026-11-29 (plan/account-security-4): From account-security-4's planner (2026-11-29): setup shows the key and an otpauth link; a QR code needs a new dependency, so the user approves it first.

### B-1153 · change · Hide Jot from Viewers: no Jot tab in the phone footer nav and no fixed Jot button (bottom right) on tablet and desktop, and its / and Cmd/Ctrl+K shortcuts off; today they see it and get the reader refusal

- status: staging
- prd: fixes-ui
- owner: prd/fixes-ui
- commit: e1c59d116

- 2026-11-29 (Robert Bo Davis): From the inbox: Hide Jot from readers: no Jot tab in the phone footer nav and no Jot icon on tablet and desktop for viewers (and Easy viewers), and its / and Cmd/Ctrl+K shortcuts off; today they see it and get the reader refusal / User, 2026-11-29: 'We need to hide Jot from Viewers in the mobile footer nav and the icon on desktop/tablet'. Gate on canLog (useOfferQuickEntry), per 'people who can't act see no controls'. Files: routes/app/layout/JotButton.tsx, SectionNav.tsx, route.tsx; the tab bar must still lay out without the Jot slot. READER_REFUSAL stays for any other way in. (inbox key 59b6fb604a07)
- 2026-11-29 (Robert Bo Davis): Triaged to fixes-ui: hides a control readers can't use; small, the tab bar and header Jot button only.
- 2026-11-29 (Robert Bo Davis): Correction from the user, 2026-11-29: 'there is no jot icon in the header, it is a fixed element in the bottom right.' On tablet and desktop, hide the fixed bottom-right Jot button.
- 2026-11-29 (Robert Bo Davis): From the user, 2026-11-29: 'easy viewer already skips the nav bar and fixed element, so nothing needed there'. Scope: the Viewer role only.

### B-1154 · change · Pull to refresh on phones: the header and footer navs stay fixed while the page pulls down, which…

- status: staging
- prd: fixes-ui
- owner: prd/fixes-ui
- commit: 3ae991a60

- 2026-11-29 (Robert Bo Davis): From the inbox: Pull to refresh on phones: the header and footer navs stay fixed while the page pulls down, which looks bad; the frame should move as one with the pull / User, 2026-11-29: 'on pull to refresh, the header nav and footer nav on mobile stay fixed and it looks bad.' Follows B-1136 (spinner pinned to the body, primary color behind the pull, landed in dev 090242e73, not yet on staging). Code: apps/web/app/routes/app/layout/PullToRefresh.tsx, usePullToRefresh.ts. Check how the fixed header and tab bar should behave during the pull with the user's eye in the hand-off. (inbox key d19dbade50b6)
- 2026-11-29 (Robert Bo Davis): Triaged to fixes-ui: look of the app frame during pull to refresh, beside B-1136.

### B-1156 · bug · CI flake: apps/web/app/routes/app/groups/medications/print/print.browser.test.tsx: the weekly chart Next, Previous and …

- status: landed
- prd: fixes-tooling
- owner: prd/fixes-tooling
- commit: 3743d628e

- 2026-11-29 (Robert Bo Davis): [ci-key 68743c62c90f] Flaked (passed on its rerun); found by prd/undo-first. First failure: Error: expected '2027-06-07' to be '2027-05-31' // Object.is equality at Proxy.__VITEST_POLL_CHAIN__ (http://127.0.0.1:42219/node_modules/.vite/vitest/58cf8ec96f1f9266cf3c45bffb8a3488ce3393e3/deps/index.CZzC1gGg-CNxlpHSe.js?v=1f10a6b9:5950:47) at http://127.0.0.1:42219/home/runner/work/caretook.com/caretook.com/apps/web/app/routes/app/groups/medications/print/print.browser.test.tsx?import&browserv=1812567600000:299:31 at async http://127.0.0.1:42219/node_modules/.vite/vitest/58cf8ec…

### B-1157 · change · Hide the empty Timeline's 'Add an entry' button from Viewers: it opens Jot, where they get the reader refusal

- status: landed
- prd: fixes-ui
- owner: prd/fixes-ui
- commit: 8b21621a7

- 2026-11-29 (prd/fixes-ui): Found by slice 135 (B-1153): EmptyToday in routes/app/groups/timeline/route.tsx still calls openQuickEntry for Viewers. People who can't act see no controls; gate on canLog.
- 2026-11-29 (prd/fixes-ui): Slice 141 (prd/fixes-ui): Viewers never saw the button: TimelineEntryList's emptyToday already needs canWrite. The slice only states the rule at the route (onAddEntry needs canLog) and pins it with a test; nothing visible changes.

### B-1158 · chore · Share useSubmitOnce: lift it out of routes/account/AuthCard.tsx so the two-factor card uses it instead of its own busy guard

- status: in-progress
- prd: fixes-nit
- owner: prd/fixes-nit
- commit:

- 2026-11-29 (prd/account-security-4): From account-security-4 slice 3: useTwoFactor.ts keeps its own one-request-at-a-time ref because useSubmitOnce is route-local and submits to a route action. One shared double-tap guard per the one-control rule.
- 2026-11-29 (prd/fixes-nit): fixes-nit orchestrator: held for a later wave; useTwoFactor.ts isn't in dev yet and account-security-4 is running with settings/account/ and sign-in.tsx hot.
- 2026-11-30 (prd/fixes-nit): fixes-nit orchestrator: account-security-4 landed, but the move touches routes/account/verify-email/, hot for the running fixes-bug (B-1222). Held for a later wave.
- 2026-11-30 (prd/fixes-nit): fixes-nit orchestrator: fixes-bug's B-1222 landed (87d572d13), so the hold is lifting; the next wave takes it once fixes-bug's row no longer lists routes/account/verify-email/.
- 2026-11-30 (prd/fixes-nit): fixes-nit orchestrator: slice 20 is written; held until fixes-bug's slice 147 (B-1227, same verify-email folder) lands in dev.

### B-1159 · feature · Interval Med times, part 3: one current-round rule (due now, else the next) for the lookups that pick a round by passId alone (give_pass passDoses, the device's quick-entry give-pass, useQuickEntryPasses, the Dose sheet's asked, log_past_doses roundOf), and the Med time form's Every few hours (B-981, split by the user a561)

- status: triaged
- prd: med-intervals-3
- owner:
- commit:

- 2026-11-29 (plan/med-intervals-2): Planned (plan/med-intervals-2, 2026-11-29): the user split interval Med times (a561 'Rework and split', after skeptic send-backs s147, s148): med-intervals-2 = storage, engine, server and device reads (B-981, 6 slices); med-intervals-3 = current-round rule, round lookups, Med time form (B-1159); med-intervals-4 = as-needed Med times (B-1160) and the as-needed minimum gap (B-1146); care-booklet-4 now after med-intervals-4.
- 2026-11-29 (prd/med-intervals-2): From med-intervals-2 slice 1: before the form can save a timing, the device must carry it: medications.sync.ts (withoutPass call), medicationPasses.sync.ts (toPass, PassRow, updatePass); and booklet/pages/schedule.tsx calls slotTimes directly, so an interval Med time would drop off that page.
- 2026-11-29 (prd/med-intervals-2): From med-intervals-2 slice 4, known limits: (a) a dose logged late to the old round just before the next is due leaves the next round on time with no doseWarnings warning (given 13:50, round 14:05); (b) in the repeated fall-back hour a second medication's dose within the window of the repeated time reads as the later round; (c) an offline device logging an interval round after the Med time went back to a clock time can still answer that day's clock slot; (d) DoseRecordInput and DoseScheduleInput type passes without timing.
- 2026-11-29 (prd/med-intervals-2): From med-intervals-2 slice 6: (a) medications.sync.ts checkPasses calls withoutPass with only id and time, so a save naming an interval Med time deleted meanwhile turns its slot into a clock time; (b) removePass already reads timing through toPass and rewrites to the interval rule, updatePass still can't write a timing; (c) by reasoning, not reproduced: last answers are taken per medication, not per shared chain, on the device and the server's answerRuns alike, so overlapping extra doses across two medications of one Med time could seed a different chain than the full history (every 4 h: B 19:00, A 20:00 and 21:30, B 23:00); fix both sides together or slot ids differ.
- 2026-11-29 (prd/med-intervals-2): From med-intervals-2 slice 3: the device's updatePass must write timing, use passOtherSlotsIssue over the same set as the service (not deleted, any status: a stopped medication with another slot blocks too and is named) and set a new interval Med time's time from its first dose, or device and server disagree. Decide there whether only current medications should block (the Med times tab lists only current ones). A stale replay of an older interval PATCH after a newer timing and a mixed schedule is refused, not applied.
- 2026-11-29 (prd/med-intervals-2): From med-intervals-2 slice 5: lockDoseSlot's key (log_past_doses) goes by day and passId, the same limit as roundOf; todays_doses and dose_schedule describe an interval medication as 'at its own times', which could name interval Med times; the recently-stopped predicate is written in dueMedicationsOf, todaysDoses and the device's SQL (share it when a schema export fits).

### B-1160 · feature · As-needed Med times: a Med time given as needed, its medications together (B-981's other half, split by the user a561)

- status: triaged
- prd: med-intervals-4
- owner:
- commit:

- 2026-11-29 (plan/med-intervals-2): Planned (plan/med-intervals-2, 2026-11-29): the user split interval Med times (a561 'Rework and split', after skeptic send-backs s147, s148): med-intervals-2 = storage, engine, server and device reads (B-981, 6 slices); med-intervals-3 = current-round rule, round lookups, Med time form (B-1159); med-intervals-4 = as-needed Med times (B-1160) and the as-needed minimum gap (B-1146); care-booklet-4 now after med-intervals-4.

### B-1161 · bug · Sign-in two-factor step: a locked account (ACCOUNT_TEMPORARILY_LOCKED, 15 minutes) shows the generic 'wait a minute' message

- status: landed
- prd: fixes-ui
- owner: prd/fixes-ui
- commit: f1b65e268

- 2026-11-29 (prd/account-security-4): From account-security-4 slice 4: Better Auth's lock answers 429, so the step shows requestFailure's generic rate-limit text though the lock lasts 15 minutes. A specific message in authMessages.

### B-1162 · change · FormData text reads onto core/form.ts formString: the local text helpers in contactForm, periodFormData, providerFormData, todoFormData, detailsFormData, basicsFormData, helpActions, accountActions, suppressionsData, and the inline typeof reads in devices, assistants, home route, memberContact, PublicForm

- status: landed
- prd: code-health-15
- owner: prd/code-health-15
- commit: 8e9bce5f6

- 2026-11-29 (plan/code-health-10): Cut from B-1078 by the code-health-10 planner, 2026-11-29: the shouldRevalidate half fills code-health-10's six slices. File list from plans/code-health-7-prd.md Notes (medications form modules are B-1088's); re-derive on dev.
- 2026-11-29 (plan/code-health-15): Planned in code-health-15 (2026-11-29): slices 1-4 move the 14 modules onto formString, slice 5 adds a guard test. The API package's connect.ts copy and getAll reads are out of scope (PRD).

### B-1164 · bug · Connector read tools leave record ids (and nextCursor) out of their text, so an assistant that reads only text can't append, update, tag or page

- status: landed
- prd: fixes-bug
- owner: prd/fixes-bug
- commit: 4aaa5d8da

- 2026-11-29 (Robert Bo Davis): Reported by the user on staging 2026-11-29: Claude through the connector could not append to an event, no read tool gave it an id. Confirmed in code: protocol.ts sends text and structuredContent, and the ids and nextCursor are only in structuredContent; whether Claude passes that on is the report, not checked. A count over tools/*.ts found an id in the text only in list_groups and todays_doses (passId), so log_dose, conditions, tags, todos and providers are affected too. Fix: every read tool lists each record id in its text in one shared form (and the real nextCursor where it says to pass it back), with a test over the registry that every id in structured is in text; keep page sizes in mind.

### B-1165 · bug · Server search: a quoted phrase with a hyphenated word finds nothing when a word comes before it ("dentist follow-up")

- status: landed
- prd: fixes-bug
- owner: prd/fixes-bug
- commit: 484feb403

- 2026-11-29 (Robert Bo Davis): Reported by the user on staging 2026-11-29. Confirmed on local Postgres (fictional title): to_tsvector(english, "Dentist follow-up visit") is dentist:1 follow-up:2 follow:3 visit:5, so the phrase query dentist <-> follow (up is a stop word) fails: the compound token takes a position. "follow-up" typed alone and x-ray alone match; "dentist follow up" matches a spaced title. domain/search/search.ts tsTerm builds it, so the app server search is affected too; the device (FTS5) was not checked. Fix options for the planner: query each hyphen-joined run as alternatives with and without the compound offset, or index hyphens as spaces (a migration and reindex, needs more care). Test both sides with the same cases.

### B-1166 · change · Jot decides by the text's length whether words go in the title or the body, the same way for notes and events

- status: triaged
- prd: quick-entry-5
- owner:
- commit:

- 2026-11-29 (Robert Bo Davis): User 2026-11-29: "Jot adds a title in an event and a note body in a note. It should determine based on length of text which it should enter for both." In code: quickEntry.ts noteReading always sets title null and puts the line in text (kept to 10,000); both addEvent readings (from a provider, and eventFromText) put it in title with no text, and cut at TIMELINE_LIMITS.title (200 characters), so a longer event loses its words; addEventActionZSchema has no text field. Proposal, not the user word: one shared rule for both kinds in the parser; short text is the title alone; long text keeps ALL of its words in the body, with the first sentence (or short first line) as title when it is short enough; nothing is dropped. Add text to addEvent across its users: the runner twins (lib/assistant and assistantActionService), the preview card, Edit prefill, and the connector add_event if it lacks one. Where the cut falls is the planner question to the user (unless decided first). Not in scope: todos.
- 2026-11-29 (Robert Bo Davis): User 2026-11-29: "And whne the user lands on the new item, they should automatically be taken to whichever field is unfilled". Reading: when Jot opens the new note or event, focus goes to the empty one of title and body (the filled one untouched). Planner to check: both filled (nothing to steal focus for), a Viewer or someone else reading the entry later (no autofocus: only the creator just arriving from Jot), the live note editor loading before focus, and the phone keyboard (iOS opens it only within the tap gesture; say what it does when it cannot). One shared rule for both kinds.
- 2026-11-29 (Robert Bo Davis): User 2026-11-29: "with a keyboard ready to type". A requirement, replacing the "say what it does when it cannot" above: the phone keyboard is up on arrival. iOS opens it only for a focus inside the tap, and Jot saves, navigates and loads the editor after it, so find a way that keeps it up (Jot already solved a like problem opening: B-1128, reuse that). If the installed PWA cannot do it, the planner brings that to the user. Hand check on a real iPhone, installed and in Safari.
- 2026-11-29 (Robert Bo Davis): Where Jot lands today (useQuickEntry.ts, quickEntryCards.ts openAfterSave): one note or event opens its own page after an awaited save and navigate (outside the tap, hence the iOS limit); a provider event opens the unsaved new-event draft page instead; several things, or anything else, open nothing. The focus and keyboard rule covers both landings.
- 2026-11-29 (Robert Bo Davis): User 2026-11-29: "lets leave blank title for now so they can fill. I'll decide on your idea after some user testing." So: long text goes whole into the body and the title stays blank, the user landing in it with the keyboard up. The first-sentence title proposed above is parked until user testing: do not build it. The 60-character cut is a proposal the user did not rule on; planner default unless the user says otherwise. An event needs a title today: open it unsaved with the cursor in the title, text kept (also a proposal).

### B-1167 · bug · Connector dose and overview read tools (todays_doses, dose_schedule, past_doses, latest_vitals, group_overview) leave record ids out of their text (rest of B-1164)

- status: landed
- prd: fixes-bug
- owner: prd/fixes-bug
- commit: a76022b5a

- 2026-11-29 (prd/fixes-bug): Split from B-1164: todaysDoses.ts and doseSchedule.ts are med-intervals-2's hot files, so this waits until it lands; uses the shared id form slice fixes-bug/115 adds, and empties that slice's test's pending list.
- 2026-11-29 (prd/fixes-bug): Slice 115 (merged): use tools/textIds.ts; empty IDS_PENDING_B1167 in readTools.int.test.ts.

### B-1168 · change · Tabs redesigned to match the phone footer nav: a floating rounded bar with the active tab as an inset tinted pill, keeping each section's accent colour for the active highlight

- status: landed
- prd: fixes-ui
- owner: prd/fixes-ui
- commit: f1b65e268

- 2026-11-29 (Robert Bo Davis): From the user 2026-11-29: 'the tab system should be redesigned to match the mobile footer nav, but with the type based active hilight colors used in the current tabs'.
What exists: one look for both kinds of tabs, components/ui/tabLook.tsx (TAB_BAR, tabClass, CURRENT_FILL), drawn by TabNav (medications, planner, sign-in) and FormTabs (medication and provider forms). Today the bar is base-100 with a soft shadow, sections edge to edge, the current fill running to the bar's rounded ends. The footer nav (B-1129; TabBar in SectionNav.tsx, --tab-bar-* and --nav-current-* in app.css) is a 48px bar with the active tab a tinted pill inset 4px, on a translucent blurred surface (--tab-bar-glass, solid where unsupported).
Scope: change tabLook.tsx only where possible, so all five places follow. Active pill: inset as in the footer nav, in the accent's soft look (accents.ts) as now; primary where no accent is passed (sign-in, forms). Not changed: labels, icons, counts, markers, behaviour, 44px targets, sideways scroll, contrast (TabNav.browser.test.tsx). Undecided: whether tabs take the glass surface or stay solid. Check the ui-kit doc's TabNav lines ('no padding, gap or per-link rounding; the fill reaches its edges') and tabLook's comments, which this reverses.
- 2026-11-29 (Robert Bo Davis): User 2026-11-29 (ask tool): 'Mockup first'. The mockup covers light and dark, glass and solid; not triaged until they approve it.
- 2026-11-29 (Robert Bo Davis): Mockup pass 1 (awaiting the user's approval): .local/tabs-redesign/pass-1.html, https://claude.ai/artifact/NLed5W8b3dkkuDqzSAVYap. Shows today, A solid (proposed) and B glass, light and dark. Easy roles get no section accent, so they fall back to primary.
- 2026-11-29 (Robert Bo Davis): Approved by the user 2026-11-29: 'A is the way' (pass-1.html, option A). Build: 48px bar, 2px edge, solid --tab-bar-surface (base-100 light, base-300 dark; no glass, no blur), the footer nav's shadow, fully rounded; the active tab a pill inset 4px that slides (--motion; none under reduced motion); accent's soft look where a section passes one, else --nav-current-fill with --nav-current-ink (sign-in, forms, Easy roles). Replaces the 'Undecided' line above. Keep labels, counts, markers, sideways scroll (the pill scrolls with its tab), focus ring, 44px targets, print. Full width with equal tabs on phones, fit to tabs from sm, as today. tabLook.tsx, TabNav, FormTabs; component tests for the pill and contrast in both themes; update docs/domain/ui-kit.md. The mockup is at /Users/bo/git/caretook/caretook.com/.local/tabs-redesign/pass-1.html (gitignored: read it by that absolute path from a worktree).
- 2026-11-29 (Robert Bo Davis): User 2026-11-29: 'I don't love the text color change on selected. Can we stick to white on dark and primary on light? how does that look'. Shown as pass 2 (same file and link, first new section); back to inbox until they approve it. Selected text: primary in light, white in dark, everywhere; the pill keeps the accent tint. Bar and pill stay as approved (option A).
- 2026-11-29 (Robert Bo Davis): User 2026-11-29, on pass 2: 'nope black on light mode as ell'. Final text rule, replacing every ink line above: selected tab text and icon are black in light (base-content) and white in dark, on every tab bar, accented or not; only the pill carries color (accent soft fill, else --nav-current-fill). The rest of option A stands. Mockup pass 3, same file and link, first new section.
- 2026-11-29 (Robert Bo Davis): User 2026-11-29 (ask tool), on pass 3: 'Build it as is'. Approved on the stated text rule; the mockup was never checked rendered, so check the built tabs in both themes.

### B-1169 · change · Medication chart (weekly sheet): room to write the time given on each dose, and each Med time's header row markable once per day (G, S or R, time, initials) when every med in it got the same answer

- status: triaged
- prd: care-booklet-2
- owner:
- commit:

- 2026-11-29 (Robert Bo Davis): User 2026-11-29: 'The medication chart needs a bit more work. It needs a time given. And the "med time" header should be able to be marked as one set with the same data when all individual meds were G,S, or R. Though it is giong to get messy. See what the system comes up with.' The planner designs it; no mockup was asked for. Today (components/print/weekly/WeeklyChart.tsx, shared by the booklet and print/week): DoseCell has G/S/R boxes and an initials line, a time only for interval doses; the as-needed rows already have a Time line; a Med time's header is one cell across all eight columns (colSpan 8) with no marks. Mess to avoid: day columns are 11% wide, so a Time line in every cell adds height; a header mark and single marks that disagree need a printed rule; a Med time with no dose on a day needs an empty header cell; keep boxes separate and square so a photo reads them; landscape fit; MarksLine/WriteIn conventions (docs/domain/booklet.md).

### B-1170 · feature · Connector: log_past_doses takes the time given written on the medication chart, and one Med time mark answers all its doses, instead of logging each at its scheduled time

- status: triaged
- prd: care-booklet-2
- owner:
- commit:

- 2026-11-29 (Robert Bo Davis): Pairs with B-1169 (same user request, 2026-11-29); land them together. Today sheetDoseMarkZSchema (schema/medications/doseRecord.ts) has medicationId, day, scheduled time, at (a fall-back disambiguator, not a given time), status and note; logPastDoses logs at the scheduled time, so a written time would be lost. Decide how a Med time mark expands to its doses and what a disagreeing single mark does. Never changes a dose already logged.

### B-1171 · change · Care booklet page picker: one 'Unselect all' button that turns into 'Select all'

- status: landed
- prd: fixes-ui
- owner: prd/fixes-ui
- commit: f1b65e268

- 2026-11-29 (Robert Bo Davis): User 2026-11-29: 'also need an "unselect all" that tuns into "select all" option on the pages to print selector'. Where: routes/app/groups/booklet/route.tsx, the checklist driven by ?pages= (all ticked when absent). One button that changes label. Not specified: the label when only some are ticked (proposed: Unselect all while any is ticked, Select all when none is). Go through the same asked ref and replace navigation as tick, so quick ticks still count. Reuse a shared select all control if there is one. Component test in booklet.browser.test.tsx.
- 2026-11-29 (Robert Bo Davis): User 2026-11-29 (ask tool): 'Unselect all'. It reads Unselect all while any page is ticked, Select all only when none is. Settles the 'Not specified' line above.

### B-1172 · change · Every individual print page links to the Print care booklet screen

- status: landed
- prd: fixes-ui
- owner: prd/fixes-ui
- commit: f1b65e268

- 2026-11-29 (Robert Bo Davis): User 2026-11-29: 'all individual print pages should have a link to the "print care booklet" screen.' Three print routes today, each with its own on-screen controls: medications/print/route.tsx (list), medications/print/week/route.tsx (chart), profile/print/route.tsx (emergency sheet). The link goes to appUrls.booklet(groupId), named 'Print care booklet' as in ProfileHeader.tsx; one shared control on all three, never printed (print:hidden). Printing from an entry's own page (entry/EntryPageHeader.tsx) is not a print page and is out of scope unless the user says so; staff access codes (admin) are unrelated. Component test: each route shows the link.
- 2026-11-29 (Robert Bo Davis): User 2026-11-29 (ask tool): 'Only the three pages'. Entries' own Print stays as it is.

### B-1173 · bug · seedRefusal and resetRefusal trust the APP_ENV label, not which database they're connected to

- status: triaged
- prd: hosting
- owner:
- commit:

- 2026-11-29 (prd/fixes-bug): From slice 118 (B-346), by reading: APP_ENV=staging with production's URL would seed or wipe production. Needs the database's identity, e.g. a marker row naming its environment read before any write (then it isn't a pure env check); touching a live database is the user's step.
- 2026-11-29 (prd/fixes-bug): fixes-bug lane check 2026-11-29: not in wave 48. A marker row needs a migration (med-intervals-2's hot files) and writing it in the live databases is the user's step.
- 2026-11-29 (Robert Bo Davis): Moved from fixes-bug, 2026-11-29, on prd-fixes-bug's advice: it needs a migration and a marker row written in the live databases, the user's step.

### B-1174 · bug · logError's framesOf keeps any message line that starts with 'at', so a multi-line error message can leak a line into server logs

- status: landed
- prd: fixes-bug
- owner: prd/fixes-bug
- commit: db1bcb929

- 2026-11-29 (prd/fixes-bug): From slice 119 (B-349), by reading, not reproduced. packages/data/src/logging.ts.
- 2026-11-29 (prd/fixes-bug): Slice 121 (9b801c0a0): frames print only when the stack starts with the error's own header and every line after it is a frame. Known limit: a message cut after the throw to an exact leading part, whose dropped lines are all shaped like frames, still prints them.
- 2026-11-29 (prd/fixes-bug): Slice 121 (9b801c0a0): frames print only when the stack starts with the error's own header and every line after it is a frame. Known limit: a message cut after the throw to an exact leading part, whose dropped lines are all shaped like frames, still prints them.

### B-1175 · bug · Better Auth's own logger prints a raw DrizzleQueryError with its query and params

- status: landed
- prd: fixes-bug
- owner: prd/fixes-bug
- commit: 98fd8a4fe

- 2026-11-29 (prd/fixes-bug): From slice 119 (B-349): seen in test output (oauth-provider 'could not seed resources'); whether deployed logs carry user values is unchecked.

### B-1176 · bug · The admin-grant and db-access workflows show the operator-typed email and reason in public Action logs

- status: landed
- prd: fixes-bug
- owner: prd/fixes-bug
- commit: e59c56ad8

- 2026-11-29 (prd/fixes-bug): From slice 119 (B-349): EMAIL and REASON are step env, which Actions prints; the scripts' run names and success lines, and parse*Args errors, echo them too.

### B-1177 · bug · Unbatched cron purges (purgeSent, rateLimitService.purge) could time out forever on a large backlog under the app role's 30s statement_timeout

- status: landed
- prd: fixes-bug
- owner: prd/fixes-bug
- commit: d68c31caa

- 2026-11-29 (prd/fixes-bug): From slice 120 (B-345): fine at today's size (every minute); after a long outage each run could fail and never shrink. Batch them.

### B-1178 · bug · app-shell.spec's Easy helper step counts and soft-deletes seeded entries when run within a minute of datastore:reset

- status: landed
- prd: fixes-tooling
- owner: prd/fixes-tooling
- commit: d0d4110a5

- 2026-11-29 (prd/onboarding-3): scripts/browser-checks/app-shell.spec.mjs, 'easy role: the owner's choice reaches the member's device': mine() counts caretaker@'s entries with created_at >= now() - 1 minute, and the finally soft-deletes them all. Right after pnpm datastore:reset the seed rows fall in that window: 2026-11-29 19:29 in onboarding-3, 158 received for 1 expected (rows created 00:29:02 UTC, test 00:29:33), and 157 seed rows were soft-deleted in that worktree's database, after which the retry passed (logged FLAKY in .browser-flakes.log). Scope count and cleanup by the entry's TAG text, not by time. Whether the file's earlier flakes share this cause wasn't checked.

### B-1179 · change · Condensed provider rows get a second row for their tags, badges and icons, so the name isn't cut off

- status: landed
- prd: fixes-ui
- owner: prd/fixes-ui
- commit: f99440eb0

- 2026-11-29 (Robert Bo Davis): User 2026-11-29, with a phone screenshot of the Providers list (dark, Condensed): 'The provider entries need a second row for all of the tags and icons'. Seen there: 'Dr. ...' beside Primary and a tag, 'Westside Famil...' with 'Pri...', 'Mercy Gener...' with 'H.'.
Where: the condensed branch of components/providers/ProviderCard.tsx, the one place (drawn through ProviderListItem and by a medication's Prescriber/Pharmacy; check its other callers). Today one flex row holds the icon, name, specialty, badges, QuickTags, contact action and trailing.
Scope: row 1 is the type icon, name and specialty (full width); row 2, aligned under the name, is the Primary/Past badge, the tags (QuickTags) and, at its end, Add tag and the contact action(s). Keep 44px targets, the stretched name link, the label line, trailing (a link's Remove), removed rows and ROW_CHIPS. Full look unchanged.
Proposed, not from the user: the second row at every width, so there is one layout; a row with nothing for row 2 (a viewer, no tags, badge or contact) stays one line. Medication rows are not asked for. Condensed is described as 'one dense line' in ProviderCard's and ProviderListItem's comments and the providers and components docs: update them. Test in providerCard.browser.test.tsx: at phone width a long name keeps the room row 2 took from it.

### B-1180 · bug · entry.server.tsx prints a render error raw (console.error), which can carry values into server logs

- status: landed
- prd: fixes-bug
- owner: prd/fixes-bug
- commit: a76022b5a

- 2026-11-29 (prd/fixes-bug): From slice 122 (B-1175), by reading, not reproduced: use logError (docs/domain/api.md, Logging).

### B-1181 · bug · Better Auth's core logger outside an endpoint has no setting, so adapter messages on $context calls (JSON parse errors, staff emails) could print values

- status: landed
- prd: fixes-bug
- owner: prd/fixes-bug
- commit: a76022b5a

- 2026-11-29 (prd/fixes-bug): From slice 122 (B-1175), by reading, no path of ours found that reaches it: check the $context calls first; close it if none does.

### B-1182 · bug · Primary count badge on tabs is 4.13:1 in dark (wants 4.5:1)

- status: landed
- prd: fixes-ui
- owner: prd/fixes-ui
- commit: f99440eb0

- 2026-11-29 (prd/fixes-ui): Found by slice 137 (B-1168): badge badge-primary in TabContent (ui/tabLook.tsx) when no accent is passed; its classes predate the slice. Contrast test only asserts accented bars.

### B-1183 · change · The first-entry setup nudge opens Jot ('Jot down your first entry?'), for setters and invited members

- status: triaged
- prd: onboarding-4
- owner:
- commit:

- 2026-11-29 (Robert Bo Davis): User 2026-11-29, agreeing to the proposal that the existing first-entry nudge becomes the Jot nudge: 'yes. we need the first nudge to be jot entry.' 
Where: routes/app/groups/layout/useSetupNudges.ts: MESSAGES.entry ('Log a first entry on the timeline?') and OPEN_URLS.entry (appUrls.newEntry, the note form). Open calls openQuickEntry (lib/assistant/quickEntryOpen) in the press handler itself, so the phone keyboard opens, instead of navigating. No new nudge id or stored value; done stays hasEntry (an entry from any form counts). Same for onboarding-3's invited-member first-entry nudge: read its code as landed. Wording proposed in the session: 'Jot down your first entry?'.
Reading: 'the first nudge' taken as the first-entry nudge, its place in the order unchanged (after 'help'). The user was asked to say if they meant first in the order. Viewers and others who can't log get no first-entry nudge and no Jot (B-1153).

### B-1184 · feature · Jot's sheet has a ? icon button that opens the quick tips any time, also after they stop showing by themselves

- status: landed
- prd: quick-entry-4
- owner: prd/quick-entry-4
- commit: be34d61fc

- 2026-11-29 (Robert Bo Davis): User 2026-11-29: 'We'll also want the cheat sheet to be linked to from the new jot modal. Maybe in the "quick tips" section and add a ? icon button to that modal that pulls up the quick tips even after the "auto show" is done.'
The cheat sheet link is already quick-entry-4 slice 4 (under the empty box, and in QuickEntryTips). New here: the ? button. Build it with slice 4, which edits the same files (QuickEntryTips.tsx, QuickEntryBox.tsx), or as a slice right after it.
Scope: an IconButton with a question-mark icon (lucide CircleHelp or the version's name for it) in the Jot sheet, label 'Quick tips', aria-expanded, 44px. It toggles the tips panel, on request however many focuses were used and after 'Hide these tips for good'. Opening it never counts as one of TIPS_FOCUSES, and closing it by ? or by its X never un-dismisses or dismisses the automatic showing: only the X of an automatic showing is 'for good', so the X's label must differ (Close) when the panel was asked for. useQuickEntryTips shows only while the box is idle (empty): on request it should show with a line typed too, without hiding the cards (the planner of the slice picks where). Focus stays in the field on a phone (no keyboard drop). The tips' words are aria-hidden today because the box's description says the same: opened by a button, the panel must be readable by screen readers.
Undecided: with the ? button there, whether slice 4's quiet 'What can I say?' line under the empty box is still wanted; the user was told. Until they say, slice 4 stands as planned. Guests without Jot (Viewers, B-1153) see neither. Tests: component, in quickEntrySheet.browser.test.tsx or quickEntryHelpLink.browser.test.tsx.
- 2026-11-29 (Robert Bo Davis): User 2026-11-29: 'I want the what can I say, but we'll need to refine the examples a bit'. The 'What can I say?' line under the empty box stays (slice 4 as planned), beside the ? button. Settles the Undecided line above. The examples' wording is being worked out with the user: check B-896's notes before slice 1.

### B-1185 · change · Phone footer nav: the Jot circle sits a few px higher

- status: landed
- prd: fixes-ui
- owner:
- commit: 9eb35821c

- 2026-11-29 (Robert Bo Davis): User 2026-11-29: 'I also want the jot icon on mobile footer nav to move up a few more px.' Where: --tab-bar-jot-rise in apps/web/app/app.css, 0.875rem (14px). Proposed: 1.125rem (18px, 4px up), the amount not from the user; the 68px circle then overhangs the 48px bar's foot by 2px instead of 6px. The space kept under the page and the toasts' lift derive from the same token: check both follow, and update the comment above it that names 14px. Phone only.
- 2026-11-29 (Robert Bo Davis): User 2026-11-29: 'set it to .95rem'. Done in the main checkout's working tree on dev, uncommitted until the user asks: --tab-bar-jot-rise 0.95rem (15.2px; the circle overhangs 4.8px), comments, and the pinned numbers in three component tests (pass). Replaces the proposed 18px. fixes-ui: don't build this one.

### B-1186 · bug · An invite sign-up whose credential write fails after the user row is made leaves an account with no password and answers as if it already existed

- status: landed
- prd: fixes-bug
- owner: prd/fixes-bug
- commit: 07b25b7c8

- 2026-11-29 (prd/fixes-bug): From slice fixes-bug/126, by reading packages/auth/src/tickets.ts (createUser then linkAccount, not in one transaction; the catch takes the new row for a concurrent sign-up): the person would need the password reset to get in. The access-code path is one transaction and isn't affected.

### B-1187 · bug · A server render error inside a Suspense boundary is never logged for bots and the SPA shell (shellRendered is only set at onAllReady)

- status: landed
- prd: fixes-bug
- owner: prd/fixes-bug
- commit: 2ff9c97b3

- 2026-11-29 (prd/fixes-bug): From slice fixes-bug/125, by reading entry.server.tsx; the document still answers 500, only the log line is missing.
- 2026-11-29 (slice/fixes-bug/129): Fixed for content that fails after the shell (slice 129). Still unlogged, in every mode and from before: an error thrown in a boundary on the first pass, before onShellReady (500, 0 log lines; probed).

### B-1188 · bug · Jot reads dictated lines wrong: a comma after to-do, numbers as words, dash variants, to-dos, to-do list, a final period

- status: triaged
- prd: jot-parser
- owner:
- commit:

- 2026-11-29 (Robert Bo Davis): User 2026-11-29: 'does to-do work for todos as well? voice to text is going to spell it "correctly"'; then 'You can go ahead and file the ones you found in a jot-parser topic on hold'. Typed through parseQuickEntry 2026-11-29 (group: Dr Lee, Metformin, Tylenol, member Sam, pass Evening meds), not real dictation.
Misread: 'to-do, call pharmacy tomorrow' = an empty, blocked todo plus a second todo; 'Pain four left knee' = a symptom named that, no severity; 'to-do' with U+2011 or U+2013 = a todo titled 'To-do call pharmacy'; 'to-dos call pharmacy' = a note; 'To-do list call pharmacy' = a todo titled 'List call pharmacy'; 'Pain 4 left knee.' = note 'left knee.' (the period kept). First two proposed as the most important.
Already right: todo, to-do, to do (any case, with a colon, with a final period, after a comma, 'add a to-do ...'), 'Blood pressure 130 over 85, heart rate 72.', 'Temp 99.1°', 'Doctor Lee Friday at 2 PM', 'gave metformin at 8:00 a.m.', 'Gave evening meds.', 'Note: ...'.

### B-1189 · bug · Jot misreads: an event's end time as its title, 'appointment with', 'after breakfast' and 'since lunch' in a symptom's name, 'no fever', 'remind Sam to'

- status: triaged
- prd: jot-parser
- owner:
- commit:

- 2026-11-29 (Robert Bo Davis): User 2026-11-29: 'You can go ahead and file the ones you found in a jot-parser topic on hold'. Typed through parseQuickEntry 2026-11-29 (group: Dr Lee, Metformin, Tylenol, member Sam, pass Evening meds), not real dictation.
'event Dr Lee Friday 2pm to 3pm' = an event titled '3pm'; 'appointment with Dr Lee Friday 2pm' = titled 'Event with Dr Lee'; 'dizzy after breakfast' and 'headache since lunch' = symptoms named with the whole phrase; 'nausea, no fever' = also a symptom named 'No fever'; 'remind Sam to call the pharmacy' = a note, not a todo for Sam. Also seen: 'skipped metformin, upset stomach' = a dose and a separate note 'upset stomach'. What each should read as isn't decided.

### B-1190 · plan · In-depth planning and testing of Jot before launch

- status: triaged
- prd: jot-parser
- owner:
- commit:

- 2026-11-29 (Robert Bo Davis): User 2026-11-29: 'Add a task to do some in depth planning/testing of jot before launch.' Scope not set: work it out with the user (candidates: real dictation on phones, the misreadings in B-1188 and B-1189, the held quick-entry-find and jot-search-filter commands). Plan with the user, not an unattended planner; jot-parser is on hold.
- 2026-11-29 (Robert Bo Davis): User 2026-11-29: the cheat sheet's and tips' examples (B-896) are to be revised 'once we don the final testing of jot an it is feature complete'. Include that revision here.

### B-1191 · bug · Mail skipped when a group is deleted is never purged: skipGroupMail sets no sent_at, which purgeSent filters on

- status: landed
- prd: fixes-bug
- owner: prd/fixes-bug
- commit: 8c79139d2

- 2026-11-29 (prd/data-rights-2): From data-rights-2 slice 2's review, read in code (careGroupService.skipGroupMail, packages/notifications/src/outbox.ts purgeSent), not reproduced: rows skipped as groupDeleted keep recipient and bodies for good. Fix: set sentAt to now(), as accountDeletionService.emptyMail does, plus the rows already skipped. Also check 'sending' rows there.

### B-1192 · change · After an account is deleted, its address can stay in email_suppression, dev_mail, contact messages, the waitlist and mail to others that names the person

- status: triaged
- prd: data-rights-3
- owner:
- commit:

- 2026-11-29 (prd/data-rights-2): data-rights-2 slice 2's list; the retention sweep's planner decides (skeptic s109 left suppression there).

### B-1193 · bug · Deleting an account could deadlock with a join approval or invite accept on the same account and group (different lock order)

- status: triaged
- prd: data-rights-3
- owner:
- commit:

- 2026-11-29 (prd/data-rights-2): data-rights-2 slice 2, from reading, not reproduced: deletion locks account, groups, memberships; a membership insert takes its FK locks group first and an invite accept locks the invite first. Postgres aborts one side whole; nothing retries. Retry on 40P01, or one lock order.

### B-1194 · bug · An access code's concurrent sign-up with one inbox errors (500) instead of answering as an existing account

- status: landed
- prd: fixes-bug
- owner: prd/fixes-bug
- commit: 36876cfc1

- 2026-11-29 (prd/fixes-bug): From slice fixes-bug/128, reproduced with a scratch test: signUpWithAccessCode looks the inbox up only on db:transaction, but the unique email key's failure comes back as baseModel:create. Likely fix: isInboxTaken(result), which also stops looking up unrelated failures.

### B-1195 · bug · A one-use invite link can't be retried after its sign-up's account write fails

- status: dropped
- prd: fixes-bug
- owner: prd/fixes-bug
- commit:

- 2026-11-29 (prd/fixes-bug): From slice fixes-bug/128, seen in a scratch test (db:transaction, then ticket:invalid): the use is counted before the account is written, and ticketFor refuses a used-up link before useLinkForSignUp can recognize the address's earlier use. Keep the use counted for an address with an account too (B-333).
- 2026-11-29 (prd/fixes-bug): Slice 131: letting a counted address retry a used-up link tells a holder who tried through it (B-333), so the use is given back when the account write fails instead.
- 2026-11-29 (prd/fixes-bug): Slice 131 withdrawn (its branch changes no file): giving the use back on a failed write would make the sign-up answer leak cheaper to probe, and the link's state a second signal. Fix that item first, then decide whether B-1195 is worth it; the alternative is a new link.
- 2026-11-29 (prd/fixes-bug): Dropped: ask a616 took its default (close it: the inviter makes a new link) at 22:40 on 2026-11-29, unanswered; the user can veto it under 'decided for you'. Skeptic s163.

### B-1196 · change · Sheet titles sit in the card's left corner, mirroring Close (Jot and every card sheet)

- status: landed
- prd: fixes-ui
- owner:
- commit: 48c2b4acd

- 2026-11-29 (Robert Bo Davis): User 2026-11-29: 'the "jot" modal title needs to be moved further to the right in the header. It looks weird with the x offset horizontally and Jot aligned with the entry box'; asked, they picked the left corner, mirroring Close, on all sheets; then 'that works for me' and 'commit and push'. Done on dev as 48c2b4acd; fixes-ui: don't build this one.

### B-1197 · bug · Text on solid primary in dark is about 4.13:1 (wants 4.5:1): check primary buttons and other solid-primary surfaces

- status: landed
- prd: fixes-bug
- owner: prd/fixes-bug
- commit: c7822703f

- 2026-11-29 (prd/fixes-ui): Found by slice 143 (B-1182), which measured the pair only on the tabs' count badge (primary-content on solid primary, dark). Not measured elsewhere: btn-primary, bg-primary and the Jot pen use the same pair. Fixing the token in one place may be better than per surface; a theme colour change is the user's to see.
- 2026-11-29 (Robert Bo Davis): User, 2026-11-29: 'just move them to fixes-bug and tell it to pick them up' (a hotfix request was withdrawn).

### B-1198 · bug · A server render error thrown in a Suspense boundary on the first pass is logged in no mode

- status: landed
- prd: fixes-bug
- owner: prd/fixes-bug
- commit: 8c79139d2

- 2026-11-29 (prd/fixes-bug): From slice fixes-bug/129 (rest of B-1187), seen in a throwaway unit probe: React calls onError before onShellReady and the shell then succeeds, so nothing rejects and handleError never sees it (500, 0 log lines; a failed native prerender gives no reason). Likely fix: hold pre-shell errors, log them at onShellReady, drop them at onShellError.

### B-1199 · bug · A very large data export may exceed the hosting platform's response size limit (account.export returns the whole file in one JSON answer)

- status: triaged
- prd: data-rights-3
- owner:
- commit:

- 2026-11-29 (prd/data-rights-2): data-rights-2 slice 4, unmeasured: nothing caps it client side; Vercel functions limit non-streamed bodies (about 4.5 MB). Measure with a big group; stream or split if needed.

### B-1200 · change · Native download of the data export: an <a download> on a blob URL may need a native save or share in Capacitor

- status: triaged
- prd: hosting
- owner:
- commit:

- 2026-11-29 (prd/data-rights-2): data-rights-2 slice 4; goes with Capacitor readiness (B-325, B-564).

### B-1201 · bug · Mail being sent when its group is deleted can be sent again after the deletion, and skipped invite mail keeps its body until the purge

- status: landed
- prd: fixes-bug
- owner: prd/fixes-bug
- commit: df1957997

- 2026-11-29 (prd/fixes-bug): From slice fixes-bug/133 (rest of B-1191), by reading: skipGroupMail takes only pending rows, so a sending row with a stale claim, or a failed send going back to pending, can go out after the deletion. Skipping sending rows as well loses the send's record (providerMessageId, bounces) and the blanking deliverDue does for sensitive mail (groupInvite, ownerInvite). Pending ones skipped at deletion keep their body for 30 days too, against ops/data-copies.md; packages/data can't read the registry's sensitive flag. See how data-rights-2's emptyMail does both. Also: the purge's undated statement is unmeasured (no EXPLAIN run; updated_at has no index).

### B-1202 · bug · An invite link's sign-up answer can still differ by whether the address has an account, when the account write is made to fail (B-333)

- status: landed
- prd: fixes-bug
- owner: prd/fixes-bug
- commit: 4f9ab0483

- 2026-11-29 (prd/fixes-bug): From slice fixes-bug/131, confirmed by a test at the model level (commit 3a3e91aa1 on slice/fixes-bug/131, not over HTTP). Input the route accepts but Postgres refuses fails only where a row is written, so refuse it first, for every address alike: for all free text a sign-up writes. Check access codes too (the group's fields; accessCodeService.refusal). Blocks B-1195.

### B-1203 · bug · After an account is deleted, another signed-in device with unsent changes may keep its closed local copy with no owner left to reopen it

- status: triaged
- prd: data-rights-3
- owner:
- commit:

- 2026-11-29 (prd/data-rights-2): Found at data-rights-2's last landing, by reading, not reproduced: an ended session with changes waiting keeps the device's copy closed for its owner (session-end.spec.mjs), and after a deletion that owner can't sign in again. Likely fix: wipe when the server says the account is gone. The deleting device itself is wiped (tried in a browser).

### B-1204 · change · No integration test calls account.delete and account.deleteBlockers through the router (only the service and the card are tested)

- status: triaged
- prd: data-rights-3
- owner:
- commit:

- 2026-11-29 (prd/data-rights-2): From data-rights-2 slice 5's hand-off. callLimits.int and procedureSweep.int cover the limits and auth.

### B-1205 · bug · CI flake: apps/web/app/routes/app/groups/period/period.browser.test.tsx: deleting Delete asks first, saying the period before runs on; then the list, without it, and the delete is queued

- status: landed
- prd: fixes-tooling
- owner: prd/fixes-tooling
- commit: eb90a4445

- 2026-11-29 (prd/quick-entry-4): Seen once at components on prd/quick-entry-4 9db9de30, run 46341332374; green on the synced rerun 46342256667. quick-entry-4 doesn't touch the file.

### B-1206 · change · Sign-in page in a browser shows the marketing header (not in the installed PWA)

- status: landed
- prd: fixes-bug
- owner: prd/fixes-bug
- commit: c7822703f

- 2026-11-29 (Robert Bo Davis): User, 2026-11-29: 'In a browser (not installed PWA), the sign in page needs the marketing header.' Starting points: apps/web/app/routes/sign-in.tsx, routes/account/AuthCard.tsx (the shared card, min-h-dvh main), routes/marketing/layout/MarketingHeader.tsx. Reuse that header. /sign-in is a shared route: not in the native build either (marketing routes are web only).
- 2026-11-29 (Robert Bo Davis): User, 2026-11-29 (asked which pages): 'All signed-out account pages (Recommended)': sign-in, reset password, verify email, invite and join links, in a browser; not in the installed PWA.
- 2026-11-29 (Robert Bo Davis): User, 2026-11-29: 'just move them to fixes-bug and tell it to pick them up' (a hotfix request was withdrawn).

### B-1207 · bug · Group deletion mail leftovers: a non-sensitive row in sending keeps its body until the purge, a batch already claimed can still send once, and the purge's undated statement was never EXPLAINed

- status: triaged
- prd: data-rights-3
- owner:
- commit:

- 2026-11-29 (prd/fixes-bug): Rest of B-1201 (ask a610 left these out). Emptying sending rows needs deliverDue to refuse an emptied body, else a clock skew sends a blank email. Batch: up to 100 rows are held in memory, so a row claimed before the deletion commits goes out once; a fix re-reads per send. Clock skew: expires_at is the database's now(), compared with Date.now().
- 2026-11-29 (Robert Bo Davis): Moved from fixes-bug, 2026-11-29 (retention after a deletion, like B-1192), on prd-fixes-bug's advice. An agent's edit for its sibling B-1201 was denied there and the user's answer to a610 covers only B-1201's files: these edits may need the user's own approval; moving it grants none.

### B-1208 · change · Marketing header on phones shows a visible Log in button, not only in the hamburger menu

- status: dropped
- prd: fixes-bug
- owner: prd/fixes-bug
- commit:

- 2026-11-29 (Robert Bo Davis): User, 2026-11-29: 'mobile nav marketing header should have a visible log in button, not bury the action in hamburger. hand that to fixes-bug too'. apps/web/app/routes/marketing/layout/MarketingHeader.tsx. Same component as B-1206 (the header on signed-out account pages).
- 2026-11-29 (Robert Bo Davis): Backlog session: the header's existing label is 'Sign in' (words.signIn); the user said 'log in'. Suggest keeping the one existing label unless the user says to rename it. Below md, Sign in sits only in the disclosure menu while Join the waitlist stays visible: fit logo, Sign in, waitlist and menu at 320px.
- 2026-11-29 (Robert Bo Davis): User, 2026-11-29: 'cancel that. it is fine. The menu is fast and the Join the waitlist is really the CTA on marketing'

### B-1209 · change · Marketing header's hamburger menu opens and closes with motion

- status: landed
- prd: fixes-bug
- owner: prd/fixes-bug
- commit: 8c49f963d

- 2026-11-29 (Robert Bo Davis): User, 2026-11-29: 'The hamburger menu DOES need some motion, though'. MarketingHeader.tsx: the panel is toggled by the hidden attribute and the icon swaps Menu to X at once. Reuse the app's existing motion conventions; off under prefers-reduced-motion; keep it quick (they like that the menu is fast); closed links stay out of the tab order; Escape and focus return unchanged.
- 2026-11-29 (Robert Bo Davis): User, 2026-11-29: 'that is not a blocker to staging deploy'

### B-1210 · bug · Primary used as text in dark is low contrast: the feeling tiles' checked text measures 2.95:1, and link-primary/text-primary text wasn't measured (wants 4.5:1; text-primary-ink is the existing fix)

- status: landed
- prd: fixes-ui
- owner: prd/fixes-ui
- commit: 391248331

- 2026-11-29 (prd/fixes-bug): From slice fixes-bug/137 (B-1197): CHOICE_TILE checked (FeelingFields.tsx) measured 2.95:1 in dark; btn-outline leaves the fill transparent, so the text is primary on a card. Other link-primary and text-primary uses (account and details settings links, the two-factor link, ComboBox's Create row, marketing) were only seen in a grep.

### B-1211 · change · Home page: a 6th intro card for Jot, the timeline card without its Jot mention, and a new title for the planner card

- status: landed
- prd: fixes-ui
- owner: prd/fixes-ui
- commit: 391248331

- 2026-11-29 (Robert Bo Davis): User, 2026-11-29, approved this copy ("A sounds good") for a 6th card in the home page's What Caretook helps with grid (an even count in two columns: "Odd numbers irritate me on desktop"). Second, right after the timeline, icon quickEntry:
title: Just jot it down
body: Log entries in a few words, typed or spoken with the dictation already built into your phone. Jot "bp 130/85, gave metformin, pain 4 left knee" and Caretook sorts it into a reading, a dose and a symptom for you to check and save.
The timeline card drops its Jot mention (shown to the user with it): Log what happened today: a symptom, a reading or a visit, in a few taps. Everyone in the family sees the same timeline, in order.
File: apps/web/app/routes/marketing/home/content.ts (helps.items). Check that Jot really reads that example into a reading, a dose and a symptom.
Also, the user, 2026-11-29: '"What\'s coming up" sounds like the feature isn\'t built yet' (the planner card's title): the new title is being picked with the user; don't build that part until it's noted here.
- 2026-11-29 (Robert Bo Davis): User, 2026-11-29: 'your pick works': the planner card's title is 'A planner you share' (body unchanged). The features page's heading 'A planner for what's coming up' becomes the same, as recommended with it (features/content.ts). Nothing in this item waits on the user now; the earlier 'don't build that part' is lifted.

### B-1212 · change · Marketing copy: home, FAQ and About say you delete your account yourself in Settings, not by writing to us

- status: landed
- prd: fixes-ui
- owner: prd/fixes-ui
- commit: 391248331

- 2026-11-29 (Robert Bo Davis): User, 2026-11-29: 'Lets fix the "write to us" stuff' (after the backlog session listed home, FAQ and About, offered the home wording below, and proposed the legal lines go to B-358). Self-service deletion (B-53) and download (B-52) are on dev. Ships with or after that code on each site.
Home (home/content.ts, promise 'Yours to delete'), wording shown to the user: "Delete your account and what's tied to it yourself, any time, in Settings. Records you added to a shared care group stay with the group."
FAQ (faq/content.ts, 'How do I delete my data?') and About (about/content.ts): drafts, say the same and no more than the app does: Settings, Account; a care group only they are in goes too; records in shared groups stay, shown as added by "Former member"; the only owner of a shared group makes someone else an owner or deletes the group first. Don't promise that every trace is gone (B-1192, B-1203 are open).
The legal pages (privacy, terms, health-data-privacy) are NOT part of this: B-358.

### B-1213 · change · Marketing: Join the waitlist (header and hero) scrolls smoothly to the form instead of jumping

- status: landed
- prd: fixes-ui
- owner: prd/fixes-ui
- commit: 704dfc158

- 2026-11-29 (Robert Bo Davis): User, 2026-11-29: 'We need motion for page scroll on Join the waitlist click in header and hero. It is confusing when the jump is instant and you don't know it was actually a scroll. Make that the 3rd'. MARKETING_LINKS.waitlist (site/pages.ts), MarketingHeader.tsx, the hero. Suggestions: instant under prefers-reduced-motion; the form clears the sticky header; from another page (a navigation to home) check what happens and don't animate the whole page load; keyboard focus unchanged or improved.
- 2026-11-29 (prd/fixes-ui): fixes-ui slice 144: MarketingHeader's active page link (text-primary) measures 2.95:1 in dark on base-100; use text-primary-ink in the slice that takes this item, once fixes-bug's header (B-1209) is in dev.

### B-1214 · bug · Medication delete may leave its page open when the live query reports it before the action answers (MedicationStatusActions' onDone)

- status: landed
- prd: fixes-bug
- owner: prd/fixes-bug
- commit: a9d0acbbf

- 2026-11-29 (prd/fixes-tooling): Found by fixes-tooling slice 135 (B-1205, the same race on the care period page, fixed there by useDeletePeriod). Read only, not tested: MedicationStatusActions' fetcher is in a component the live query can unmount, so its onDone can miss a Delete; the medication page passes onSubmit instead, the edit sheet passes onDone (groups/medications/edit/route.tsx). First check whether the sheet's own gone handling covers it.
- 2026-11-29 (prd/fixes-bug): Slice 140 (d10182c1b): not a bug. Both callers already handle either order (page: removedHere on the live row; sheet: its gone effect and onDone). 6 component tests pin it; no app code changed.

### B-1215 · bug · Medication page: after a refused Delete, someone else's later delete sends you to the list silently instead of saying it was deleted

- status: landed
- prd: fixes-bug
- owner: prd/fixes-bug
- commit: cfa8cdba0

- 2026-11-29 (prd/fixes-bug): Found reading in fixes-bug slice 140, not tested: medication/route.tsx sets removedHere when Delete is sent and never clears it after a refusal. Clear it when the write is refused.
- 2026-11-29 (prd/fixes-bug): Left after slice 141, by reading: a refusal is missed (the flag stays set) if the dialog is cancelled mid-write and another opened (fetcher.reset), Restart is sent mid-write, or the person becomes a viewer mid-write. The window is one local write.

### B-1216 · bug · Primary icons on a primary tint or a dark card are under 3:1 in dark

- status: landed
- prd: fixes-ui
- owner: prd/fixes-ui
- commit: 704dfc158

- 2026-11-29 (prd/fixes-ui): fixes-ui slice 144 (B-1210), 2026-11-29: text-primary on bg-primary/15 is 2.56:1 in dark (MedicationIcon, DetailHeader's primary tone, PassList), on bg-primary/10 2.69 (marketing ICON_TILE), a bare primary icon on base-100 2.95 (EasyNow, EasyTodos, if on base-100). Many are decorative beside a name; measure which carry meaning, then text-primary-ink.

### B-1217 · change · The checked feeling tile looks quieter than its unchecked neighbours in dark

- status: landed
- prd: fixes-ui
- owner: prd/fixes-ui
- commit: 704dfc158

- 2026-11-29 (prd/fixes-ui): fixes-ui slice 144 (B-1210), 2026-11-29: text is now 6.91:1; the only other cue at rest is the primary edge (2.95:1 on the card in dark; unchecked edges are white). A fill changes the tile's look: the user's to see (recommend a has-checked:bg-primary/10 tint, both themes).
- 2026-11-29 (prd/fixes-ui): Skeptic s164 decided a solid primary fill in both themes (as ChoiceGroup's GRID_OPTION), filed for the user's veto as a623; slice 149.

### B-1218 · bug · Todo page: after a refused Delete or skip, someone else's later delete sends you to the list silently instead of saying it was deleted

- status: landed
- prd: fixes-bug
- owner: prd/fixes-bug
- commit: 84a23c32e

- 2026-11-29 (prd/fixes-bug): Found reading for fixes-bug wave 55 (sibling of B-1215, a different screen), not tested: todo/route.tsx sets removedHere from TodoMenu's onDelete before the local write (remove and skip) and never clears it when the write is refused or throws.

### B-1219 · bug · CI's hang watchdog keeps a stray timer for a file run in two zone projects, failing the shard once it passes 300 s

- status: landed
- prd: fixes-bug
- owner: prd/fixes-bug
- commit: b6c924f3b

- 2026-11-29 (prd/code-health-7): scripts/ci/progress-reporter.mjs: onTestModuleStart/End key this.timers by the file path only. A component file in both web:components and web:components:ny (timelineHeader.browser.test.tsx) overlaps on a shard: the second start overwrites the first timer in the map, the first end clears the second's, and the first timer is never cleared. It fires 300 s after the file's first start with both projects' 33 of 33 long passed, and the verdict calls the file hung. Evidence: prd/code-health-7 runs 46348949183 and 46350046576 (components-5: both projects finished 03:57:28 and 03:57:59, stopped 04:01:45), prd/fixes-bug 46346568248. Fix: key by project name and file (testModule.project.name), or count starts; a test in scripts/ci/ with two modules of one path. Explains this hang noted on B-752, a separate one from timelineJump's. Wants to land soon: it blocks landings at random (blame's narrowed run is never past 300 s, so it names the branch).
- 2026-11-29 (prd/code-health-7): prd/code-health-7 waits for this in dev to land (its five slices are merged; only this stop fails its components run).
- 2026-11-29 (Robert Bo Davis): Backlog session, 2026-11-29: confirmed by reading (timers keyed by file only). Moved from fixes-tooling to fixes-bug because no lane is free for fixes-tooling and it blocks code-health-7's landing and can stop the 06:01 staging candidate's CI.

### B-1220 · bug · Deleted medication's page still shows Edit and the actions menu, Delete included

- status: landed
- prd: fixes-bug
- owner: prd/fixes-bug
- commit: d6f33ce9c

- 2026-11-29 (prd/fixes-bug): Found in fixes-bug slice 141, by reading, not tested: medication/route.tsx gates the header's actions on canWrite only, not on deleted (the tags and editors beside it are gated). Delete there answers ok and writes nothing. Check what Edit and Restart do on it; the comments saying the row unmounts the actions are wrong until then.

### B-1221 · bug · Marketing jump links' hover text (text-primary) is under 4.5:1 in dark

- status: landed
- prd: fixes-ui
- owner: prd/fixes-ui
- commit: b5c810380

- 2026-11-29 (prd/fixes-ui): fixes-ui slice 148 (B-1216), 2026-11-29: PageSections' JumpLinks use hover:text-primary (text, so 4.5:1); text-primary on base-100 in dark is 2.95:1. Use hover:text-primary-ink; grep for other hover:/focus: text-primary.
- 2026-11-30 (prd/fixes-ui): fixes-ui, 2026-11-30: already fixed by wave 34's b5c810380 (B-1210), on dev as f825fa485: JumpLinks and LegalPage's heading link use hover:text-primary-ink, and no bare text-primary is left in apps/web/app. Nothing built, so no slice.

### B-1222 · bug · With two-factor on, opening a verification link says you're signed in, but Continue leads to sign-in without the code step

- status: landed
- prd: fixes-bug
- owner: prd/fixes-bug
- commit: 87d572d13

- 2026-11-30 (prd/account-security-5): apps/web/app/routes/account/verify-email/route.tsx: the plain verification's clientLoader checks only the error, never the twoFactorRedirect answer twoFactorGate gives. Fix as sign-in does: go to accountUrls.twoFactor(next). account-security-5's verifyEmail.browser.test.tsx pins today's Continue link; the fix changes that. Found by reading the code, not tried in a browser.
- 2026-11-30 (prd/fixes-bug): Waits for account-security-5 to land: its branch changes routes/account/verify-email/ and its tests. Wave 58.

### B-1223 · bug · Keyboard focus is lost when a medication's dialog or menu closes because someone else deleted it

- status: landed
- prd: fixes-bug
- owner: prd/fixes-bug
- commit: ec77cd47e

- 2026-11-30 (prd/fixes-bug): Found in fixes-bug slice 144 (B-1220), by reading, not tested: the header's Edit and ⋯ unmount with the delete, so focus has no trigger to return to. Likely the same on other record pages that hide their actions (todo); check before fixing.

### B-1224 · bug · Changing your email: an account that isn't verified would skip the old inbox's approval (no known way to be signed in unverified)

- status: landed
- prd: fixes-nit
- owner: prd/fixes-nit
- commit: e2a07cba0

- 2026-11-30 (prd/account-security-5): Better Auth's changeEmail skips the approval for emailVerified=false. No ordinary unverified session exists; the theoretical one is two simultaneous link/code sign-ins racing past the cleanup lock. A cheap guard: sendVerificationEmail (packages/auth/src/emails.ts) sends nothing for a change-email-verification token when user.emailVerified is false.

### B-1225 · bug · CI flake: apps/web/test/device.browser.test.tsx: settle a screen that never stops changing: settle times out, saying why

- status: landed
- prd: fixes-tooling
- owner: prd/fixes-tooling
- commit: deea4872c

- 2026-11-30 (Robert Bo Davis): [ci-key 2eb749149e31] Flaked (passed on its rerun); found by prd/account-security-5. First failure: Error: expected [Function] to throw error including 'settle: the screen didn\'t settle wit…' but got 'settle: the screen didn\'t settle wit…' at Assertion.__VITEST_REJECTS__ (http://127.0.0.1:34603/node_modules/.vite/vitest/58cf8ec96f1f9266cf3c45bffb8a3488ce3393e3/deps/index.CZzC1gGg-CNxlpHSe.js?v=82d72fc7:2348:33) at Assertion.propertyGetter (http://127.0.0.1:34603/node_modules/.vite/vitest/58cf8ec96f1f9266cf3c45bffb8a3488ce3393e3/deps/chai-C07JUw21.js?v=82d72fc7:1264:24) at Object…
- 2026-11-30 (prd/account-security-5): Flaked (passed on its rerun); found by prd/account-security-5. First failure: Error: expected [Function] to throw error including 'settle: the screen didn\'t settle wit…' but got 'settle: the screen didn\'t settle wit…' at Assertion.__VITEST_REJECTS__ (http://127.0.0.1:34603/node_modules/.vite/vitest/58cf8ec96f1f9266cf3c45bffb8a3488ce3393e3/deps/index.CZzC1gGg-CNxlpHSe.js?v=82d72fc7:2348:33) at Assertion.propertyGetter (http://127.0.0.1:34603/node_modules/.vite/vitest/58cf8ec96f1f9266cf3c45bffb8a3488ce3393e3/deps/chai-C07JUw21.js?v=82d72fc7:1264:24) at Object…

### B-1226 · bug · Entry page: deleting it yourself can briefly focus the deleted notice before the page leaves

- status: landed
- prd: fixes-nit
- owner: prd/fixes-nit
- commit: 2b898a529

- 2026-11-30 (prd/fixes-bug): Found in fixes-bug slice 145 (B-1223), by reading, not tested: useLostFocus waits 3 quiet frames and only a started navigation or fetcher holds it. If the entry's live row drops about 3 frames before removeEntry answers, focus touches the notice. The fix is in EntryPageHeader.

### B-1227 · bug · Reopening a used verification link while signed out says you're signed in, but Continue leads to sign-in

- status: landed
- prd: fixes-bug
- owner: prd/fixes-bug
- commit: 0d447b2b8

- 2026-11-30 (prd/fixes-bug): Found in slice 146 (B-1222) by reading, not tried: Better Auth answers an already-confirmed address with { status: true, user: null } and makes no session, so verify-email/route.tsx says 'You're signed in' for a link reopened signed out (or Back from the code step, or opened first by a mail scanner). The answer alone can't tell it from a fresh confirm: the page could ask getSession before saying signed in, offering Sign in otherwise.

### B-1228 · bug · CI flake: packages/data/src/services/assistantAction.int.test.ts: assistantActionService.run refuses a deleted conditio…

- status: landed
- prd: fixes-tooling
- owner: prd/fixes-tooling
- commit: deea4872c

- 2026-11-30 (Robert Bo Davis): [ci-key cf358946750e] Flaked (passed on its rerun); found by prd/contract-migrations-3. First failure: AssertionError: expected [ { …(26) }, { …(26) } ] to deeply equal [ { …(26) }, { …(26) } ] at /home/runner/work/caretook.com/caretook.com/packages/data/src/services/assistantAction.int.test.ts:365:31 at process.processTicksAndRejections (node:internal/process/task_queues:104:5) at async file:///home/runner/work/caretook.com/caretook.com/node_modules/.pnpm/vitest@5.1.0_@types+node@24.19.2_@vitest+browser-playwright@5.1.0_@vitest+ui@5.1.0_vite_4ad326831fd8730b7608e0cf2df5ee30/node_mod…
- 2026-11-30 (prd/contract-migrations-3): Cause, from run 46360247385's log: the same two entries came back in the other order. entriesOf (assistantAction.int.test.ts:68) selects with no ORDER BY and the test compares with toEqual. todosOf has the same shape. Order by id.

### B-1229 · bug · onboardingUser.int.test.ts compares whole unordered reads: othersRows has no ORDER BY

- status: landed
- prd: fixes-tooling
- owner: prd/fixes-tooling
- commit: c81bdb52d

- 2026-11-30 (prd/fixes-tooling): Found by slice 137 (B-1228), read not reproduced: packages/data/src/db/seeds/onboardingUser.int.test.ts othersRows selects five tables with no ORDER BY, and the test compares before and after with toEqual, so a changed row order fails it. Order each by its key. Check too (session count not confirmed): packages/auth/src/emailChangeVerify.int.test.ts sessionIds, same shape.
