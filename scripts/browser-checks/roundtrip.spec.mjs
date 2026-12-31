// Two-member sync of the sheet's entries (symptoms), plus offline, the viewer
// and sign-out. Notes and events are their documents and have their own
// check (live-notes.spec.mjs); this one covers the sheet path reaching the other
// member: add (shown before the server has it), edit, delete (the sheets' validation, When's date picker and
// their screens are component tests: timelineSheets.browser.test.tsx), an entry
// written offline (through a switchable proxy, because Playwright's offline
// doesn't cut PowerSync's stream), a weekly series made offline and its "this
// and later" split reaching the other member, a read-only viewer, a reschedule's one
// transaction uploading and reaching the other member, the sync matrix (every
// synced table's row on both devices, every streamed column as written:
// sync-matrix.mjs), a removed member's device left with none of the group's
// rows, an upload refused by
// permissions (a member demoted while offline) and listed under Settings →
// Changes not saved, a viewer's todo ticked
// offline and their refused title change, a repeating todo ticked offline
// bringing one next todo everywhere, a viewer's last subtask ticked offline
// leaving its parent open (the rollup never completes), and sign-out wiping the
// device. Every row it writes has this run's tag, so it passes run after run
// without a reset.
//
// One test, in the old script's order (each step names the old PASS line it
// carries): the devices and their rows are the state each step builds on.
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import {
  BASE,
  DEV_FAMILY,
  PASSWORD,
  SHOWS_OFFLINE,
  SYNC_WARNING,
  addButton,
  addToTimeline,
  expect,
  psql,
  randomIp,
  signIn as fixtureSignIn,
  signOut,
  test,
  waitFor,
} from "./fixtures.mjs";
import {
  RECIPIENT_PATCH,
  SERVER_SET_COLUMNS,
  SYNC_MATRIX,
  cleanupSql,
  columnMismatches,
  localTimestamp,
  matrixContext,
  streamColumns,
} from "./sync-matrix.mjs";
import {
  SYNC_WRITERS,
  matrixIds,
  writerCall,
  writerCleanupSql,
  writerContext,
  writtenId,
} from "./sync-writers.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** An assertion that is its own reported step (one old PASS line). */
const check = (name, ok, detail = "") =>
  test.step(name, () => {
    expect(ok, detail).toBe(true);
  });
/** Polls Postgres until `holds(result)`; returns the last result. */
const waitForSql = async (sql, holds, ms = 15_000) => {
  const end = Date.now() + ms;
  let last = "";
  while (Date.now() < end) {
    last = psql(sql);
    if (holds(last)) return last;
    await sleep(300);
  }
  return last;
};
/** Polls `fn` (async, in Node) until it's truthy or `ms` pass; returns its last value. */
async function until(fn, ms = 20_000) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    last = await fn().catch(() => undefined);
    if (last) return last;
    await sleep(250);
  }
  return last;
}
const wf = (page, expr, timeout = 10_000) => waitFor(page, expr, { timeout });
const waits = (page, expr, timeout) =>
  wf(page, expr, timeout).then(
    () => true,
    () => false,
  );
/** React Aria buttons need pointer events before click. */
const press = (page, expr) =>
  page.evaluate(`(() => { const el = ${expr}; if (!el) throw new Error("no element: " + ${JSON.stringify(expr)});
    el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })); el.dispatchEvent(new PointerEvent("pointerup", { bubbles: true })); el.click(); return true; })()`);

const rowWith = (text) =>
  `[...document.querySelectorAll("main ol > li")].find((li) => li.textContent.includes(${JSON.stringify(text)}))`;
const menuItem = (text) =>
  `[...document.querySelectorAll("[role=menuitem]")].find((m) => m.textContent.trim() === ${JSON.stringify(text)})`;
const NAME = `document.querySelector('[role=dialog] input[name="symptomName"]')`;
const SUBMIT = `document.querySelector('[role=dialog] button[type="submit"]')`;
const SHEET = `document.querySelector("[role=dialog]")`;

const GATE_ADD = `document.querySelector('[role=dialog] [data-symptom-gate] [data-add-symptom]')`;

/**
 * Add a symptom through the sheet. With `shown` (an expression), returns the ms
 * from pressing submit until it holds, whether or not the sheet has closed yet.
 * A run's names are new: when the catalog has a similar one (the seeds'
 * "Pain", an earlier run's), the sheet asks first, and this adds it as new.
 */
async function addSymptom(page, name, shown) {
  await addToTimeline(page, "Symptom");
  await wf(page, NAME);
  await page.locator('[role=dialog] input[name="symptomName"]').fill(name);
  let submitted = Date.now();
  await press(page, SUBMIT);
  // Long, for a busy machine: what is held is what comes first, never how fast it is.
  await wf(page, `!${SHEET} || !!${GATE_ADD}${shown ? ` || !!(${shown})` : ""}`, 30_000);
  if (await page.evaluate(`!!${GATE_ADD}`)) {
    submitted = Date.now();
    await press(page, GATE_ADD);
  }
  const [shownMs] = await Promise.all([
    shown ? wf(page, shown, 30_000).then(() => Date.now() - submitted) : undefined,
    wf(page, `!${SHEET}`, 30_000),
  ]);
  return shownMs;
}
/** Usual on a quiet machine, ms, for an added entry to show on its own device: over it is said, never failed. */
const SHOWN_USUAL = 2000;
/** Holds the device's uploads that carry `text` on their way to the server until `release()`; `asked()`: how many were sent. */
async function holdUploads(page, text) {
  const url = "**/rpc/sync/upload";
  let asked = 0;
  let release = () => {};
  const released = new Promise((done) => (release = done));
  const going = [];
  await page.route(url, async (route) => {
    // The queue goes up a batch at a time: another write, held, would keep this one from being sent at all.
    const holds = route.request().postData()?.includes(text) ?? false;
    if (holds) asked++;
    // One the device gave up on meanwhile is sent again by it, so this fails nothing here; said, because a
    // real failure to let it go would otherwise show only as the other member's row never coming.
    const on = (holds ? released : Promise.resolve())
      .then(() => route.continue())
      .catch((e) => console.log(`WARN: an upload didn't go on: ${e.message}`));
    going.push(on);
    await on;
  });
  return {
    asked: () => asked,
    release: async () => {
      release();
      // Before the hold is taken off: that lets the held ones go by itself, and their own way on then fails.
      await Promise.all(going);
      await page.unroute(url);
    },
  };
}
async function timeUntil(page, expr, ms = 20_000) {
  const t0 = Date.now();
  await wf(page, expr, ms);
  return Date.now() - t0;
}
async function signIn(page, email) {
  await fixtureSignIn(page, email);
  // The whole first sync, on a machine that may be busy: against a hang alone.
  await wf(page, `document.querySelectorAll("main ol > li").length > 0`, 120_000);
}

// The device's local database (window.caretookSync on a check build): reads,
// a write in one transaction, and the upload queue's length.
const localRows = (page, sql, params = []) =>
  page.evaluate(([s, p]) => window.caretookSync.powersync.getAll(s, p), [sql, params]);
const localWrite = (page, statements) =>
  page.evaluate(
    (list) =>
      window.caretookSync.powersync
        .writeTransaction(async (tx) => {
          for (const s of list) await tx.execute(s.sql, s.params);
        })
        .then(() => true),
    statements,
  );
/**
 * Waits (bounded) until the device has saved a ticked todo: its checkbox shows
 * checked before the local write lands, so a read of the row or the queue
 * right after the tick races it. Asserts nothing: the caller's check does.
 */
const tickSaved = (page, id) =>
  until(
    async () =>
      (await localRows(page, "SELECT id FROM todo WHERE id = ? AND done_at IS NOT NULL", [id])).length === 1,
    10_000,
  );
const queued = (page) =>
  page.evaluate(() => window.caretookSync.powersync.getUploadQueueStats().then((s) => s.count));
const rpc = (page, path, json) =>
  page.evaluate(
    ([p, body]) =>
      fetch(`/rpc/${p}`, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json", "x-csrf-token": "orpc" },
        body: JSON.stringify({ json: body }),
      }).then((r) => r.status),
    [path, json],
  );

/**
 * A page expression: does the local database's IndexedDB storage still hold
 * `text` anywhere in its bytes (freed pages included)? Resolves to "no file",
 * "open hung" (a delete is queued), "clean" or "holds it". Sign-out keeps the
 * file but vacuums it (lib/sync/client.ts), so "clean" is what a wipe leaves.
 */
