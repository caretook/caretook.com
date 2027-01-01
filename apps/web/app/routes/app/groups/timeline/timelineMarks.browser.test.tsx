import { describe, expect, test, afterEach, beforeEach } from "vitest";
import { PAGE_SIZE } from "~/lib/core/paging";
import {
  fx,
  TEST_GROUP,
  recipientDocument,
  at,
  TEST_USER,
  entryTodo,
  todo,
} from "../../../../../test/fixtures";
import type { Fixtures, GroupRole } from "../../../../../test/fixtures";
import { waitUntil, found } from "../../../../../test/found";
import { PREVIEWS_SQL, recordReads } from "../../../../../test/reads";
import {
  openTimeline,
  rows,
  chooseEasyMode,
  openOf,
  rowWith,
  SAM,
  TIMELINE_URL,
  setView,
  chooseAuthorAvatars,
} from "./timelineWorld";
import { plain } from "../medications/medicationWorld";
import { renderWithDevice } from "../../../../../test/device";
import type { DeviceRoute } from "../../../../../test/device";
import { userEvent, page } from "vitest/browser";
import * as editSheet from "./edit/route";
import * as filesSheet from "./files/route";
import * as passSheet from "./pass/route";
import * as timeline from "./route";
import { GROUP_STORAGE_LIMIT } from "@caretook/data/domain";
import { entryKind } from "@caretook/data/labels/timeline";
import { profilePages, timelineForms } from "@caretook/data/i18n";
import { forgetDeviceFiles, markRefused, wait, waiting } from "~/lib/documents/deviceFiles";
import { apiCalls } from "../../../../../test/api";
import { documentHandlers, documentRows, newDocumentStore, sealDocument } from "../profile/documentsWorld";

describe("timeline documents", () => {
  // The timeline reads only the documents of the entries it shows (B-313):
  // its previews' query covers the window's entries, never the group's every
  // note document, and every shown note still has its preview.

  /** A row shows `text` as a paragraph of its own (not as part of a longer one). */
  const shows = (text: string) =>
    rows().some((li) => [...li.querySelectorAll("p")].some((p) => p.textContent?.trim() === text));

  describe("the timeline's note previews", () => {
    test("read only the window's documents; every shown note keeps its preview", async () => {
      const reads = recordReads(PREVIEWS_SQL);
      const device = await openTimeline();
      await waitUntil(() => rows().length > 0, "the timeline");

      // The window: the newest page and one more (the history's own order).
      const windowIds = (
        await device.query<{ id: string }>(
          `SELECT id FROM timeline_entry WHERE group_id = ? AND deleted_at IS NULL
         ORDER BY occurred_at DESC, id DESC LIMIT ?`,
          [TEST_GROUP.id, PAGE_SIZE + 1],
        )
      ).map((r) => r.id);
      const notes = await device.query<{ id: string; text: string }>(
        `SELECT d.id, d.text FROM note_document d JOIN timeline_entry e ON e.id = d.id
       WHERE d.group_id = ? AND e.kind = 'note'`,
        [TEST_GROUP.id],
      );
      const outside = notes.filter((d) => !windowIds.includes(d.id));
      const inside = notes.filter((d) => windowIds.slice(0, PAGE_SIZE).includes(d.id));
      // The world has notes past the first page, and on it.
      expect(outside.length).toBeGreaterThan(0);
      expect(inside.length).toBeGreaterThan(0);

      // Another member edits a note further down: it arrives, but isn't read.
      const far = outside[0]!.id;
      await device.sync([fx.document({ ownerId: far, text: "Changed further down" })]);
      await device.settle();

      // The loader's read and the live query's answers.
      expect(reads.length).toBeGreaterThanOrEqual(2);
      for (const read of reads) {
        expect(read.params).toContain(PAGE_SIZE + 1);
        expect(read.params).toContain(TEST_GROUP.id);
        expect(read.ids.every((id) => windowIds.includes(id))).toBe(true);
        expect(read.ids).not.toContain(far);
      }
      const last = reads[reads.length - 1]?.ids ?? [];
      expect(last).toEqual(expect.arrayContaining(inside.map((d) => d.id)));
      // Every shown note's preview is up.
      for (const note of inside) expect(shows(note.text), note.text).toBe(true);
    });
  });
});

