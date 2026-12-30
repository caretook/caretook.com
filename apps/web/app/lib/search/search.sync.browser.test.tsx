import type { Fixture } from "../../../test/fixtures";

import { describe, expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { found } from "../../../test/found";
import { renderWithDevice } from "../../../test/device";
import {
  at,
  fx,
  hoursAgo,
  newId,
  recipientDocument,
  recipientDocumentText,
  recordTag,
  tag,
  TEST_GROUP,
  TEST_USER,
} from "../../../test/fixtures";
import * as entryRoute from "../../routes/app/groups/entry/route";
import {
  rebuildSearchIndex,
  SEARCH_INDEX_VERSION,
  searchEntryIds,
  searchGroup,
  searchIndexSettled,
  searchIndexStats,
  matchingTagIds,
  startSearchIndex,
  stopSearchIndex,
} from "./search.sync";
import { createEntry } from "../timeline/timeline.sync";
import { parseSearch } from "@caretook/data/domain";

// The search index on the test device (from search.mjs): the same
// FTS5 index, triggers and indexer as on a phone, on PowerSync's own
// wa-sqlite in this tab. Entries found by every field, the matching rules,
// one group's rows only, a local write, text typed in a note (offline: the
// device always is) found within a second, a delete arriving by sync, a
// format change rebuilding, and about 2,000 entries. The same rules against
// node's SQLite are search.test.ts's; the parser's are search.test.ts in
// packages/data.

const G = TEST_GROUP.id;
const OTHER = { group: newId(), recipient: newId() };
const otherGroup = [
  fx.group({ id: OTHER.group, name: "Okafor Family" }),
  fx.recipient({ id: OTHER.recipient, groupId: OTHER.group, name: "Lou Okafor", preferredName: null }),
  fx.member({ userId: TEST_USER.id, groupId: OTHER.group, role: "owner" }),
];

const SAM = fx.person({ name: "Sam Okafor", role: "caretaker" });
const lark = fx.provider({ name: "Dr. Mira Lark" });
const lisinopril = fx.medication({ name: "Lisinopril" });
const visit = fx.event({ title: "Cardiology checkup", occurredAt: hoursAgo(5) });
const walk = fx.note({ occurredAt: hoursAgo(4), text: "Walking to the mailbox with José, then rested" });
const rest = fx.symptom({ name: "Sore hip", occurredAt: hoursAgo(3), body: "Rested after lunch" });
const dizzy = fx.symptom({ name: "Dizziness", occurredAt: hoursAgo(2), createdBy: SAM.id });
const bp = fx.vital({
  occurredAt: hoursAgo(6),
  readings: [{ type: "bloodPressure", systolic: 128, diastolic: 82 }],
} as never);
const dose = fx.dose({ medicationId: lisinopril.id, occurredAt: hoursAgo(7) });
const theirs = fx.note({
  groupId: OTHER.group,
  recipientId: OTHER.recipient,
  occurredAt: hoursAgo(1),
  text: "Walking to the mailbox",
});
const fixtures: Fixture[] = [
  SAM,
  lark,
  lisinopril,
  visit,
  walk,
  rest,
  dizzy,
  bp,
  dose,
  fx.link(visit.id, lark.id),
  ...otherGroup,
  theirs,
];

const open = (more: Fixture[] = []) =>
  renderWithDevice({ element: <p>device</p>, fixtures: [fixtures, more], search: true });

type Device = Awaited<ReturnType<typeof open>>;
/** The group's matching entry ids, sorted. */
const idsOn =
  (device: Device) =>
  async (text: string, groupId: string = G) =>
    (await searchEntryIds(device.db, groupId, parseSearch(text))).sort();

describe("the index on the device", () => {
  test("it's ready on open and finds an entry by every field; word forms, prefixes, case and accents, phrases and exclusions; each group finds only its own rows", async () => {
    const device = await open();
    const ids = idsOn(device);
    expect(searchIndexStats().status).toBe("ready");
    const items = await device.query<{ n: number }>(
      "SELECT count(*) AS n FROM search_item WHERE group_id = ? AND item_type = 'entry'",
      [G],
    );
    expect(items[0]?.n).toBe(6);
    expect(await ids("checkup")).toEqual([visit.id]); // a title
    expect(await ids("mailbox")).toEqual([walk.id]); // a note's document text
    expect(await ids('"sore hip"')).toEqual([rest.id]); // a symptom's name
    expect(await ids("blood pressure")).toEqual([bp.id]); // a vital's type
    expect(await ids("lisinopril")).toEqual([dose.id]); // a dose's medication
    expect(await ids("lark")).toEqual([visit.id]); // a linked provider
    expect(await ids('"sam okafor"')).toEqual([dizzy.id]); // the author

    // Word forms, a prefix past the stem, case and accents, every word, phrases and exclusions.
    expect(await ids("walked")).toEqual([walk.id]);
    expect(await ids("walki")).toEqual([walk.id]);
    expect(await ids("JOSE")).toEqual([walk.id]);
    expect(await ids("josé")).toEqual([walk.id]);
    expect(await ids("mailbox lunch")).toEqual([]);
    expect(await ids('"to the mailbox"')).toEqual([walk.id]);
    expect(await ids('"mailbox the to"')).toEqual([]);
    expect(await ids("rested -mailbox")).toEqual([rest.id]);
    expect(await ids("-mailbox")).toEqual([]);

    // Each group finds only its own rows: entries, medications and doses.
    expect(await ids("mailbox")).toEqual([walk.id]);
    expect(await ids("mailbox", OTHER.group)).toEqual([theirs.id]);
    const theirsFor = await searchGroup(device.db, OTHER.group, parseSearch("lisinopril"));
    expect(theirsFor.medication.total + theirsFor.entry.total).toBe(0);
    const ours = await searchGroup(device.db, G, parseSearch("lisinopril"));
    expect(ours.medication.total).toBe(1);
    // A broad search's entries are all in the group.
    const broad = await ids("a");
    const groups = await device.query<{ group_id: string }>(
      "SELECT DISTINCT group_id FROM timeline_entry WHERE id IN (SELECT value FROM json_each(?))",
      [JSON.stringify(broad)],
    );
    expect(broad.length).toBeGreaterThan(0);
    expect(groups.map((g) => g.group_id)).toEqual([G]);
  });
});

describe("the index follows the device", () => {
  test("a just-written entry is found; one deleted on another device stops matching once that syncs", async () => {
    const device = await open();
    const ids = idsOn(device);
    const result = await createEntry(device.db, G, {
      kind: "symptom",
      details: { name: "Knee pain", severity: 2 },
      body: "After the stairs",
      occurredAt: new Date(Date.now() - 60_000).toISOString(),
      timeZone: "America/Los_Angeles",
    });
    expect(result.ok).toBe(true);
    await device.settle();
    const [written] = await device.query<{ id: string }>(
      "SELECT id FROM timeline_entry WHERE json_extract(details, '$.name') = 'Knee pain'",
    );
    expect(await ids("knee stairs")).toEqual([written!.id]);

    await device.sync({ ...walk, row: { ...walk.row, deleted_at: at() } });
    await device.settle();
    expect(await ids("mailbox")).toEqual([]);
  });

  test("a word only in the text read from an entry's file finds the entry, until the file is removed", async () => {
    const device = await open();
    const ids = idsOn(device);
    const file = recipientDocument({ kind: "entry", entryId: visit.id, name: "Visit report" });
    await device.sync(file);
    await device.sync(recipientDocumentText({ id: file.row.id, text: "Rest and marigold tea" }));
    await device.settle();
    expect(await ids("marigold")).toEqual([visit.id]);

    await device.sync({ ...file, row: { ...file.row, deleted_at: at() } });
    await device.settle();
    expect(await ids("marigold")).toEqual([]);
    expect(await ids("checkup")).toEqual([visit.id]);
  });

  test("text typed in a note is found within a second, before it's saved anywhere else", async () => {
    const note = fx.note({ occurredAt: hoursAgo(1), text: "Waiting room" });
    const device = await renderWithDevice({
      route: { path: "/app/groups/:groupId/entries/:entryId", module: entryRoute },
      url: `/app/groups/${G}/entries/${note.id}`,
      fixtures: [fixtures, note],
      search: true,
    });
    await userEvent.click(await found(() => document.querySelector(".ProseMirror")));
    await userEvent.keyboard(" with the crossword");
    const typed = performance.now();
    // Polling the index without forcing the indexer: what a screen would see.
    const db = device.db;
    await expect
      .poll(async () => (await searchEntryIds(db, G, parseSearch("crossword"))).includes(note.id))
      .toBe(true);
    expect(performance.now() - typed).toBeLessThanOrEqual(1000);
  });

  test("an index in an old format is rebuilt on the next open, and searches still work", async () => {
    const device = await open();
    const ids = idsOn(device);
    await device.db.powersync.execute("UPDATE search_meta SET value = '0' WHERE key = 'version'");
    await device.db.powersync.execute("DELETE FROM search_item");
    expect(await ids("blood pressure")).toEqual([]);
    // What reopening the database does.
    await stopSearchIndex();
    await startSearchIndex(device.db);
    await searchIndexSettled();
    expect(searchIndexStats().lastRebuild?.rebuilt).toBe(true);
    const [version] = await device.query<{ value: string }>(
      "SELECT value FROM search_meta WHERE key = 'version'",
    );
    expect(version?.value).toBe(String(SEARCH_INDEX_VERSION));
    expect(await ids("blood pressure")).toEqual([bp.id]);
  });
});

// Timing on a shared runner (B-619): wall-clock milliseconds measure the
// machine as much as the code. "the" matches about 1,900 items and takes
// ~20 ms on a laptop but 50-85 ms on a loaded CI runner, every run, while a
// GC pause or a cold first run only ever slows one. So each time is the best
// of several runs (noise only adds), and a query is held to a multiple of a
// baseline measured beside it on the same device: one plain read of the
// group's items joined to their entries and sorted, the same rows a broad
// search returns, without the index. A search that loses the index or does
// per-row work is many times that; a slower runner slows both alike.
/** How long `run` takes, in ms. */
const timed = async (run: () => Promise<unknown>) => {
  const t = performance.now();
  await run();
  return performance.now() - t;
};

describe("about 2,000 entries", () => {
  test("the rebuild takes under 2 s, and a query (ids and the page's sections, tag names matched) within 5 times a plain read of the group's items", async () => {
    const sentences = [
      "Slept through the night and ate a good breakfast",
      "Walked to the end of the street with the cane",
      "Felt dizzy after standing up quickly, sat down for a while",
      "Physical therapy exercises for the knee, ten of each",
      "Short of breath on the stairs, better after resting",
      "Talked with the pharmacy about the refill schedule",
    ];
    const filler = Array.from({ length: 2000 }, (_, i) =>
      fx.note({
        occurredAt: at(new Date(Date.now() - (70 * 24 + i) * 3_600_000)),
        title: `Filler ${i}`,
        text: `${sentences[i % sentences.length]} ${i}`,
      }),
    );
    // A search naming a tag adds what carries it; a tenth of the entries carry one.
    const tags = [tag("Knee exercises"), tag("Short visits"), tag("The pharmacy"), tag("Walks")];
    const links = filler.flatMap((entry, i) =>
      i % 10 ? [] : [recordTag(tags[(i / 10) % tags.length]!.id, entry.id)],
    );
    const device = await open([...filler, ...tags, ...links]);
    // Best of two: a rebuild that read per entry would take seconds at 2,000 entries every time.
    const rebuilds = [await rebuildSearchIndex(), await rebuildSearchIndex()];
    expect(Math.min(...rebuilds.map((r) => r.items))).toBeGreaterThanOrEqual(2000);
    expect(Math.min(...rebuilds.map((r) => r.ms)), JSON.stringify(rebuilds)).toBeLessThan(2000);
    const groupTags = tags.map((t) => ({ id: t.id, name: String(t.row.name) }));
    const plainRead = () =>
      device.db.powersync.getAll(
        `SELECT i.item_id, i.item_type, e.occurred_at FROM search_item i
          LEFT JOIN timeline_entry e ON i.item_type = 'entry' AND e.id = i.item_id
          WHERE i.group_id = ? ORDER BY e.occurred_at DESC`,
        [G],
      );
    const queries = ["knee", "short of breath", '"short of breath"', "walk -cane", "pres", "the"];
    const best: Record<string, number> = { baseline: Infinity };
    // Rounds interleave the baseline with the queries, so a busy moment slows both.
    for (let round = 0; round < 7; round++) {
      best.baseline = Math.min(best.baseline!, await timed(plainRead));
      for (const q of queries) {
        const parsed = parseSearch(q);
        const time = await timed(async () => {
          await searchEntryIds(device.db, G, parsed);
          await searchGroup(device.db, G, parsed, {}, null, null, matchingTagIds(groupTags, parsed));
        });
        best[q] = Math.min(best[q] ?? Infinity, time);
      }
    }
    const slowest = Math.max(...queries.map((q) => best[q]!));
    expect(slowest, JSON.stringify(best)).toBeLessThan(5 * best.baseline!);
  });
});