const localCopyHolds = (text) => `(async () => {
  if (!(await indexedDB.databases()).some((d) => d.name === "caretook.sqlite")) return "no file";
  const db = await Promise.race([
    new Promise((res, rej) => { const r = indexedDB.open("caretook.sqlite"); r.onsuccess = () => res(r.result); r.onerror = rej; }),
    new Promise((res) => setTimeout(() => res(null), 3000)),
  ]);
  if (!db) return "open hung";
  const needle = ${JSON.stringify(text)};
  const dec = new TextDecoder("latin1");
  let hits = 0;
  const visit = (v) => {
    if (v instanceof ArrayBuffer || ArrayBuffer.isView(v)) {
      const u = v instanceof ArrayBuffer ? new Uint8Array(v) : new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
      if (dec.decode(u).includes(needle)) hits++;
    } else if (v && typeof v === "object") for (const k of Object.keys(v)) visit(v[k]);
  };
  for (const name of db.objectStoreNames) {
    const all = await new Promise((res) => { const r = db.transaction(name).objectStore(name).getAll(); r.onsuccess = () => res(r.result); });
    all.forEach(visit);
  }
  db.close();
  return hits ? "holds it" : "clean";
})()`;

// Known noise: PowerSync reports the dropped stream while a device is offline
// and can fail its first connect after a reset (a 401 while it refetches the
// JWKS), a full page load closes the previous page's database, and a refused
// upload is logged on purpose.
const SYSTEM_USER = "00000000-0000-0000-0000-000000000000";
const NOISE =
  /the server refused a change|401|Failed to load resource|ERR_INTERNET_DISCONNECTED|Failed to fetch|\[vite\] failed to connect|Failed to send error to Vite|\[PowerSync\]: Sync error|\[PowerSync\]: Initial connect attempt|error closing database connection|\[PowerSync\]: Sync aborted|Error loading route module/;

