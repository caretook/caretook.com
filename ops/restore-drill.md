# Restore drill

How to bring staging back from a database loss, written as **your steps**: an agent writes this file and never runs it. Run it once on staging before production gets real users, again after any change to how the database, PowerSync or the devices' upload works, and once a year. It answers three questions:

1. Can Neon put the database back to a point in time, and how long does it take?
2. Does PowerSync follow the database back (its replication slot, a fresh snapshot), and how long does that take?
3. What do devices holding rows newer than the restore point do? (Expected: they keep and upload their pending writes; rows synced after the restore point vanish from them on the next sync.)

On the way it confirms the vendor cells `data-copies.md` marks **to confirm** (_Vendor checklist_, below) and PowerSync's JWKS refetch on an unknown key (_The JWKS check_).

- **Staging only.** Never run this against production. Staging holds the fictional seed and the team's own accounts; still, a restore rolls back everything after the restore point, so pick a quiet hour and tell the testers.
- No health details, names or emails go into what you record (this repository is public): times, counts, step names and what you saw.
- Commands follow the runbook's conventions: `<…>` are placeholders, and secrets are read with `read -rs`, never typed into a command line.

## Before you start

- [ ] **Two devices**, A and B (two browsers or a phone and a laptop), both signed in to staging as seeded writers of Dev Family **before** the time you note in step 1. A session made after the restore point is rolled back with the database and signs that device out.
- [ ] Neon console, the PowerSync dashboard, Vercel and Resend open, signed in as one of the named people (`break-glass.md`).
- [ ] The staging Deploy workflow's last green run (Actions → Deploy → the latest `staging` run): you re-run it in step 6.
- [ ] A clock showing UTC (`date -u`), and somewhere to note times as you go (_What to record_, below).

## The drill

### 1. Before the restore point

1. On device A, add a todo in Dev Family titled `drill-before`. Wait until device B shows it.
2. Wait a minute, then **note the time in UTC to the second**: this is the restore point, T.
3. Wait another minute.

### 2. After the restore point: the marker rows