describe("timeline files mark", () => {
  // The files mark: a symptom, vital or dose with files says how many on its row (a round's dose in
  // the round's list and its sheet), live, and the
  // mark opens their list for everyone, while the rest of a writer's row still
  // opens the edit sheet. PDFs' rows only: their list shows an icon, no bytes.

  const T = "/app/groups/:groupId/timeline";
  const ROUTES: DeviceRoute[] = [
    {
      path: T,
      module: timeline,
      children: [
        { path: `${T}/:entryId/files`, module: filesSheet },
        { path: `${T}/:entryId/edit`, module: editSheet },
        { path: `${T}/pass/:passLogId/edit`, module: passSheet },
      ],
    },
  ];

  const RASH = fx.symptom({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2fb051", name: "Rash on the arm" });
  const BRUISE = fx.symptom({ name: "Bruise on the leg" });
  const HEADACHE = fx.symptom({ name: "Headache" });
  const NOTE = fx.note({ text: "Slept well" });

  const file = (id: string, entryId: string, deletedAt: string | null = null) =>
    recipientDocument({
      id,
      kind: "entry",
      entryId,
      name: "Clinic leaflet",
      mime: "application/pdf",
      previewKey: null,
      previewBytes: null,
      deletedAt,
    });
  const BRUISE_FILE = "6c1d5f20-9b32-4d8f-8e22-1b2c3d4e5f83";

  const open = (role: GroupRole, query = "") =>
    renderWithDevice({
      route: ROUTES,
      url: `${TIMELINE_URL}${query}`,
      role,
      fixtures: [
        SAM,
        RASH,
        BRUISE,
        HEADACHE,
        NOTE,
        file("6c1d5f20-9b32-4d8f-8e22-1b2c3d4e5f81", RASH.id),
        file("6c1d5f20-9b32-4d8f-8e22-1b2c3d4e5f82", RASH.id),
        file(BRUISE_FILE, BRUISE.id),
        file("6c1d5f20-9b32-4d8f-8e22-1b2c3d4e5f84", NOTE.id),
      ],
    });

  // A vital, and two doses in one round.
  const ZINC = fx.medication({ name: "Zinc", strength: "50 mg" });
  const IRON = fx.medication({ name: "Iron", strength: "65 mg" });
  const PULSE = fx.vital({ readings: [{ type: "heartRate", value: 72 }] });
  const PASS_LOG = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2fb0a1";
  const roundDose = (medicationId: string) =>
    fx.dose({
      medicationId,
      details: JSON.stringify({ medicationId, status: "given", amount: "1 tablet", passLogId: PASS_LOG }),
    });
  const [ROUND_ZINC, ROUND_IRON] = [roundDose(ZINC.id), roundDose(IRON.id)];
  const two = (entryId: string) => [file(crypto.randomUUID(), entryId), file(crypto.randomUUID(), entryId)];
  const openOn = (role: GroupRole, fixtures: Fixtures) =>
    renderWithDevice({ route: ROUTES, url: TIMELINE_URL, role, fixtures: [SAM, ZINC, IRON, fixtures] });
  const sheetTitle = () => document.querySelector('[data-sheet="panel"] h2');

  const markOf = (text: string) => rowWith(text)?.querySelector<HTMLElement>("[data-files-mark]") ?? null;
  const countOf = (text: string) => markOf(text)?.dataset.filesMark;
  const listed = () => document.querySelectorAll('[data-sheet="panel"] [data-document]').length;

  describe("the files mark", () => {
    test("counts a symptom's files, says nothing on one with none or on a note, and drops a removed file", async () => {
      const device = await open("owner");
      expect((await found(() => markOf("Rash on the arm"))).textContent).toContain("2");
      expect(countOf("Bruise on the leg")).toBe("1");
      await found(() => rowWith("Headache"));
      expect(markOf("Headache")).toBeNull();
      await found(() => rowWith("Slept well"));
      expect(markOf("Slept well")).toBeNull();

      // Removed on another device, the timeline open: its symptom has none left.
      await device.sync(file(BRUISE_FILE, BRUISE.id, "2027-06-09T18:00:00.000Z"));
      await waitUntil(
        () => rowWith("Bruise on the leg") && !markOf("Bruise on the leg"),
        "the bruise's mark gone",
      );
      expect(countOf("Rash on the arm")).toBe("2");
    });

    test("a paper's row is headed, shows its summary and counts its files, the count no link of its own", async () => {
      const summary = "Home after two nights. Start the water pill tomorrow.";
      const TITLED = fx.paperwork({ title: "Discharge papers", summary });
      const UNTITLED = fx.paperwork();
      await openOn("viewer", [TITLED, UNTITLED, two(TITLED.id)]);
      const mark = await found(() => markOf("Discharge papers"));
      expect(mark.dataset.filesMark).toBe("2");
      // Its files are on its page, which the row opens.
      expect(mark.closest("a")).toBeNull();
      expect(rowWith("Discharge papers")?.textContent).toContain(summary);
      // An untitled paper with no summary and no file still says what it is.
      const bare = await found(() =>
        rows().find((li) =>
          [...li.querySelectorAll("p")].some((p) => p.textContent?.trim() === entryKind.paperwork),
        ),
      );
      expect(bare.querySelector("[data-files-mark]")).toBeNull();
    });

    test("easy mode: a tap opens the list, with as many files as it says", async () => {
      chooseEasyMode();
      const device = await open("owner");
      const mark = await found(() => markOf("Rash on the arm"));
      expect(!!mark.closest("[data-easy-list]")).toBe(true);
      await userEvent.click(mark);
      await expect.poll(device.location).toBe(`${TIMELINE_URL}/${RASH.id}/files`);
      await expect.poll(listed).toBe(2);
    });

    test("a writer: the mark opens the list over the filtered timeline, the rest of the row the edit sheet", async () => {
      const device = await open("owner", "?kind=symptom");
      await userEvent.click(await found(() => markOf("Rash on the arm")));
      await expect.poll(device.location).toBe(`${TIMELINE_URL}/${RASH.id}/files?kind=symptom`);
      await expect.poll(listed).toBe(2);
      await userEvent.keyboard("{Escape}");
      await expect.poll(device.location).toBe(`${TIMELINE_URL}?kind=symptom`);
      await userEvent.click(await found(() => openOf(rowWith("Rash on the arm")!)));
      await expect.poll(device.location).toBe(`${TIMELINE_URL}/${RASH.id}/edit?kind=symptom`);
    });

    test("a vital's row says how many, and a viewer opens their list, named as the row is", async () => {
      const name = "72 bpm";
      const device = await openOn("viewer", [PULSE, two(PULSE.id)]);
      const mark = await found(() => markOf(name));
      expect(mark.textContent).toContain("2");
      await userEvent.click(mark);
      await expect.poll(device.location).toBe(`${TIMELINE_URL}/${PULSE.id}/files`);
      await expect.poll(listed).toBe(2);
      expect(plain(sheetTitle())).toContain(name);
    });

    test("a round's opened list marks the dose that has files, and opens them", async () => {
      const device = await openOn("viewer", [ROUND_ZINC, ROUND_IRON, two(ROUND_IRON.id)]);
      await userEvent.click(await found(() => document.querySelector("[data-pass-log-toggle]")));
      const inDose = (id: string) =>
        document.querySelector<HTMLElement>(`[data-dose="${id}"] [data-files-mark]`);
      const mark = await found(() => inDose(ROUND_IRON.id));
      expect(inDose(ROUND_ZINC.id)).toBeNull();
      await userEvent.click(mark);
      await expect.poll(device.location).toBe(`${TIMELINE_URL}/${ROUND_IRON.id}/files`);
      await expect.poll(listed).toBe(2);
    });

    test("a round's sheet leads to each dose's files, asking first once something is typed", async () => {
      const device = await openOn("owner", [ROUND_ZINC, ROUND_IRON, two(ROUND_IRON.id)]);
      const passUrl = `${TIMELINE_URL}/pass/${PASS_LOG}/edit`;
      await userEvent.click(await found(() => document.querySelector(`main a[href="${passUrl}"]`)), {
        force: true,
      });
      const link = (id: string) =>
        document.querySelector<HTMLElement>(`[data-pass-dose="${id}"] [data-files-mark]`);
      await expect.poll(() => link(ROUND_IRON.id)?.dataset.filesMark).toBe("2");
      await userEvent.click(await found(() => link(ROUND_ZINC.id)));
      await expect.poll(device.location).toBe(`${TIMELINE_URL}/${ROUND_ZINC.id}/files`);
      await found(() => document.querySelector('[data-sheet="panel"] [data-add-document]'));
      await userEvent.keyboard("{Escape}");
      await expect.poll(device.location).toBe(passUrl);

      const amount = `[data-pass-dose="${ROUND_ZINC.id}"] input[name^=amount]`;
      await userEvent.fill(await found(() => document.querySelector<HTMLInputElement>(amount)), "2 tablets");
      await userEvent.click(await found(() => link(ROUND_ZINC.id)));
      await expect.element(page.getByRole("heading", { name: "Discard changes?" })).toBeVisible();
      expect(device.location()).toBe(passUrl);
    });
  });
});

describe("timeline refused files", () => {
  // A symptom's file the server refused shows on the symptom's row, read from
  // this device's outbox: its name and why, Retry for whoever may change the
  // symptom, and Remove (Undo in its toast) for whoever holds it. Fictional
  // names and stand-in bytes only, on the stand-in server and store.

  const text = profilePages.text.documents.waiting;
  const RETRY = timelineForms.text.actions.retryFile;
  const RASH = fx.symptom({ name: "Fictional rash", occurredAt: at() });
  const ITCH = fx.symptom({ name: "Fictional itch", occurredAt: at() });
  const NOTE = fx.note({ title: "Fictional clinic visit", text: "Swelling went down.", occurredAt: at() });

  let online = true;
  beforeEach(async () => {
    online = true;
    Object.defineProperty(navigator, "onLine", { configurable: true, get: () => online });
    await forgetDeviceFiles();
  });
  afterEach(async () => {
    delete (navigator as { onLine?: boolean }).onLine;
    await forgetDeviceFiles();
  });

  /** Put a photo on `entryId` in this device's outbox, refused with `code` when given; its id. */
  const waitingPhoto = async (entryId: string, name: string, code?: string) => {
    const id = crypto.randomUUID();
    await wait({
      userId: TEST_USER.id,
      id,
      groupId: TEST_GROUP.id,
      mime: "image/jpeg",
      target: { entryId },
      name,
      file: new Uint8Array(64),
      preview: null,
      fileKey: new Uint8Array(32),
    });
    if (code) await markRefused(TEST_USER.id, id, code);
    return id;
  };

  /** The timeline as `role`, the group's storage full until `makeRoom()`; `holdBegin` keeps `begin` waiting until released. */
  const open = async (role: GroupRole = "owner") => {
    const store = newDocumentStore();
    const archive = await sealDocument(store, { kind: "other", name: "Fictional archive" });
    const full = { ...archive, fileBytes: GROUP_STORAGE_LIMIT };
    store.documents.push(full);
    const calls = apiCalls();
    let push = async () => {};
    let held: Promise<void> | null = null;
    const handlers = documentHandlers(store, role, () => push());
    const device = await openTimeline({
      role,
      fixtures: [RASH, ITCH, NOTE],
      api: calls.record({
        ...handlers,
        "documents.begin": async (input: unknown) => {
          await held;
          return handlers["documents.begin"](input);
        },
      }),
    });
    push = () => device.sync(documentRows(store, role));
    const holdBegin = () => {
      let release = () => {};
      held = new Promise<void>((resolve) => (release = resolve));
      return () => {
        held = null;
        release();
      };
    };
    return { device, store, calls, holdBegin, makeRoom: () => (full.deletedAt = "2027-06-09T12:00:00.000Z") };
  };

  const rashRow = () => rowWith("Fictional rash") ?? null;
  const notices = () => [...(rashRow()?.querySelectorAll<HTMLElement>("[data-refused-file]") ?? [])];
  const button = (label: string) =>
    [...(notices()[0]?.querySelectorAll("button") ?? [])].find((b) => b.textContent === label) ?? null;
  const said = (name: string, reason: keyof typeof text.refused) => `${name}: ${text.refused[reason]}`;

  describe("a symptom's file the server refused, on its row", () => {
    test("named with why after the timeline opens; Retry while full stays busy then says why again, focus left elsewhere staying there; with room it uploads that one", async () => {
      const id = await waitingPhoto(RASH.id, "rash.jpg", "documentService:groupFull");
      const itch = await waitingPhoto(ITCH.id, "itch.jpg", "documentService:groupFull");
      const { device, store, calls, holdBegin, makeRoom } = await open();
      await expect
        .poll(() => notices().map((n) => n.querySelector("p")?.textContent))
        .toEqual([said("rash.jpg", "groupFull")]);

      const release = holdBegin();
      const retry = await found(() => button(RETRY));
      await userEvent.click(retry);
      await expect.poll(() => retry.getAttribute("aria-busy")).toBe("true");
      // Busy, the notice stays and still says why.
      expect(notices()[0]?.querySelector("p")?.textContent).toBe(said("rash.jpg", "groupFull"));
      release();
      await expect.poll(() => retry.getAttribute("aria-busy")).toBeNull();
      expect(notices()[0]?.querySelector("p")?.textContent).toBe(said("rash.jpg", "groupFull"));
      await expect.poll(() => document.activeElement).toBe(button(RETRY));
      // Focus moved off it stays off through another file's change.
      button(RETRY)?.blur();
      await markRefused(TEST_USER.id, itch, "documentService:notAllowed");
      await expect
        .poll(() => rowWith("Fictional itch")?.querySelector("[data-refused-file] p")?.textContent)
        .toBe(said("itch.jpg", "notAllowed"));
      expect(document.activeElement).toBe(document.body);

      makeRoom();
      await userEvent.click(await found(() => button(RETRY)));
      await expect.poll(notices).toEqual([]);
      await expect.poll(() => document.activeElement).toBe(rashRow()?.querySelector("[data-entry-open]"));
      await device.settle();
      const symptoms = await device.query<{ id: string }>(
        "SELECT id FROM timeline_entry WHERE kind = 'symptom'",
      );
      expect(symptoms.map((s) => s.id).sort()).toEqual([RASH.id, ITCH.id].sort());
      expect(store.documents.filter((d) => !d.deletedAt).map((d) => [d.id, d.entryId, d.state])).toEqual([
        [id, RASH.id, "ready"],
      ]);
      expect(calls.of("documents.begin").map((input) => (input as { id: string }).id)).toEqual([id, id]);
    });

    test("Remove clears the notice and the waiting file; Undo brings both back", async () => {
      await waitingPhoto(RASH.id, "rash.jpg", "documentService:groupFull");
      await open();
      await userEvent.click(await found(() => button(text.remove)));
      await expect.poll(notices).toEqual([]);
      expect(await waiting(TEST_USER.id)).toEqual([]);

      const label = profilePages.text.undo.documentRemoved.replace("{{name}}", "rash.jpg");
      await userEvent.click(
        page.getByRole("alertdialog", { name: label }).getByRole("button", { name: "Undo" }),
      );
      await expect.poll(() => notices().length).toBe(1);
      expect((await waiting(TEST_USER.id)).map((f) => [f.name, f.refused])).toEqual([
        ["rash.jpg", "documentService:groupFull"],
      ]);
    });

    test("a viewer holding it sees why and Remove, no Retry; after Remove, focus is on the row, not its filter link", async () => {
      await waitingPhoto(RASH.id, "rash.jpg", "documentService:notAllowed");
      await open("viewer");
      await expect
        .poll(() => notices()[0]?.querySelector("p")?.textContent)
        .toBe(said("rash.jpg", "notAllowed"));
      expect(button(RETRY)).toBeNull();
      expect(rashRow()?.querySelector("[data-entry-open]")).toBeNull();

      button(text.remove)?.focus();
      await userEvent.keyboard("{Enter}");
      await expect.poll(notices).toEqual([]);
      await expect.poll(() => document.activeElement).toBe(rashRow());
      rashRow()?.blur();
      expect(rashRow()?.hasAttribute("tabindex")).toBe(false);
    });

    test("a file still waiting, one on another symptom and one on a note show nothing on this row", async () => {
      await waitingPhoto(RASH.id, "waiting.jpg");
      await waitingPhoto(ITCH.id, "itch.jpg", "documentService:groupFull");
      await waitingPhoto(NOTE.id, "visit.jpg", "documentService:groupFull");
      await open();
      const itch = await found(() =>
        rowWith("Fictional itch")?.querySelector<HTMLElement>("[data-refused-file]"),
      );
      expect(itch.querySelector("p")?.textContent).toBe(said("itch.jpg", "groupFull"));
      expect(notices()).toEqual([]);
      expect(rowWith("Fictional clinic visit")?.querySelector("[data-refused-file]")).toBeNull();
    });
  });
});

describe("timeline todo mark", () => {
  // The open-todo mark: a note or event linking open todos says
  // "1 todo" or "2 todos" on its row and card, as text, from one live group
  // query. A ticked todo stops counting; easy mode shows no mark.

  const minutesAgo = (m: number) => at(new Date(Date.now() - m * 60_000));
  const NOTE = fx.note({ occurredAt: minutesAgo(5), text: "Pharmacy said the refill is late" });
  const EVENT = fx.event({ occurredAt: minutesAgo(30), title: "Eye exam" });
  const PLAIN = fx.note({ occurredAt: minutesAgo(45), text: "Quiet afternoon" });
  const SYMPTOM = fx.symptom({ occurredAt: minutesAgo(50), name: "Sore knee" });
  const CALL_FIELDS = { id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7a01", title: "Call the pharmacy" };
  const DROPS_FIELDS = { id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7a02", title: "Buy eye drops" };
  const CALL = todo(CALL_FIELDS);
  const PICKUP = todo({ title: "Pick up the refill" });
  const DROPS = todo(DROPS_FIELDS);
  const DONE = todo({ title: "Book the exam", doneAt: minutesAgo(60), doneBy: TEST_USER.id });
  const fixtures = [
    NOTE,
    EVENT,
    PLAIN,
    SYMPTOM,
    CALL,
    PICKUP,
    DROPS,
    DONE,
    entryTodo(NOTE.id, CALL.id),
    entryTodo(NOTE.id, PICKUP.id),
    entryTodo(EVENT.id, DROPS.id),
    entryTodo(EVENT.id, DONE.id),
    // No kind check in the table: a symptom's link shows nothing.
    entryTodo(SYMPTOM.id, CALL.id),
  ];

  const markOf = (text: string) => rowWith(text)?.querySelector<HTMLElement>("[data-open-todos]") ?? null;

  describe("the open-todo mark", () => {
    test("rows and cards: on a note and an event with open todos, as text; not on others; gone once ticked", async () => {
      const device = await openTimeline({ fixtures });
      await waitUntil(() => rows().length === 4, "four rows");
      await waitUntil(() => !!markOf("Pharmacy said"), "the note's mark");
      expect(markOf("Pharmacy said")?.textContent).toBe("2 todos");
      // The done todo doesn't count.
      expect(markOf("Eye exam")?.textContent).toBe("1 todo");
      expect(markOf("Quiet afternoon")).toBeNull();
      expect(markOf("Sore knee")).toBeNull();
      // Text, not an icon's label: the icon is hidden from screen readers.
      expect(markOf("Eye exam")?.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");

      // Cards carry the mark too.
      await setView("Full");
      await waitUntil(() => markOf("Eye exam")?.textContent === "1 todo", "the card's mark");
      expect(markOf("Pharmacy said")?.textContent).toBe("2 todos");

      // Ticked on another device: the event's mark goes, the note's counts down.
      await device.sync(todo({ ...DROPS_FIELDS, doneAt: minutesAgo(1), doneBy: TEST_USER.id }));
      await device.settle();
      await waitUntil(() => !markOf("Eye exam"), "the event's mark gone");
      await device.sync(todo({ ...CALL_FIELDS, doneAt: minutesAgo(1), doneBy: TEST_USER.id }));
      await device.settle();
      await waitUntil(() => markOf("Pharmacy said")?.textContent === "1 todo", "the note's mark at 1");
    });

    test("easy mode: no mark", async () => {
      chooseEasyMode();
      await openTimeline({ fixtures });
      await waitUntil(() => !!document.querySelector("[data-easy-list]"), "the easy view");
      await waitUntil(() => !!rowWith("Eye exam"), "the event's row");
      expect(document.querySelector("[data-open-todos]")).toBeNull();
    });
  });
});

describe("timeline via", () => {
  // The "via" tag (connectors): an entry a member added through their own AI
  // assistant says so on its row and its card ("via Claude", `data-via`), and
  // an entry without one has none. The server sets `via`; the device only shows it.

  const minutesAgo = (m: number) => at(new Date(Date.now() - m * 60_000));
  const VIA_NOTE = fx.note({ occurredAt: minutesAgo(5), text: "Walked to the mailbox", via: "Claude" });
  const VIA_VITAL = fx.vital({
    occurredAt: minutesAgo(8),
    createdBy: SAM.id,
    readings: [{ type: "heartRate", value: 71 }],
    via: "Claude",
  });
  const PLAIN = fx.symptom({ occurredAt: minutesAgo(12), name: "Sore knee" });
  const fixtures = [SAM, VIA_NOTE, VIA_VITAL, PLAIN];

  const tagOf = (text: string) => rowWith(text)?.querySelector<HTMLElement>("[data-via]") ?? null;

  // The rows' author avatars on (unset, they're off): these tests read them.
  beforeEach(() => chooseAuthorAvatars());

  describe("the via tag", () => {
    test("rows: on entries added through an assistant, and not on others; cards: under the text as on rows, and not on others", async () => {
      await openTimeline({ fixtures });
      await waitUntil(() => rows().length === 3, "three rows");
      expect(tagOf("Walked to the mailbox")?.textContent).toBe("via Claude");
      expect(tagOf("Walked to the mailbox")?.dataset.via).toBe("Claude");
      expect(tagOf("71")?.textContent).toBe("via Claude");
      expect(tagOf("Sore knee")).toBeNull();
      // Still the member's entry: the author chip is unchanged.
      expect(rowWith("71")?.querySelector("a[data-author]")?.getAttribute("data-author")).toBe(SAM.id);

      await setView("Full");
      await waitUntil(() => !!tagOf("Walked to the mailbox"), "the card's tag");
      const card = rowWith("Walked to the mailbox")!;
      expect(card.querySelector("[data-via]")?.textContent).toBe("via Claude");
      // Under the text, as on rows (B-1015); the author is the avatar at the bottom right.
      expect(card.querySelector("[data-entry-aside] [data-via]")).toBeNull();
      expect(card.querySelector("[data-row-footer] a[data-author]")).not.toBeNull();
      expect(tagOf("Sore knee")).toBeNull();
    });
  });
});