test("two members' sheet entries converge; offline, refused uploads, the viewer and sign-out", async ({
  device,
}) => {
  // Against a hang alone: each wait below has a limit of its own, and a busy machine takes several times the usual minute.
  test.setTimeout(420_000);
  const dA = await device("member", { offlineable: true });
  const dB = await device("caretaker", { offlineable: true });
  const dC = await device("viewer", { offlineable: true });
  const [A, B, C] = [dA.page, dB.page, dC.page];

  const userId = (email) => psql(`SELECT id FROM "user" WHERE email = '${email}'`);
  const memberId = userId("member@example.com");
  const caretakerId = userId("caretaker@example.com");
  const viewerId = userId("viewer@example.com");
  // The viewer's seeded open todo (seeds/todos.ts): ticked offline in 6d, reopened after.
  const viewerTodo = psql(
    `SELECT id FROM todo WHERE group_id = '${DEV_FAMILY}' AND title = 'Pick up groceries' AND assignee_id = '${viewerId}' AND deleted_at IS NULL`,
  );
  const VIEWER_TODO_TITLE = "Pick up groceries";
  const reopenViewerTodoSql = `UPDATE todo SET done_at = NULL, done_by = NULL, title = '${VIEWER_TODO_TITLE}' WHERE id = '${viewerTodo}' AND (done_at IS NOT NULL OR title <> '${VIEWER_TODO_TITLE}')`;
  // A run that died mid-step left it done: open again before anyone loads.
  if (viewerTodo) psql(reopenViewerTodoSql);
  // The viewer's seeded last open subtask and its parent: the step ticked offline in 6f
  // (the parent too, by an older run).
  const viewerStep = psql(
    `SELECT id FROM todo WHERE group_id = '${DEV_FAMILY}' AND title = 'Charge the phone and tablet' AND assignee_id = '${viewerId}' AND deleted_at IS NULL`,
  );
  const stepParent = viewerStep ? psql(`SELECT parent_id FROM todo WHERE id = '${viewerStep}'`) : "";
  const reopenStepSql = `UPDATE todo SET done_at = NULL, done_by = NULL WHERE id IN ('${viewerStep}', '${stepParent}') AND done_at IS NOT NULL`;
  if (viewerStep) psql(reopenStepSql);
  const tag = `RT-${Date.now().toString(36)}`;
  // 6b'': a fictional member this run adds and removes.
  const removedEmail = `${tag.toLowerCase()}-removed@example.com`;
  const removedErrors = [];
  const matrix = matrixContext({
    tag,
    groupId: DEV_FAMILY,
    recipientId: psql(`SELECT id FROM care_recipient WHERE group_id = '${DEV_FAMILY}' ORDER BY id LIMIT 1`),
    userId: memberId,
  });
  // A run that was stopped left its allergy, and "No known allergies" is refused while one is on file.
  psql(
    `UPDATE recipient_allergy SET deleted_at = now() WHERE group_id = '${DEV_FAMILY}' AND substance LIKE 'RT-% matrix allergy' AND deleted_at IS NULL`,
  );
  // "No known allergies" as the run found it: the matrix toggles it and puts it back.
  const recordedAt = psql(
    `SELECT no_known_allergies_at FROM care_recipient WHERE id = '${matrix.recipientId}'`,
  );

  try {
    await signIn(B, "caretaker@example.com");
    await signIn(A, "member@example.com");
    await check("both members see the synced timeline", true);

    // 1. Add on A, appears on B, stored as A.
    const name = `${tag} knee pain`;
    // Its upload is held on the way, so what shows can only be the device's own copy: an add that waited for the
    // server would never show here. By order, not by the clock: a busy machine is slow at everything.
    const uploads = await holdUploads(A, name);
    const localMs = await addSymptom(A, name, rowWith(name));
    const sent = await until(async () => uploads.asked() > 0);
    const stored = psql(`SELECT count(*) FROM timeline_entry WHERE details->>'name' = '${name}'`);
    await check(
      "add: shows on this device before the server has it",
      sent === true && stored === "0",
      `uploads held: ${uploads.asked()}, rows on the server: ${stored}`,
    );
    await uploads.release();
    const remoteMs = await timeUntil(B, rowWith(name));
    console.log(
      `${localMs > SHOWN_USUAL ? "WARN: " : ""}add: shown on this device in ${localMs} ms (usually under ${SHOWN_USUAL} ms)`,
    );
    await check("add: reaches the other member", true, `${remoteMs} ms after its upload went on`);
    const author = await waitForSql(
      `SELECT u.email FROM timeline_entry e JOIN "user" u ON u.id = e.created_by WHERE e.details->>'name' = '${name}'`,
      (r) => r !== "",
    );
    await check("add: stored in Postgres as the member", author === "member@example.com", author);

    // 2. Edit on B (a row tap opens the edit sheet), appears on A, stored as B.
    await press(B, `${rowWith(name)}.querySelector('a[aria-label^="Edit "]')`);
    await wf(B, `${SHEET}?.textContent.includes("Edit symptom") && ${NAME}`);
    await B.locator('[role=dialog] input[name="symptomName"]').fill(`${name}, edited`);
    await press(B, SUBMIT);
    // Like the name it had, so the sheet asks first: a new name.
    await wf(B, `!${SHEET} || !!${GATE_ADD}`);
    if (await B.evaluate(`!!${GATE_ADD}`)) await press(B, GATE_ADD);
    const editMs = await timeUntil(A, `${rowWith(name)}?.textContent.includes("edited")`);
    await check("edit: reaches the other member", true, `${editMs} ms`);
    await check(
      "edit: stored as the caretaker",
      (await waitForSql(
        `SELECT u.email FROM timeline_entry e JOIN "user" u ON u.id = e.updated_by WHERE e.details->>'name' = '${name}, edited'`,
        (r) => r !== "",
      )) === "caretaker@example.com",
    );

    // 3. Delete on A, disappears on B, soft-deleted (by id: the delete scrubs its name).
    const symptomId = psql(
      `SELECT id FROM timeline_entry WHERE details->>'name' LIKE '${tag}%' AND deleted_at IS NULL LIMIT 1`,
    );
    await press(A, `${rowWith(name)}.querySelector('button[aria-label^="Actions"]')`);
    await wf(A, menuItem("Delete"));
    await press(A, menuItem("Delete"));
    await wf(A, `!${rowWith(name)}`);
    const delMs = await timeUntil(B, `!${rowWith(name)}`);
    await check("delete: disappears for the other member", true, `${delMs} ms`);
    await check(
      "delete: soft-deleted in Postgres",
      (await waitForSql(
        `SELECT (deleted_at IS NOT NULL)::text FROM timeline_entry WHERE id = '${symptomId}'`,
        (r) => r === "true",
      )) === "true",
    );

    // 3z. A writer deletes a note: after sync the other device's
    // copy has no title or body, and its document no text.
    const deletedNoteTitle = `${tag} private note`;
    const noteId = psql(
      `WITH e AS (INSERT INTO timeline_entry (group_id, recipient_id, kind, occurred_at, time_zone, title, created_by, updated_by)
         VALUES ('${DEV_FAMILY}', '${matrix.recipientId}', 'note', now(), 'America/Los_Angeles', '${deletedNoteTitle}', '${memberId}', '${memberId}')
         RETURNING id)
       INSERT INTO note_document (id, group_id, subject, entry_id, text, created_by, updated_by)
         SELECT id, '${DEV_FAMILY}', 'entry', id, 'Words to forget', '${memberId}', '${memberId}' FROM e
       RETURNING id`,
    );
    await wf(A, rowWith(deletedNoteTitle), 15_000);
    const noteOnB = async (holds) =>
      until(async () => {
        const [row] = await localRows(
          B,
          `SELECT e.title, e.body, e.deleted_at, d.text FROM timeline_entry e
             LEFT JOIN note_document d ON d.id = e.id WHERE e.id = ?`,
          [noteId],
        );
        return row && holds(row) ? row : null;
      });
    await check("note: the other device has it", !!(await noteOnB((r) => r.title === deletedNoteTitle)));
    await press(A, `${rowWith(deletedNoteTitle)}.querySelector('button[aria-label^="Actions"]')`);
    await wf(A, menuItem("Delete"));
    await press(A, menuItem("Delete"));
    const scrubbed = await noteOnB((r) => !!r.deleted_at && r.title === null && r.body === null && !r.text);
    await check(
      "note delete: the other device's copy has no title, body or text",
      !!scrubbed,
      JSON.stringify(scrubbed),
    );

    // 3a. The same new symptom from both members, each offline:
    // each device adds the catalog row with its entry, under the id derived
    // from the group and the name; on reconnect they converge on one row.
    const sameName = `${tag} hiccup spell`;
    const sameKey = sameName.toLowerCase();
    dA.offline(true);
    dB.offline(true);
    await addSymptom(A, sameName);
    await addSymptom(B, sameName.toUpperCase());
    dA.offline(false);
    dB.offline(false);
    const typesOn = (page) =>
      localRows(page, "SELECT id, name FROM symptom_type WHERE group_id = ? AND name_key = ?", [
        DEV_FAMILY,
        sameKey,
      ]);
    const onServer = await waitForSql(
      `SELECT (SELECT count(*) FROM symptom_type WHERE group_id = '${DEV_FAMILY}' AND name_key = '${sameKey}')
        || ':' || (SELECT count(*) || '/' || count(DISTINCT symptom_type_id) FROM timeline_entry
          WHERE group_id = '${DEV_FAMILY}' AND lower(details->>'name') = '${sameKey}' AND deleted_at IS NULL)`,
      (r) => r === "1:2/1",
      30_000,
    );
    const converged = await until(async () => {
      const [a, b] = [await typesOn(A), await typesOn(B)];
      return a.length === 1 && b.length === 1 && a[0].id === b[0].id && a[0].name === b[0].name ? a[0] : null;
    }, 30_000);
    await check(
      "symptom catalog: two members adding the same new name offline converge on one row",
      onServer === "1:2/1" && !!converged,
      `server ${onServer} (rows:entries/types); A ${JSON.stringify(await typesOn(A))}; B ${JSON.stringify(await typesOn(B))}`,
    );

    // 3a'. The same new tag on one record from both members, each offline (tags):
    // the tag's id comes from the group, the folded name and the next free
    // counter, the link's from the tag and the record, so on reconnect they
    // converge on one tag and one link.
    const tagName = `${tag} same tag`;
    const tagNameKey = tagName.toLowerCase();
    const taggedEntry = psql(
      `SELECT id FROM timeline_entry WHERE group_id = '${DEV_FAMILY}' AND lower(details->>'name') = '${sameKey}' AND created_by = '${memberId}' AND deleted_at IS NULL`,
    );
    const entryOn = (page) => localRows(page, "SELECT id FROM timeline_entry WHERE id = ?", [taggedEntry]);
    await until(async () => (await entryOn(A)).length === 1 && (await entryOn(B)).length === 1);
    const tagBoth = (name) => `(async () => {
      const m = await window.caretookModules();
      const db = window.caretookSync;
      const made = await m.tags.createTag(db, ${JSON.stringify(DEV_FAMILY)}, ${JSON.stringify(name)});
      if (!made.ok) return made;
      return { ...(await m.tags.tagRecord(db, made.id, "entry", ${JSON.stringify(taggedEntry)})), id: made.id };
    })()`;
    dA.offline(true);
    dB.offline(true);
    const tagA = await A.evaluate(tagBoth(tagName));
    const tagB = await B.evaluate(tagBoth(tagName.toUpperCase()));
    dA.offline(false);
    dB.offline(false);
    const tagsOn = (page) =>
      localRows(
        page,
        `SELECT t.id, t.name, (SELECT count(*) FROM record_tag l WHERE l.tag_id = t.id AND l.entry_id = ?) AS links
         FROM tag t WHERE t.group_id = ? AND t.name_key = ?`,
        [taggedEntry, DEV_FAMILY, tagNameKey],
      );
    const tagsOnServer = await waitForSql(
      `SELECT (SELECT count(*) FROM tag WHERE group_id = '${DEV_FAMILY}' AND name_key = '${tagNameKey}')
        || ':' || (SELECT count(*) FROM record_tag l JOIN tag t ON t.id = l.tag_id
          WHERE t.group_id = '${DEV_FAMILY}' AND t.name_key = '${tagNameKey}' AND l.entry_id = '${taggedEntry}')`,
      (r) => r === "1:1",
      30_000,
    );
    const tagsConverged = await until(async () => {
      const [a, b] = [await tagsOn(A), await tagsOn(B)];
      return (
        a.length === 1 &&
        b.length === 1 &&
        a[0].id === b[0].id &&
        a[0].name === b[0].name &&
        a[0].links === 1 &&
        b[0].links === 1
      );
    }, 30_000);
    // On a miss, where each device's tag upload stands (B-951: a stack missing
    // a migration fails every tag insert, so it waits in the queue, retried).
    const uploadsOf = async (page) =>
      JSON.stringify({
        waiting: (await localRows(page, "SELECT count(*) AS n FROM ps_crud"))[0]?.n,
        notSaved: await localRows(
          page,
          "SELECT table_name, op, code, outcome FROM unsaved_change WHERE table_name IN ('tag', 'record_tag')",
        ),
      });
    const tagsOk =
      !!tagA?.ok && !!tagB?.ok && tagA.id === tagB.id && tagsOnServer === "1:1" && !!tagsConverged;
    await check(
      "tags: two members adding the same new tag to one record offline converge on one tag and one link",
      tagsOk,
      tagsOk
        ? ""
        : `A ${JSON.stringify(tagA)}, B ${JSON.stringify(tagB)}; server ${tagsOnServer} (tags:links); A ${JSON.stringify(await tagsOn(A))} uploads ${await uploadsOf(A)}; B ${JSON.stringify(await tagsOn(B))} uploads ${await uploadsOf(B)}`,
    );

    // 3b. A connector's write through /mcp reaches this device with its "via" tag.
    // The token comes from mintToken.ts (the OAuth dance in process, test-only);
    // the write is the assistant's own HTTP call.
    const viaName = `Claude ${tag}`;
    const viaTitle = `${tag} via note`;
    const token = execSync(
      `pnpm --filter @caretook/data exec tsx ../api/src/connectors/mintToken.ts member@example.com ${DEV_FAMILY} "${viaName}"`,
      {
        env: { ...process.env, NODE_ENV: "development", SEED_USER_PASSWORD: PASSWORD },
        stdio: ["ignore", "pipe", "inherit"],
      },
    )
      .toString()
      .trim();
    const mcp = await fetch(`${BASE}/mcp`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        authorization: `Bearer ${token}`,
        // The check build runs as production, where /mcp refuses a request without a client IP.
        "x-forwarded-for": randomIp(),
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "add_note", arguments: { title: viaTitle, text: "Written by an assistant." } },
      }),
    });
    const mcpBody = await mcp.json();
    await check(
      "connector: add_note through /mcp is accepted",
      mcp.status === 200 && !mcpBody.result?.isError,
      `${mcp.status} ${JSON.stringify(mcpBody).slice(0, 200)}`,
    );
    const viaMs = await timeUntil(A, `${rowWith(viaTitle)}?.querySelector("[data-via]")`);
    await check(
      "connector: device A shows the note with its via tag",
      (await A.evaluate(`${rowWith(viaTitle)}.querySelector("[data-via]").dataset.via`)) === viaName,
      `${viaMs} ms`,
    );

    // 5. Offline on A.
    const offName = `${tag} offline dizziness`;
    dA.offline(true);
    await check("offline: the header's badge says Offline", await waits(A, SHOWS_OFFLINE, 20_000));
    await addSymptom(A, offName);
    await wf(A, rowWith(offName));
    await check("offline: the entry shows on this device", true);
    // 5a. A weekly series made offline: the device writes it
    // and its 90 days of visits in one transaction (series.sync.ts). Its
    // sheet and RepeatField are component tests (upcoming/upcomingSeries…).
    const seriesTitle = `${tag} series PT`;
    // The time the series steps add to the run (logged, for the lean budget).
    let seriesMs = 0;
    let tSeries = Date.now();
    const made = await A.evaluate(`(async () => {
      const { series } = await window.caretookModules();
      const tz = "America/Los_Angeles";
      const startsOn = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" })
        .format(new Date(Date.now() + 86400000));
      const byDay = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"][new Date(startsOn + "T12:00:00Z").getUTCDay()];
      const r = await series.createSeries(window.caretookSync, { groupId: ${JSON.stringify(DEV_FAMILY)}, kind: "event",
        rule: "FREQ=WEEKLY;INTERVAL=1;BYDAY=" + byDay, startsOn, startTime: "10:00", allDay: false, timeZone: tz,
        title: ${JSON.stringify(seriesTitle)}, durationMinutes: 60, place: null, providerIds: [] });
      return { ...r, startsOn };
    })()`);
    const visitIds = made.ok
      ? (
          await localRows(A, "SELECT id FROM timeline_entry WHERE series_id = ? ORDER BY series_day", [
            made.seriesId,
          ])
        ).map((r) => r.id)
      : [];
    seriesMs += Date.now() - tSeries;
    await sleep(3000);
    await check(
      "offline: not on the server yet",
      psql(`SELECT count(*) FROM timeline_entry WHERE details->>'name' = '${offName}'`) === "0",
    );
    await check(
      "series: made offline (a weekly series and its visits), not on the server yet",
      made.ok &&
        visitIds.length === made.visits &&
        made.visits >= 12 &&
        psql(`SELECT count(*) FROM appointment_series WHERE id = '${made.seriesId}'`) === "0",
      JSON.stringify(made),
    );
    await check(
      "offline: the other member doesn't have it yet",
      !(await B.evaluate(`!!${rowWith(offName)}`)),
    );
    dA.offline(false);
    const backMs = await timeUntil(B, rowWith(offName), 60_000);
    await check(
      "reconnect: the offline entry reaches the other member",
      true,
      `${backMs} ms after reconnecting`,
    );
    await check(
      "reconnect: the Offline badge clears",
      await waits(A, `!!document.querySelector("header") && !(${SHOWS_OFFLINE})`, 20_000),
    );

    // 6. The viewer: sees it, read-only.
    await signIn(C, "viewer@example.com");
    await wf(C, rowWith(offName), 20_000);
    await check("viewer: sees the timeline, including the offline entry", true);
    // A viewer's ⋯ holds no writer items: a symptom's is Copy link alone (every kind's items: component tests).
    await press(C, `${rowWith(offName)}.querySelector('button[aria-label^="Actions"]')`);
    await wf(C, menuItem("Copy link"), 10_000);
    const viewerItems = await C.evaluate(
      `[...document.querySelectorAll("[role=menuitem]")].map((m) => m.textContent.trim()).join(",")`,
    );
    await C.keyboard.press("Escape");
    await check(
      "viewer: no + button, no edit targets, and a symptom's ⋯ is Copy link alone",
      (await addButton(C).count()) === 0 &&
        (await C.evaluate(`!document.querySelector('main ol [aria-label^="Edit "]')`)) &&
        viewerItems === "Copy link",
      viewerItems,
    );

    // 6-series. The series 5a made offline, checked once the viewer is in
    // (it uploads meanwhile): the server holds it and every visit, and the
    // other member's Planner shows the visits with the repeat mark
    // (client-side, through the tab bar).
    tSeries = Date.now();
    const idList = visitIds.map((id) => `'${id}'`).join(", ") || "NULL";
    const seriesServer = await waitForSql(
      `SELECT (SELECT count(*) FROM appointment_series WHERE id = '${made.seriesId}') || '|' ||
        (SELECT count(*) FROM timeline_entry WHERE series_id = '${made.seriesId}' AND id IN (${idList}) AND deleted_at IS NULL)`,
      (r) => r === `1|${visitIds.length}`,
      30_000,
    );
    await check(
      "series: on reconnect the server holds the series and its visits (the device's ids)",
      seriesServer === `1|${visitIds.length}`,
      seriesServer,
    );
    const visitsOn = async (page, seriesId) =>
      (
        await localRows(
          page,
          `SELECT id FROM timeline_entry WHERE series_id = ? AND deleted_at IS NULL ORDER BY series_day`,
          [seriesId],
        )
      ).map((r) => r.id);
    const onB = await until(async () => (await visitsOn(B, made.seriesId)).length === visitIds.length);
    const upcomingTab = `document.querySelector('nav[data-tab-bar] a[href="/app/groups/${DEV_FAMILY}/planner"]')`;
    const upcomingRow = (id) => `document.querySelector('main [data-upcoming-item="${id}"]')`;
    await press(B, upcomingTab);
    const marked = `${JSON.stringify(visitIds)}.filter((id) => document.querySelector('main [data-upcoming-item="' + id + '"] [data-repeat-mark]')).length`;
    // The Planner is 90 days ahead, the visits through today + 90: all but possibly the last.
    const shownOnB = await waits(B, `${marked} >= ${visitIds.length - 1}`, 20_000);
    await check(
      "series: the other member's Planner shows the visits with the repeat mark",
      !!onB && shownOnB,
      `${await B.evaluate(marked)}/${visitIds.length} marked rows`,
    );

    // Then "this and later" from the third visit (two weeks ahead), a new
    // time and length: the old series ends before it, and its later visits
    // move onto a new series, keeping their ids. One local transaction on A;
    // it uploads during 6a, and the step after 6a checks it on B and the server.
    const splitId = visitIds[2];
    const split = await A.evaluate(`(async () => {
      const { series } = await window.caretookModules();
      return series.applySeriesEdit(window.caretookSync, { visitId: ${JSON.stringify(splitId)}, scope: "later",
        change: { action: "edit", startTime: "14:30", durationMinutes: 45 } });
    })()`);
    const tSplit = Date.now();
    seriesMs += tSplit - tSeries;

    // 6a. A reschedule is one local transaction: a new event with the old
    // one's provider link, document and notes, then the old one cancelled and
    // pointing at it. It uploads as one, and the other member's device gets
    // every row. Its screens are component tests (upcoming/upcomingEvents.browser.test.tsx).
    const reschedTitle = `${tag} resched`;
    const reschedProvider = psql(
      `SELECT id FROM provider WHERE group_id = '${DEV_FAMILY}' AND deleted_at IS NULL ORDER BY name LIMIT 1`,
    );
    const resched = await A.evaluate(`(async () => {
      const { liveEntry, providers, appointments } = await window.caretookModules();
      const db = window.caretookSync;
      const id = crypto.randomUUID();
      const day = 86400000;
      const made = await liveEntry.materializeLiveEntry(db, { id, groupId: ${JSON.stringify(DEV_FAMILY)},
        kind: "event", title: ${JSON.stringify(reschedTitle)}, occurredAt: new Date(Date.now() + 2 * day).toISOString(),
        timeZone: "America/Los_Angeles" });
      const linked = await providers.linkProvider(db, id, ${JSON.stringify(reschedProvider)});
      // An empty Yjs update stands in for typed notes: the reschedule carries them over.
      const now = new Date().toISOString().replace(/Z$/, "000Z");
      await db.powersync.execute("INSERT INTO note_update (id, group_id, document_id, data, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?)",
        [crypto.randomUUID(), ${JSON.stringify(DEV_FAMILY)}, id, "AAA=", now, db.userId]);
      const moved = await appointments.rescheduleEvent(db, id, { occurredAt: new Date(Date.now() + 5 * day).toISOString(),
        endsAt: null, allDay: false, keepOldAsCancelled: true });
      return { id, fresh: moved.ok ? moved.id : null, ok: [made.ok, linked.ok, moved.ok] };
    })()`);
    const reschedOn = async (page) => {
      const [row] = await localRows(
        page,
        `SELECT (SELECT cancelled_at IS NOT NULL AND rescheduled_to = ? FROM timeline_entry WHERE id = ?) AS old,
          (SELECT count(*) FROM timeline_entry WHERE id = ? AND title = ? AND cancelled_at IS NULL) AS fresh,
          (SELECT count(*) FROM timeline_entry_provider WHERE entry_id = ? AND provider_id = ?) AS link,
          (SELECT count(*) FROM note_document WHERE id = ?) AS doc,
          (SELECT count(*) FROM note_update WHERE document_id = ?)
            + (SELECT count(*) FROM note_document WHERE id = ? AND snapshot IS NOT NULL) AS notes`,
        [
          resched.fresh,
          resched.id,
          resched.fresh,
          reschedTitle,
          resched.fresh,
          reschedProvider,
          resched.fresh,
          resched.fresh,
          resched.fresh,
        ],
      );
      return row;
    };
    // The notes are an update, or (once the server compacts) the snapshot.
    const reschedAll = (r) =>
      !!r && r.old === 1 && r.fresh === 1 && r.link === 1 && r.doc === 1 && r.notes >= 1;
    const t0r = Date.now();
    const reschedB = await until(async () => {
      const r = await reschedOn(B);
      return reschedAll(r) ? r : null;
    });
    const reschedServer = psql(
      `SELECT (SELECT rescheduled_to::text FROM timeline_entry WHERE id = '${resched.id}' AND cancelled_at IS NOT NULL)
        || '|' || (SELECT count(*) FROM timeline_entry_provider WHERE entry_id = '${resched.fresh}')
        || '|' || ((SELECT count(*) FROM note_update WHERE document_id = '${resched.fresh}')
          + (SELECT count(*) FROM note_document WHERE id = '${resched.fresh}' AND snapshot IS NOT NULL) > 0)`,
    );
    await check(
      "reschedule: one transaction (a new event, its link, document and notes, the old one cancelled) uploads and reaches the other member",
      resched.ok.every(Boolean) && !!reschedB && reschedServer === `${resched.fresh}|1|true`,
      reschedB
        ? `${Date.now() - t0r} ms; server ${reschedServer}`
        : `${JSON.stringify(resched)}; B ${JSON.stringify(await reschedOn(B))}; server ${reschedServer}`,
    );

    // 6a-series. The split reaches the other member and the server: the old series
    // ended (UNTIL), the first two visits still on it, the later ones moved
    // onto the new series at 14:30 with their ids, and B's Upcoming row retimed.
    tSeries = Date.now();
    const kept = visitIds.slice(0, 2);
    const moved = visitIds.slice(2);
    const splitState = (rows) => {
      const by = Object.fromEntries(rows.map((r) => [r.id, r]));
      return {
        ended: /UNTIL=/.test(by.old?.rule ?? ""),
        fresh: by.fresh?.start_time === "14:30",
        kept: kept.filter((id) => by[id]?.series_id === made.seriesId).length,
        moved: moved.filter((id) => by[id]?.series_id === split.seriesId).length,
      };
    };
    const splitDone = (s) => s.ended && s.fresh && s.kept === kept.length && s.moved === moved.length;
    const splitSql = `SELECT 'old' AS id, rule, NULL AS start_time, NULL AS series_id FROM appointment_series WHERE id = ?
      UNION ALL SELECT 'fresh', rule, start_time, NULL FROM appointment_series WHERE id = ?
      UNION ALL SELECT id, NULL, NULL, series_id FROM timeline_entry WHERE deleted_at IS NULL AND id IN (${visitIds.map(() => "?").join(", ")})`;
    const splitOn = async (page) =>
      splitState(await localRows(page, splitSql, [made.seriesId, split.seriesId, ...visitIds]));
    const splitB = await until(async () => {
      const s = await splitOn(B);
      return splitDone(s) ? s : null;
    }, 30_000);
    // The series is Los Angeles's 14:30; B's row shows that instant in B's own
    // zone (5:30 PM in New York), so the label is computed, not assumed.
    const splitDay = new Date(Date.parse(`${made.startsOn}T00:00:00Z`) + 14 * 86400000)
      .toISOString()
      .slice(0, 10);
    const retimedLabel = await B.evaluate(
      ([day]) => {
        const wall = (t) => {
          const p = Object.fromEntries(
            new Intl.DateTimeFormat("en-US", {
              timeZone: "America/Los_Angeles",
              hourCycle: "h23",
              year: "numeric",
              month: "2-digit",
              day: "2-digit",
              hour: "2-digit",
              minute: "2-digit",
            })
              .formatToParts(t)
              .map((x) => [x.type, x.value]),
          );
          return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
        };
        const target = Date.parse(`${day}T14:30:00Z`);
        let t = target;
        for (let i = 0; i < 3; i++) t -= wall(t) - target;
        return new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(t);
      },
      [splitDay],
    );
    const retimed = await waits(
      B,
      `${upcomingRow(splitId)}?.querySelector("[data-when]")?.textContent.includes(${JSON.stringify(retimedLabel)})`,
    );
    const serverRows = psql(
      `SELECT json_agg(r) FROM (SELECT 'old' AS id, rule, NULL AS start_time, NULL::uuid AS series_id FROM appointment_series WHERE id = '${made.seriesId}'
        UNION ALL SELECT 'fresh', rule, start_time, NULL FROM appointment_series WHERE id = '${split.seriesId}'
        UNION ALL SELECT id::text, NULL, NULL, series_id FROM timeline_entry WHERE deleted_at IS NULL AND id IN (${idList})) r`,
    );
    const splitServer = splitState(JSON.parse(serverRows || "[]"));
    await check(
      `series: "this and later" reaches the other member as the split (old series ended, ${moved.length} later visits moved, ids kept)`,
      !!split.ok && !!splitB && retimed && splitDone(splitServer),
      splitB && retimed && splitDone(splitServer)
        ? `${Date.now() - tSplit} ms after the edit`
        : `${JSON.stringify(split)}; B ${JSON.stringify(await splitOn(B))}; server ${JSON.stringify(splitServer)}; retimed ${retimed} (${retimedLabel})`,
    );
    seriesMs += Date.now() - tSeries;
    console.log(`  series: its steps added ${seriesMs} ms to the run`);

    // 6b. The sync matrix: every synced table's row reaches the other device,
    // each uploadable one written by the app's own writer (sync-writers.mjs).
    // care_recipient first (its one uploadable column), before the matrix's
    // allergy clears "No known allergies".
    const recorded = recordedAt !== "";
    // The row as PowerSync stored it (`ps_data__<table>`'s JSON): every
    // column the stream sent (or, for a local write, the device schema's).
    const rowOn = async (page, table, id) => {
      const [row] = await localRows(page, `SELECT data FROM "ps_data__${table}" WHERE id = ?`, [id]);
      return row ? { id, ...JSON.parse(row.data) } : undefined;
    };
    const wctx = writerContext({ ...matrix, recorded });
    const recipientWrite = await A.evaluate(writerCall("care_recipient", wctx));
    const patched = await until(async () => {
      const [row] = await localRows(B, RECIPIENT_PATCH.read(matrix).sql, RECIPIENT_PATCH.read(matrix).params);
      return row && !!row.recorded !== recorded;
    });
    await check(
      `matrix: care_recipient (${SYNC_WRITERS.care_recipient.writer}) reaches the other member`,
      !!recipientWrite.ok && !!patched,
      `${recorded ? "cleared" : "recorded"} No known allergies: ${JSON.stringify(recipientWrite)}`,
    );
    // The rest, with device A's uploads held (its web port's requests wait,
    // PowerSync's stream stays up), so each row is read back as its writer
    // left it before the server's copy replaces it.
    await A.evaluate(() => window.caretookModules().then(() => true));
    dA.proxy.hold(new URL(BASE).port);
    const t1 = Date.now();
    const writerRefusals = [];
    const expectedRows = {};
    let queuedAtRead = 0;
    try {
      // Each id goes into matrix.ids as its writer returns (a link with its
      // producer), so a run that dies mid-loop still cleans up what it wrote (B-862).
      for (const [table, w] of Object.entries(SYNC_WRITERS)) {
        if (table === "care_recipient") continue;
        if (w.by) {
          if (wctx.ids[w.by]) wctx.ids[table] = writtenId(table, wctx.ids);
        } else {
          const result = await A.evaluate(writerCall(table, wctx));
          if (!result?.ok) writerRefusals.push(`${table} (${w.writer}): ${JSON.stringify(result)}`);
          wctx.ids[table] = writtenId(table, wctx.ids, result);
        }
        for (const [key, id] of Object.entries(matrixIds(wctx.ids))) if (id) matrix.ids[key] = id;
      }
      for (const table of Object.keys(SYNC_WRITERS))
        if (table !== "care_recipient" && wctx.ids[table])
          expectedRows[table] = await rowOn(A, table, wctx.ids[table]);
      // Still queued: the rows read back are the writers', not the server's.
      queuedAtRead = await queued(A);
    } finally {
      dA.proxy.release();
    }
    await check(
      "matrix: every uploadable table's app writer accepts its row, read back before it uploads",
      writerRefusals.length === 0 && queuedAtRead > 0,
      `${queuedAtRead} queued when read; ${writerRefusals.join("; ")}`.slice(0, 800),
    );
    const rows = SYNC_MATRIX.filter((r) => r.by !== "patch").map((r) => ({
      ...r,
      rowId: r.by === "device" ? wctx.ids[r.table] : psql(r.idSql(matrix)),
    }));
    const holds = async (page, r) =>
      !!r.rowId &&
      (await localRows(page, `SELECT id FROM "${r.table}" WHERE id = ?`, [r.rowId])).length === 1;
    const missingOn = async (page) => {
      const missing = [];
      for (const r of rows) if (!(await holds(page, r))) missing.push(r.table);
      return missing;
    };
    let missingB = await missingOn(B);
    await until(async () => (missingB = await missingOn(B)).length === 0);
    const matrixMs = Date.now() - t1;
    const missingA = await missingOn(A);
    for (const r of rows)
      await check(
        `matrix: ${r.table} (${r.by === "device" ? `written by ${SYNC_WRITERS[r.table].writer}` : "server-written"}) is on both devices`,
        !missingB.includes(r.table) && !missingA.includes(r.table),
        [
          missingB.includes(r.table) && "not on the other member's device",
          missingA.includes(r.table) && "gone from the writer's",
          !r.rowId && "no seeded row",
        ]
          .filter(Boolean)
          .join(", "),
      );
    console.log(
      `  matrix: ${rows.length - missingB.length}/${rows.length} tables on the other device ${matrixMs} ms after the write`,
    );

    // 6b'. Every column each table's stream sends matches on the other device
    // (B-371): a device-written row as its app writer left it on device A (but
    // the columns the server sets by design, SERVER_SET_COLUMNS), and a
    // server-written row, and care_recipient's patch, as device A holds it.
    const STREAMS = streamColumns(
      readFileSync(new URL("../../powersync/sync-config.yaml", import.meta.url), "utf8"),
    );
    const t1c = Date.now();
    const compared = [
      ...rows.map((r) => ({ table: r.table, id: r.rowId, written: r.by === "device" ? r : null })),
      { table: "care_recipient", id: matrix.recipientId, written: null },
    ];
    for (const r of compared) {
      const columns = STREAMS.get(r.table) ?? [];
      const skip = r.written ? { ...SERVER_SET_COLUMNS["*"], ...SERVER_SET_COLUMNS[r.table] } : {};
      const expected = async () => (r.written ? expectedRows[r.table] : await rowOn(A, r.table, r.id));
      let mismatches = ["not compared"];
      await until(async () => {
        mismatches = columnMismatches((await expected()) ?? {}, await rowOn(B, r.table, r.id), columns, skip);
        return mismatches.length === 0;
      }, 5_000);
      const named = Object.keys(skip);
      await check(
        `columns: ${r.table}'s ${columns.length - named.length} streamed columns match on the other device${named.length ? ` (server-set: ${named.join(", ")})` : ""}`,
        columns.length > 0 && mismatches.length === 0,
        mismatches.join("; ").slice(0, 800),
      );
    }
    console.log(`  columns: ${compared.length} rows compared in ${Date.now() - t1c} ms`);

    // 6b''. A removed member's device (B-373): a fictional
    // caretaker joins, syncs the group (the matrix's rows included), and the
    // owner removes them through careGroup.removeMember; every row of the
    // group, and the co-members' profiles, must leave their device. They
    // didn't set the group up, so signing in lands on the timeline.
    const tRemoved = Date.now();
    psql(`
      WITH u AS (
        INSERT INTO "user" (email, name, email_verified, preferences, created_by, updated_by)
        VALUES ('${removedEmail}', 'RT Removed Tester', true,
          '${JSON.stringify({ groupSetup: { [DEV_FAMILY]: { opened: true } } })}',
          '${SYSTEM_USER}', '${SYSTEM_USER}')
        RETURNING id
      ), a AS (
        INSERT INTO account (user_id, provider_id, account_id, password)
        SELECT u.id, 'credential', u.id::text,
          (SELECT a.password FROM account a JOIN "user" s ON s.id = a.user_id
            WHERE s.email = 'member@example.com' AND a.provider_id = 'credential')
        FROM u
      )
      INSERT INTO care_group_member (group_id, user_id, role, created_by, updated_by)
      SELECT '${DEV_FAMILY}', u.id, 'caretaker', '${memberId}', '${memberId}' FROM u;`);
    const removedId = userId(removedEmail);
    const dD = await device("removed");
    const D = dD.page;
    await signIn(D, removedEmail);
    // The group's rows on the device, per synced table, as PowerSync stores
    // them (`ps_data__<table>`), and the co-members' profiles.
    const groupRowsOn = async (page) => {
      const counts = {};
      for (const table of STREAMS.keys()) {
        const where =
          table === "care_group"
            ? `json_extract(data, '$.id') = ?`
            : table === "user"
              ? `id <> ?`
              : `json_extract(data, '$.group_id') = ?`;
        const [row] = await localRows(page, `SELECT count(*) AS n FROM "ps_data__${table}" WHERE ${where}`, [
          table === "user" ? removedId : DEV_FAMILY,
        ]);
        if (row.n > 0) counts[table] = row.n;
      }
      return counts;
    };
    const held = await until(async () => {
      const counts = await groupRowsOn(D);
      return (await localRows(D, `SELECT id FROM "ps_data__timeline_entry" WHERE id = ?`, [matrix.ids.entry]))
        .length === 1 && counts.care_recipient_details
        ? counts
        : null;
    }, 30_000);
    await check(
      "removed: a new caretaker's device holds the group's rows (the matrix's and the writers' details)",
      !!held,
      JSON.stringify(held ?? (await groupRowsOn(D))),
    );
    const removedStatus = await rpc(A, "careGroup/removeMember", { groupId: DEV_FAMILY, userId: removedId });
    let stillHeld = {};
    const gone = await until(async () => {
      stillHeld = await groupRowsOn(D);
      return Object.keys(stillHeld).length === 0;
    }, 30_000);
    await check(
      "removed: after the owner removes them, their device holds none of the group's rows",
      removedStatus === 200 && !!gone,
      `removeMember ${removedStatus}; still on the device: ${JSON.stringify(stillHeld)}`,
    );
    console.log(
      `  removed: ${Object.values(held ?? {}).reduce((a, b) => a + b, 0)} rows in ${Object.keys(held ?? {}).length} tables before, none left ${Date.now() - tRemoved} ms into the step`,
    );
    removedErrors.push(...dD.errors);
    await dD.close();

    // 6c and 6d share one offline window (the caretaker's and the viewer's
    // devices), so their reconnects overlap: one PowerSync retry, not two.
    //
    // 6c. A refused upload: the owner demotes the caretaker while the
    // caretaker's device is offline, still holding writer state; its edit is
    // refused on upload (acknowledged, not retried), and the next sync
    // restores the server's copy.
    const noteTitle = `${tag} matrix note`;
    const refusedTitle = `${noteTitle}, refused`;
    const roleOn = async (page) =>
      (
        await localRows(page, "SELECT role FROM care_group_member WHERE group_id = ? AND user_id = ?", [
          DEV_FAMILY,
          caretakerId,
        ])
      )[0]?.role;
    const titleOn = async (page) =>
      (await localRows(page, "SELECT title FROM timeline_entry WHERE id = ?", [matrix.ids.entry]))[0]?.title;
    // 6d. A viewer's todo: viewer@ ticks their own todo offline (a tick is
    // all a viewer may do) and forces a title change through the device; on
    // reconnect the tick uploads and member@'s list shows it done by them,
    // while the title change is refused and the next sync puts the server's
    // title back. Client-side navigation through the tab bar's Planner and
    // its Todos tab: no new page loads or sign-ins.
    const plannerTab = `document.querySelector('nav[data-tab-bar] a[href="/app/groups/${DEV_FAMILY}/planner"]')`;
    const todosTab = `document.querySelector('main nav[aria-label="Upcoming, todos or tags"] a[href="/app/groups/${DEV_FAMILY}/todos"]')`;
    const openTodos = async (page) => {
      await press(page, plannerTab);
      await wf(page, todosTab, 20_000);
      await press(page, todosTab);
    };
    const todoRow = `document.querySelector('main [data-todo="${viewerTodo}"]')`;
    const doneLine = `${todoRow}?.querySelector("[data-todo-due]")?.textContent.trim()`;
    const todoOn = async (page) =>
      (await localRows(page, "SELECT title, done_at, done_by FROM todo WHERE id = ?", [viewerTodo]))[0];
    const refusedTodo = `${tag} groceries, refused`;
    // This run's weekly todo for the viewer, due today in the recipient's zone (6e).
    const repeatTodo = psql(
      `INSERT INTO todo (id, group_id, recipient_id, title, assignee_id, due_on, repeat_rule, repeat_starts_on, repeat_id, created_by, updated_by)
       SELECT n.id, r.group_id, r.id, '${tag} bins', '${viewerId}', d.day,
              'FREQ=WEEKLY;INTERVAL=1;BYDAY=' || upper(left(to_char(d.day, 'Dy'), 2)), d.day, n.id,
              '${memberId}', '${memberId}'
       FROM care_recipient r, (SELECT gen_random_uuid() AS id) n,
            LATERAL (SELECT (now() AT TIME ZONE r.time_zone)::date AS day) d
       WHERE r.id = '${matrix.recipientId}'
       RETURNING id`,
    );
    // Both todo lists while online, each on its default, Everyone (B-255):
    // the viewer's, and member@'s (where the viewer's todo isn't Mine).
    await openTodos(C);
    await openTodos(A);
    await wf(C, `${todoRow}?.querySelector("[data-todo-tick]")`, 20_000);
    await wf(A, todoRow, 20_000);

    dB.offline(true);
    dC.offline(true);
    await wf(B, `!window.caretookSync.powersync.currentStatus.connected`, 20_000);
    await wf(C, `!window.caretookSync.powersync.currentStatus.connected`, 20_000);
    const demoted = await rpc(A, "careGroup/changeRole", {
      groupId: DEV_FAMILY,
      userId: caretakerId,
      role: "viewer",
    });
    await localWrite(B, [
      {
        sql: "UPDATE timeline_entry SET title = ?, updated_at = ?, updated_by = ? WHERE id = ?",
        params: [refusedTitle, localTimestamp(), caretakerId, matrix.ids.entry],
      },
    ]);
    const before = { role: await roleOn(B), title: await titleOn(B), queued: await queued(B) };
    await check(
      "refused: demoted on the server while offline, the device still writes as a caretaker",
      demoted === 200 && before.role === "caretaker" && before.title === refusedTitle && before.queued === 1,
      `changeRole ${demoted}, local role ${before.role}, ${before.queued} queued`,
    );
    await press(C, `${todoRow}.querySelector("[data-todo-tick]")`);
    await wf(C, `${todoRow}?.querySelector("[data-todo-tick]")?.checked`);
    await tickSaved(C, viewerTodo);
    await localWrite(C, [
      {
        sql: "UPDATE todo SET title = ?, updated_at = ?, updated_by = ? WHERE id = ?",
        params: [refusedTodo, localTimestamp(), viewerId, viewerTodo],
      },
    ]);
    const ticked = { local: await todoOn(C), queued: await queued(C) };
    const serverDone = psql(`SELECT count(*) FROM todo WHERE id = '${viewerTodo}' AND done_at IS NOT NULL`);
    await check(
      "todo: offline, the viewer ticks their own todo and forces a title change; both queued",
      !!ticked.local?.done_at &&
        ticked.local?.title === refusedTodo &&
        ticked.queued === 2 &&
        serverDone === "0",
      `${ticked.queued} queued, done on the server: ${serverDone}`,
    );

    dB.offline(false);
    dC.offline(false);
    const t2 = Date.now();
    const after = await until(async () => {
      const state = { role: await roleOn(B), title: await titleOn(B), queued: await queued(B) };
      return state.role === "viewer" && state.title === noteTitle && state.queued === 0 ? state : null;
    }, 60_000);
    const serverTitle = psql(`SELECT title FROM timeline_entry WHERE id = '${matrix.ids.entry}'`);
    await check(
      "refused: on reconnect the upload is refused, the queue empties and the server's copy comes back",
      !!after && serverTitle === noteTitle,
      after
        ? `${Date.now() - t2} ms after reconnecting`
        : `role ${await roleOn(B)}, title ${await titleOn(B)}, ${await queued(B)} queued, server ${serverTitle}`,
    );
    const refusals = dB.errors.filter((e) => e.includes("the server refused a change"));
    await check(
      "refused: the device logged the server's refusal",
      refusals.length > 0,
      `${refusals.length} logged`,
    );
    // The refusal is kept and shown (B-285): the header's badge opens the
    // details, whose "N not saved" opens Settings → Changes not saved, which
    // names the change and why.
    const notSavedLink = `document.querySelector("[role=dialog] [data-not-saved-link]")`;
    const refusedLine = `[...document.querySelectorAll("main [data-not-saved] [data-not-saved-text]")].find((p) => p.textContent.includes(${JSON.stringify(refusedTitle)}))`;
    const badged = await waits(
      B,
      `/\\d+ not saved/.test(${SYNC_WARNING}?.getAttribute("aria-label") ?? "")`,
      20_000,
    );
    if (badged) await press(B, SYNC_WARNING);
    const linked = badged && (await waits(B, notSavedLink, 10_000));
    if (linked) await press(B, notSavedLink);
    const listed = linked && (await waits(B, refusedLine, 20_000));
    const listedText = listed ? await B.evaluate(`${refusedLine}.textContent.trim()`) : "";
    await check(
      "refused: the header badge's “not saved” opens the list, which names the refused change and why",
      listed && /wasn't saved: \S/.test(listedText),
      linked
        ? listedText || "not listed"
        : `no “not saved” ${badged ? "link in the badge's details" : "badge in the header"}`,
    );
    const restored = await rpc(A, "careGroup/changeRole", {
      groupId: DEV_FAMILY,
      userId: caretakerId,
      role: "caretaker",
    });
    const back = await until(async () => (await roleOn(B)) === "caretaker");
    await check(
      "refused: the caretaker's role is restored",
      restored === 200 && !!back,
      `changeRole ${restored}`,
    );

    const doneBy = await waitForSql(
      `SELECT coalesce(done_by::text, '') FROM todo WHERE id = '${viewerTodo}'`,
      (r) => r !== "",
      60_000,
    );
    await check("todo: on reconnect the tick uploads, done by the viewer", doneBy === viewerId, doneBy);
    const shown = await waits(A, `${doneLine}?.startsWith("Done by Leo Martins")`, 20_000);
    await check(
      "todo: the member's list shows it done, with the done-by line",
      shown && (await A.evaluate(`${todoRow}?.dataset.todoState`)) === "done",
      `${await A.evaluate(doneLine)}, ${Date.now() - t2} ms after reconnecting`,
    );
    const titleBack = await until(async () => {
      const row = await todoOn(C);
      return row?.title === VIEWER_TODO_TITLE && (await queued(C)) === 0 ? row : null;
    }, 30_000);
    const serverTodoTitle = psql(`SELECT title FROM todo WHERE id = '${viewerTodo}'`);
    await check(
      "todo: the viewer's title change is refused, and the next sync restores the title (still done)",
      !!titleBack && serverTodoTitle === VIEWER_TODO_TITLE && !!titleBack.done_at,
      titleBack
        ? `${Date.now() - t2} ms after reconnecting`
        : `device ${(await todoOn(C))?.title}, server ${serverTodoTitle}`,
    );

    // 6e. A repeating todo: viewer@ ticks this run's weekly todo
    // offline; the device shows it done and its next one at once (the twin,
    // two uploads). On reconnect the server has it done and exactly one next,
    // with the device's id, and member@'s list shows both.
    const repeatRow = `document.querySelector('main [data-todo="${repeatTodo}"]')`;
    const chainOn = async (page) =>
      localRows(
        page,
        "SELECT id, done_at IS NOT NULL AS done FROM todo WHERE repeat_id = ? AND deleted_at IS NULL ORDER BY due_on",
        [repeatTodo],
      );
    await wf(C, `${repeatRow}?.querySelector("[data-todo-tick]")`, 20_000);
    await wf(A, repeatRow, 20_000);
    dC.offline(true);
    await wf(C, `!window.caretookSync.powersync.currentStatus.connected`, 20_000);
    await press(C, `${repeatRow}.querySelector("[data-todo-tick]")`);
    await wf(C, `${repeatRow}?.querySelector("[data-todo-tick]")?.checked`);
    const offChain = await until(async () => {
      const rows = await chainOn(C);
      return rows.length === 2 ? rows : null;
    }, 10_000);
    const nextId = offChain?.find((r) => !r.done)?.id;
    const repeatQueued = await queued(C);
    await check(
      "repeat: offline, ticking a repeating todo shows it done and its next one; both queued",
      !!nextId &&
        offChain?.[0]?.id === repeatTodo &&
        !!offChain[0].done &&
        (await waits(C, `!!document.querySelector('main [data-todo="${nextId}"]')`, 10_000)) &&
        repeatQueued === 2,
      `${JSON.stringify(offChain)}, ${repeatQueued} queued`,
    );
    dC.offline(false);
    const t3 = Date.now();
    const serverChain = await waitForSql(
      `SELECT string_agg(id::text || ':' || (done_at IS NOT NULL)::text, ',' ORDER BY due_on)
       FROM todo WHERE repeat_id = '${repeatTodo}' AND deleted_at IS NULL`,
      (r) => r === `${repeatTodo}:true,${nextId}:false`,
      60_000,
    );
    await check(
      "repeat: on reconnect the server has it done and exactly one next, the device's",
      serverChain === `${repeatTodo}:true,${nextId}:false`,
      serverChain,
    );
    const memberSees = await waits(
      A,
      `${repeatRow}?.dataset.todoState === "done" && !!document.querySelector('main [data-todo="${nextId}"]')`,
      20_000,
    );
    const viewerSettled = await until(async () => (await queued(C)) === 0 && (await chainOn(C)).length === 2);
    await check(
      "repeat: the member's list shows it done and the one next; the viewer's queue empties",
      memberSees && !!viewerSettled,
      `${Date.now() - t3} ms after reconnecting; viewer chain ${JSON.stringify(await chainOn(C))}`,
    );

    // 6f. The rollup offline: viewer@ ticks their seeded
    // last open subtask; the device shows it done and its parent still open
    // (the rollup never completes one: one upload). On reconnect the server
    // has the step done by the viewer and the parent still open.
    const stepRow = `document.querySelector('main [data-todo="${viewerStep}"]')`;
    const doneOn = async (page, id) =>
      (await localRows(page, "SELECT done_at, done_by FROM todo WHERE id = ?", [id]))[0];
    await wf(C, `${stepRow}?.querySelector("[data-todo-tick]")`, 20_000);
    dC.offline(true);
    await wf(C, `!window.caretookSync.powersync.currentStatus.connected`, 20_000);
    await press(C, `${stepRow}.querySelector("[data-todo-tick]")`);
    await wf(C, `${stepRow}?.querySelector("[data-todo-tick]")?.checked`);
    await tickSaved(C, viewerStep);
    const offStep = await doneOn(C, viewerStep);
    const offParent = await doneOn(C, stepParent);
    const stepQueued = await queued(C);
    await check(
      "subtasks: offline, the viewer ticks their last open subtask; it's done on the device, the parent stays open",
      !!offStep?.done_at && offStep.done_by === viewerId && !offParent?.done_at && stepQueued === 1,
      `step ${JSON.stringify(offStep)}, parent ${JSON.stringify(offParent)}, ${stepQueued} queued`,
    );
    dC.offline(false);
    const t4 = Date.now();
    const stepDoneBy = await waitForSql(
      `SELECT coalesce(done_by::text, '') FROM todo WHERE id = '${viewerStep}'`,
      (r) => r !== "",
      60_000,
    );
    const stepSettled = await until(async () => (await queued(C)) === 0);
    const parentServer = psql(`SELECT count(*) FROM todo WHERE id = '${stepParent}' AND done_at IS NOT NULL`);
    await check(
      "subtasks: on reconnect the server has the step done by the viewer and the parent still open; the queue empties",
      stepDoneBy === viewerId && parentServer === "0" && !!stepSettled,
      `${stepDoneBy}, parent done on the server: ${parentServer}, ${Date.now() - t4} ms after reconnecting`,
    );

    // 7. Tidy up, then sign-out wipes the device.
    psql(`UPDATE timeline_entry SET deleted_at = now() WHERE details->>'name' = '${offName}'`);
    await wf(A, `!${rowWith(offName)}`, 15_000);

    // 6z. One member chooses an avatar; the other's device receives the two ids.
    await A.goto("/app/settings/account");
    const avatarCard = A.getByRole("region", { name: "Avatar" });
    await avatarCard
      .getByRole("radiogroup", { name: "Color" })
      .getByRole("radio", { name: "Jade" })
      .check({ force: true });
    await avatarCard
      .getByRole("radiogroup", { name: "Icon" })
      .getByRole("radio", { name: "Bird" })
      .check({ force: true });
    await avatarCard.getByRole("button", { name: "Save" }).click();
    await avatarCard.getByText("Saved.").waitFor();
    const look = await until(async () => {
      const [row] = await localRows(B, `SELECT avatar_color, avatar_icon FROM "user" WHERE id = ?`, [
        memberId,
      ]);
      return row?.avatar_color === "jade" && row?.avatar_icon === "bird" ? row : null;
    });
    await check("avatar: the other member's device receives the choice", !!look, JSON.stringify(look));

    await signOut(A);
    await wf(A, `location.pathname === "/sign-in"`, 15_000);
    // The file stays, vacuumed: none of the care data is left in its bytes.
    const left = await A.evaluate(localCopyHolds("Grandma Edie"));
    await check(
      "sign-out: lands on sign-in, and the local database is wiped",
      left === "clean" || left === "no file",
      left,
    );
    await A.goto("/app");
    await wf(A, `location.pathname === "/sign-in"`, 15_000);
    await check("sign-out: /app needs signing in again", true);

    // 8. Nothing else went unsaved (B-288): every replay and
    // follow-up of the run was applied, so each device's "not saved" list
    // holds only the change the test forced the server to refuse.
    const unsaved = async (page) =>
      (await localRows(page, "SELECT table_name, row_id, op FROM unsaved_change ORDER BY recorded_at")).map(
        (r) => `${r.table_name}:${r.row_id}:${r.op}`,
      );
    const lists = { B: await unsaved(B), C: await unsaved(C) };
    await check(
      "not saved: each device lists only the change it was forced to have refused",
      JSON.stringify(lists) ===
        JSON.stringify({ B: [`timeline_entry:${matrix.ids.entry}:PATCH`], C: [`todo:${viewerTodo}:PATCH`] }),
      JSON.stringify(lists),
    );

    const errors = [...[dA, dB, dC].flatMap((d) => d.errors), ...removedErrors].filter((e) => !NOISE.test(e));
    await check(
      "no console errors or warnings",
      errors.length === 0,
      errors.slice(0, 5).join(" | ").slice(0, 800),
    );
  } finally {
    // A refused statement (psql prints its error) mustn't skip the ones after it.
    const tidy = (sql) => {
      try {
        psql(sql);
      } catch {
        // Best effort.
      }
    };
    try {
      if (viewerTodo) tidy(reopenViewerTodoSql);
      if (viewerStep) tidy(reopenStepSql);
      tidy(`UPDATE "user" SET avatar_color = NULL, avatar_icon = NULL WHERE id = '${memberId}'`);
      tidy(
        `UPDATE timeline_entry SET deleted_at = now() WHERE details->>'name' LIKE '${tag}%' AND deleted_at IS NULL`,
      );
      tidy(
        `UPDATE timeline_entry SET deleted_at = now() WHERE title LIKE '${tag} via%' AND deleted_at IS NULL`,
      );
      tidy(`DELETE FROM oauth_client WHERE name = 'Claude ${tag}'`);
      tidy(`DELETE FROM "user" WHERE email = '${removedEmail}'`);
      // A run that died with device A's uploads queued: let them land first,
      // so no matrix row reaches the server after its cleanup (B-862).
      // (A page with no database open has nothing to wait for.)
      await until(
        () =>
          queued(A).then(
            (n) => n === 0,
            () => true,
          ),
        10_000,
      );
      tidy(cleanupSql(matrix, recordedAt));
      // And by the run's tag, for a row whose writer died before giving its id.
      tidy(
        [
          ["provider", "name"],
          ["medication", "name"],
          ["medication_pass", "name"],
          ["recipient_allergy", "substance"],
          ["care_period", "label"],
          ["recipient_condition", "name"],
          ["timeline_entry", "title"],
        ]
          .map(
            ([t, c]) =>
              `UPDATE ${t} SET deleted_at = now() WHERE group_id = '${DEV_FAMILY}' AND ${c} LIKE '${tag} matrix%' AND deleted_at IS NULL`,
          )
          .concat(
            `DELETE FROM record_tag WHERE tag_id IN (SELECT id FROM tag WHERE group_id = '${DEV_FAMILY}' AND name LIKE '${tag} matrix%')`,
            `DELETE FROM tag WHERE group_id = '${DEV_FAMILY}' AND name LIKE '${tag} matrix%'`,
          )
          .join(";\n"),
      );
      // The run's symptom names in the catalog (rows are never soft-deleted), any case. Entries are
      // found by the type too: a deleted one keeps its type but has lost its name (details are scrubbed).
      const tagTypes = `symptom_type WHERE group_id = '${DEV_FAMILY}' AND name ILIKE '${tag}%'`;
      tidy(
        `UPDATE timeline_entry SET deleted_at = coalesce(deleted_at, now()), symptom_type_id = NULL WHERE group_id = '${DEV_FAMILY}' AND (details->>'name' ILIKE '${tag}%' OR symptom_type_id IN (SELECT id FROM ${tagTypes}));
         DELETE FROM ${tagTypes}`,
      );
      // 3a''s tag and its link (tags are never soft-deleted).
      tidy(
        `DELETE FROM record_tag WHERE tag_id IN (SELECT id FROM tag WHERE group_id = '${DEV_FAMILY}' AND name ILIKE '${tag} same tag');
         DELETE FROM tag WHERE group_id = '${DEV_FAMILY}' AND name ILIKE '${tag} same tag'`,
      );
      tidy(writerCleanupSql({ timeline_entry: matrix.ids.entry }));
      tidy(
        `UPDATE timeline_entry SET deleted_at = now() WHERE title LIKE '${tag} resched%' AND deleted_at IS NULL`,
      );
      // The series and its visits (both halves of the split).
      tidy(
        `UPDATE timeline_entry SET deleted_at = now() WHERE title LIKE '${tag} series%' AND deleted_at IS NULL;
         UPDATE appointment_series SET deleted_at = now() WHERE title LIKE '${tag} series%' AND deleted_at IS NULL`,
      );
      tidy(`UPDATE todo SET deleted_at = now() WHERE title LIKE '${tag}%' AND deleted_at IS NULL`);
      tidy(
        `UPDATE care_group_member SET role = 'caretaker' WHERE group_id = '${DEV_FAMILY}' AND user_id = '${caretakerId}' AND role <> 'caretaker'`,
      );
    } catch {
      // Best effort.
    }
  }
});