1. On device A, add a todo titled `drill-marker`. Wait until device B shows it. It exists only after T, so the restore removes it from the database.
2. **Take device B offline** (airplane mode, or the browser's network off). On B:
   - add a todo titled `drill-offline` (a new row: a PUT);
   - rename `drill-marker` to `drill-marker-edited` (a change to a row the restore removes: a PATCH);
   - rename `drill-before` to `drill-before-edited` (a change to a row the restore keeps).
3. Leave B offline, with its three changes waiting to upload.

### 3. Look before you restore

1. Neon console → the staging project → Settings → **History retention** (Neon's point-in-time restore window). Note the value and the plan (checklist: Neon).
2. Run **Database access** (`db-access.yml`, action `grant`, 1 hour, case `staging test <date> restore drill`), connect as `break-glass.md` says, and note the replication slots and the publication:

   ```sql
   SELECT slot_name, active, confirmed_flush_lsn FROM pg_replication_slots WHERE slot_name LIKE 'powersync%';
   SELECT count(*) FROM pg_publication_tables WHERE pubname = 'powersync';
   ```

   Keep the session open; you run the same two queries after the restore.

### 4. Restore Neon to T

Note the time you start. Pick one way and write down which:

- **A. Restore in place (preferred).** Neon console → Branches → the staging branch → **Restore** → from history, at T (UTC). Neon keeps the branch's compute and connection strings and saves the old state as a backup branch (named after the branch, with `_old_` and a time). Nothing in GitHub, Vercel or PowerSync needs a new URL. The compute restarts, so open connections drop and reconnect.
- **B. A new branch at T, then point staging at it.** Neon console → Branches → New branch → from the staging branch's history at T. The branch copies the database, its roles and their passwords, but has its **own host**: replace the host in `DATABASE_URL` (pooled) in both GitHub `staging` and Vercel, in `MIGRATIONS_DATABASE_URL` (direct) in GitHub, and in the PowerSync dashboard's database connection (direct), keeping each URL's role and `sslmode=verify-full`. This is the way back when the original branch itself is damaged.

Note the time the restore finished.

### 5. Look after the restore

In the Database access session (reconnect if the restart dropped it; on way B, grant again against the new branch):

1. `SELECT count(*) FROM todo WHERE title = 'drill-marker';` is `0`, and the same for `drill-before` is `1`. If not, the restore point was wrong: stop and look.
2. `SELECT name FROM database_environment;` still names `staging` (_The environment marker_ in the runbook).
3. Run the slot and publication queries from step 3 again and note what changed. A slot PowerSync no longer uses holds Neon's WAL until it is dropped (step 7).

### 6. Migrations, roles and the publication

Re-run the staging Deploy workflow's last green run (`gh run rerun <run id>`, or Re-run all jobs on its page). It migrates (a restore point before a deploy's migration leaves the database behind the live code), runs `pnpm db:roles` (the roles, their grants and the `powersync` publication, kept from `sync-config.yaml`), pushes the sync config and redeploys. On way B this is also the redeploy that gives Vercel the new `DATABASE_URL`.

If a step fails, the runbook's _A failed deploy_ table applies.

### 7. PowerSync: a fresh slot and snapshot

After a restore PowerSync's storage still holds the rows synced after T, and its replication position is ahead of the restored database. It must replicate again from scratch:

1. Look at the PowerSync dashboard first: does the instance show a replication error, a new snapshot running, or nothing? Note it (what PowerSync does by itself after a restore is one of the drill's answers).
2. If it didn't start a new snapshot itself: on way B, deploying the instance with the new connection starts one. On way A, use the dashboard's reprocess action for the sync config (note its name), or deploy `sync-config.yaml` again from the CLI with a changed comment line, so a new sync config version replicates through a new slot before it takes over.
3. Wait until the dashboard shows the new snapshot complete and replication streaming. Note the time.
4. Run the slot query again. One `powersync%` slot should be active. Drop an old inactive one only once the new one is active, as the migrations role (the bootstrap shell from the runbook's Neon step 4): `SELECT pg_drop_replication_slot('<old slot name>');`.
5. Revoke the Database access grant (action `revoke`).

### 8. The devices

1. **Device A** (online throughout): within a minute or two of the new snapshot, `drill-marker` disappears and `drill-before` stays. If it doesn't, reload once and note whether the reload was needed.
2. **Bring device B back online.** It uploads its waiting changes, then syncs. Expected:
   - `drill-offline` is uploaded and created (a PUT creates a row that is absent), and appears on device A;
   - `drill-before-edited` is uploaded, and both devices show the new title;
   - the edit to `drill-marker` is refused (its row is gone) and shows under **Changes not saved**; `drill-marker` itself disappears from B.
3. Note on each device how long it took and anything else it showed (a sign-out, an error, a reload). A device signed out here signed in after T (_Before you start_).
4. Clean up: delete the `drill-before-edited` and `drill-offline` todos in the app, and dismiss the unsaved line on B.

### 9. Afterwards

- **Way A:** delete the backup branch Neon made once you're sure staging is right. It is a full copy (the runbook keeps no branches except during a restore).
- **Way B:** delete the old branch the same way, only after the new one has served a deploy.
- What else rolled back with the database, and is expected: emails queued after T are gone, and any sent after T whose row was still pending at T may go again; audit entries, sign-ups, sessions, invites and JWT signing keys after T are gone; files uploaded after T stay in the Blob store with no row (they can't be opened, and the purge doesn't reach them). Note any of these you saw.

## The JWKS check

`docs/domain/auth.md` leaves open whether PowerSync fetches the JWKS again when a token names a key it hasn't seen. Check it while the devices are set up:

1. Run **Rotate JWT keys** (`rotate-jwks.yml`, staging, reason `restore drill: JWKS check`).
2. Right away, sign in on a third browser (or sign device A out and in): its first token is signed by the new key, which PowerSync hasn't seen.
3. It syncs within a minute: PowerSync refetches on an unknown key. It doesn't sync until its cache of the keys expires: note how long that took. Either way, check device B (signed in before the rotation) still syncs within 15 minutes.
4. Record the answer in the runbook's _Rotation_ table (the JWKS signing key row) and in `docs/domain/auth.md` (its ❓ line).

## Vendor checklist

Every **to confirm** in [`data-copies.md`](data-copies.md), and where to look. Confirm each from the vendor's dashboard, plan page or DPA; write the answer into its cell in `data-copies.md` with the link and the date, and remove **to confirm**. A cell the vendor won't answer says so ("not stated by <vendor>, asked <date>"): the legal pages then promise nothing on it.

**Neon** (console: Settings, Billing; the DPA)

- [ ] Postgres, _Breach terms_: the DPA's notice period.
- [ ] Neon history (PITR) and branches, _Retention_: the plan, and the restore window set (step 3; production at least 7 days, and 1 day until someone sets it).
- [ ] Neon logs and audit, _Encrypted at rest_.
- [ ] Neon logs and audit, _Retention_: how long Postgres's logs are kept, and whether pgaudit or Neon's statement logging is on and visible to console users (this also settles _"Staff look at care data only…"_ under _What has to be true for each promise_).

**PowerSync** (dashboard: the instance's settings and logs; the legal page; ask support where neither says)

- [ ] PowerSync bucket storage, _Region_: whether Cloud can run in us-east-2.
- [ ] PowerSync bucket storage, _Retention_: how long a removed row can outlast the daily compaction (also _"Deleted when you ask"_, _Elsewhere_).
- [ ] PowerSync bucket storage, _Breach terms_.
- [ ] PowerSync instance logs, _What it holds_: that no row data is logged. Read the instance logs from step 7's snapshot: they should show ids, bucket names and errors, never a row's values.
- [ ] PowerSync instance logs, _Encrypted at rest_.
- [ ] PowerSync instance logs, _Retention_: the plan production is on (Pro 7 days, Team 30).

**Resend** (the DPA)

- [ ] Resend, _Breach terms_.

**Vercel** (dashboard: the project's Observability, Storage and Settings; the DPA)

- [ ] Vercel runtime logs, _Region_: where Vercel stores logs.
- [ ] Vercel runtime logs, _Encrypted at rest_.
- [ ] Vercel runtime logs, _What it holds_: the drill's requests in the logs (step 6 onward) carry no values or bodies.
- [ ] Vercel runtime logs, _Breach terms_ (the Document files row's too).
- [ ] Vercel builds and deployments, _Region_ and _Encrypted at rest_.
- [ ] Document files, _Region_: production's store.

**Amazon Web Services** (console: KMS, in the key's region; the AWS data processing agreement)

- [ ] AWS KMS master key, _Region_: production's key.
- [ ] AWS KMS master key, _Breach terms_.

**The host of the support and privacy mailboxes** (its admin settings and DPA)

- [ ] Support and privacy mailboxes, _Copy_: who the host is, and that both addresses receive mail.
- [ ] Support and privacy mailboxes, _Region_ and _Encrypted at rest_.
- [ ] Support and privacy mailboxes, _Retention_: how long the host keeps deleted mail and backups.
- [ ] Support and privacy mailboxes, _Who can access_: only the named people, with two-factor sign-in.
- [ ] Support and privacy mailboxes, _Breach terms_.
- [ ] Anthropic (staff AI tools), every _to confirm_, **before first use**: the commercial plan, region, encryption, retention, no training, who can access, breach terms.

**Outside services a member chooses** (their published terms; nothing to see in our dashboards)

- [ ] AI vendors, every _to confirm_ (region, encryption, retention and training, access, breach terms): for the two the runbook's connector check names, Claude and ChatGPT.
- [ ] Google Calendar, every _to confirm_ (region, encryption, retention, backups and training, breach terms).
- [ ] Calendar feeds, every _to confirm_: the calendar app is the subscriber's choice. Confirm for the apps the page's buttons hand the link to (Google and Outlook), and say the rest are the app's own terms.

**Then:** _"Encrypted at rest"_ under _What has to be true for each promise_ names the copies it holds for; add logs or the mailboxes only once their encryption cells are filled in. The runbook's own **to confirm** cells (the Neon plan and roles, the questions for PowerSync, Resend's webhook filter) are confirmed the same way and written there.

## What to record

- **The drill log** (below): one row per run.
- **The vendor cells** in `data-copies.md`, each with its link and date.
- **The JWKS answer** in the runbook's _Rotation_ table and `docs/domain/auth.md`.
- **Anything that went differently** from the steps above: fix the step here, in the same change, so the next run follows what works.

Commit them as one docs change. Times are UTC; durations to the minute.

### Drill log

| Date | Way (A or B) | Restore took | Snapshot started by | Snapshot done | Device A | Device B | JWKS refetch | Notes |
| ---- | ------------ | ------------ | ------------------- | ------------- | -------- | -------- | ------------ | ----- |
