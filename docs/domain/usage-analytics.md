# Usage analytics

First-party counts of what people do in the app (pages opened, Jot's funnel), reported to staff on `/admin/usage`, with the database's own counts (_Database counts_). No health data, no third party: events carry kinds, counts and buckets, never text, labels or names. Behind the `usageCounts` [flag](feature-flags.md) (off in production, and [left out of the store apps](feature-flags.md#left-out-of-the-store-apps)) until the switch-on work in `usage-analytics-2`.

- **The catalog** (`@caretook/data/domain`, `domain/admin/usageEvents.ts`, client-safe): `USAGE_EVENT_FIELDS` names every event and its fields' Zod schema; `usageEventZSchema` is one event, `usageBatchZSchema` a batch of at most `USAGE_BATCH_MAX` (50). An event outside the catalog, or a field outside its event's, is refused. Never add a free-text field.
- **The table** (`usage_event`, `db/schema/admin/`): one row per event, keyed by the device's own event id, so a resent batch counts once. Written only by `usageEventService.record`, always for the caller: an event over `USAGE_MAX_AGE_DAYS` (30) old is dropped, one from the future is stored at now, and a group the caller isn't in is stored as none.
- **The record call** (`usage.record`, any signed-in user, the default per-user rate limit): takes a batch for the caller.
- **The device recorder** (`lib/usage-analytics/usage.ts`): `track(name, fields, groupId?)` queues an event (no-op while the flag is off; one failing the catalog is discarded, never sent) in `localStorage` per user, at most 200; a tab's write keeps other tabs' unsent events (the server dedupes by id). `startUsage(userId)` sends at start, every 30 s while online (doubling to 5 min while sends come back to retry; a success resets it), on `online` and when the page is hidden. A send keeps the batch on a network error, 429, 401 or 5xx and drops it on any other refusal; after a 401 it waits for a sign-in. Sign-out forgets the queue.
- **Where it's tracked:** `page.opened` by `routes/app/layout/UsageRecorder.tsx` in the `/app` frame (which also starts the recorder), once per change of the deepest route id or the user (StrictMode's rerun counts none), with `screenOf`'s screen and the route's group. Jot's `jot.saved`, `jot.command`, `jot.editOpened` and `jot.abandoned` in `useQuickEntry.ts`, their fields built by `quick-entry/jotUsage.ts`; abandoned is read when the box unmounts with unsaved text no save or editor took (the sheet's close, leaving the timeline), once; `QuickEntrySheet` counts a line closed before the box was there, which stays, so saved at a later open it is in both counts, its seconds from its first typing; a save or Edit under way counts as taken, and Edit on one part leaves the rest.
- **Tests** don't `vi.mock` `lib/usage-analytics/usage` (the test setup already imports it): start the real recorder and read its `localStorage` queue, filtered to the events under test.
- **The report** (`admin.usage.summary`, staff with `usage.read`; `usageReportService.summary`): for 7, 30 or 90 days, active people and groups, by day, by event, by screen, and Jot's funnel. The page is `/admin/usage` ([admin](admin.md)).

## Website counts

Daily totals of the public pages' views, on for production builds whatever the flag says. They hold nothing about a visitor: no address, browser, id, cookie, device storage or full referrer is stored or logged.

- **The table** (`page_view_count`, `db/schema/admin/pageViewCount.ts`): views per UTC day, page, language and source. A source is `none` (not an arrival), `unknown`, `other` or a host name.
- **The service** (`pageCountService`): `record` counts one view (a day keeps at most `PAGE_COUNT_HOSTS_MAX` host names, the rest are `other`); `summary` is the report, staff with `usage.read`.
- **The report** (`admin.usage.website`, the same periods as `summary`): views and arrivals, by day, by page and language, and the sources that sent the most. The Usage page shows it above the app's tables, also when the app has no usage.

## Database counts

Counts read from the tables themselves (no device records anything, no flag), so they show from the start: whether invited people use the site at all.

- **The service** (`databaseCountService.summary`, staff with `usage.read`; `admin.usage.database`, the same periods): accounts made, accounts signed in (a session row made in the period) and groups made; each group that added anything, by name, with its items added by kind (`DATABASE_COUNT_KINDS`, `db/schema/admin/databaseCounts.ts`: the timeline's kinds a person writes, then todos, medications, providers and files; medication and condition changes aren't counted), most first, at most `DATABASE_COUNT_GROUPS_MAX`; and every account's created date and last sign-in (latest first, at most `DATABASE_COUNT_ACCOUNTS_MAX`). Counts only (`count(*)`), one grouped query per table, never an item's words.
- **A sign-in** is a session row's `created_at`. An account's **last sign-in** (here, the admin account page, a group's Members page) is the later of that and `user.last_sign_in_at`, set as each session is made, a password's or a confirmed address's once its gate lets it through (`lastSignIn.ts`; B-3124), so it outlasts signing out and the sweep; the period's count still reads sessions.
- **Cost:** `created_at` has no index on the item tables, so each is read once per report; fine at today's size. An index is a migration (a follow-up, when the tables grow).
- **The page:** _Accounts and groups_, _Items added by group_ and _Accounts_ on `/admin/usage`, under the app's summary; a group or account links to its admin page for staff who may open it. The last two are `UsageTable` `stack`: a `List` while the card is under 42rem (a phone), a table above.

## Adding an event

1. Add it and its fields to `USAGE_EVENT_FIELDS` (kinds, enums, buckets; nothing typed by a person).
2. Call `track` where it happens, with the group id when there is one.
3. Add its numbers to the report and the Usage page if staff need them.
