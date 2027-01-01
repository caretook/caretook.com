import { postedDay } from "../../../../../test/dayField";
import { renderWithDevice } from "../../../../../test/device";
import type { DeviceRoute } from "../../../../../test/device";
import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { found, waitUntil, fixClock, TEST_NOW } from "../../../../../test/found";
import { fx, TEST_GROUP, TEST_TIME_ZONE, TEST_USER } from "../../../../../test/fixtures";
import { clearUndo } from "~/lib/medications/passUndo";
import { MEDICATION_ROUTES, plain } from "../medications/medicationWorld";
import { PROVIDER_ROUTES } from "../providers/providerWorld";
import * as timeline from "./timelineWithBox";
import { rowWith, TIMELINE_URL } from "./timelineWorld";
import { dayInZone, zonedInstant, addDays, localDate } from "@caretook/data/domain";
import { jot } from "@caretook/data/i18n";
import * as newDose from "./new-dose/route";
import { entryTodoId } from "@caretook/data/schema";
import { runActions } from "~/lib/assistant/quickEntry.sync";
import * as newTodo from "../todos/new/route";

describe("timeline quick entry new items", () => {
  // Quick entry's new medications and providers (B-762): "new med …" and
  // "add provider …" make a card whose Save opens the Add sheet filled in;
  // nothing is written until the sheet saves. Writers only.

  const LISINOPRIL = fx.medication({ name: "Lisinopril", strength: "5 mg", dose: "1 tablet" });
  const RIVERSIDE = fx.provider({ name: "Riverside Dialysis", type: "practice" });

  const ROUTES: DeviceRoute[] = [
    { path: "/app/groups/:groupId/timeline", module: timeline },
    ...MEDICATION_ROUTES,
    ...PROVIDER_ROUTES,
  ];

  const open = (options: Parameters<typeof renderWithDevice>[0] = {}) =>
    renderWithDevice({
      route: ROUTES,
      url: TIMELINE_URL,
      fixtures: [LISINOPRIL, RIVERSIDE, fx.note({ text: "Older note" })],
      ...options,
    });

  const GROUP_URL = `/app/groups/${TEST_GROUP.id}`;
  const box = () => page.getByRole("textbox", { name: "What happened?" });
  const cards = () => [...document.querySelectorAll<HTMLElement>("[data-quick-card]")];
  const cardKinds = () => cards().map((c) => c.dataset.quickCard);
  const saveButton = () =>
    document.querySelector<HTMLButtonElement>("[data-quick-entry] button[type=submit]");
  const type = async (text: string, kinds: string[]) => {
    await userEvent.fill(box(), text);
    await waitUntil(() => cardKinds().join() === kinds.join(), "the cards");
  };
  const field = (form: string, name: string) =>
    document.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
      `[${form}] [name="${name}"]`,
    );
  const valueOf = (form: string, name: string) => () => field(form, name)?.value;

  afterEach(() => clearUndo());

  describe("new medications and providers from quick entry (B-762)", () => {
    test('"new med lisinopril 10 mg tablet": a new-medication card (not the current Lisinopril); Save opens Add a medication filled in, and it saves as the sheet does', async () => {
      const device = await open();
      const LINE = "new med lisinopril 10 mg tablet once daily";
      await type(LINE, ["medication"]);
      const card = cards()[0];
      expect(card?.dataset.quickCard).toBe("medication");
      expect(card?.querySelector("[data-quick-title]")?.textContent).toBe("Lisinopril");
      expect(plain(card?.querySelector("[data-quick-detail]"))).toBe("10 mg · Tablet · once daily");
      expect(card?.querySelector("[data-quick-opens-draft]")).toBeTruthy();
      const before = await device.query("SELECT id FROM medication");

      await userEvent.click(await found(saveButton));
      await expect.poll(() => device.location()).toBe(`${GROUP_URL}/medications/list/new`);
      await expect.poll(valueOf("data-medication-form", "name")).toBe("Lisinopril");
      expect(valueOf("data-medication-form", "strength")()).toBe("10 mg");
      expect(valueOf("data-medication-form", "form")()).toBe("tablet");
      expect(valueOf("data-medication-form", "directions")()).toBe("once daily");
      // Nothing is written until the sheet saves.
      expect(await device.query("SELECT id FROM medication")).toHaveLength(before.length);
      expect(await device.queued()).toEqual([]);

      await userEvent.click(page.getByRole("button", { name: "Add medication" }));
      await expect.poll(() => device.location()).toMatch(/\/medications\/[0-9a-f-]{36}$/);
      const saved = await device.query<{ name: string; strength: string; form: string }>(
        "SELECT name, json_extract(ingredients, '$.lines[0].strength') AS strength, form FROM medication WHERE id <> ?",
        [LISINOPRIL.id],
      );
      expect(saved).toEqual([{ name: "Lisinopril", strength: "10 mg", form: "tablet" }]);
    });

    test('"add contact Dr Kim cardiology 555-0100": Save opens Add a contact filled in; closing it comes back to the timeline, writing nothing; Edit opens it too, and a contact with its address saves as the sheet does', async () => {
      const device = await open();
      await type("add contact Dr Kim cardiology 555-0100 at Riverside", ["provider"]);
      const card = cards()[0];
      expect(card?.querySelector("[data-quick-title]")?.textContent).toBe("Dr Kim");
      expect(card?.querySelector("[data-quick-detail]")?.textContent).toBe(
        "Cardiology · Riverside Dialysis · 555-0100",
      );

      await userEvent.click(await found(saveButton));
      await expect.poll(() => device.location()).toBe(`${GROUP_URL}/contacts/new`);
      await expect.poll(valueOf("data-provider-form", "name")).toBe("Dr Kim");
      expect(valueOf("data-provider-form", "specialty")()).toBe("Cardiology");
      expect(valueOf("data-provider-form", "phoneNumber")()).toBe("555-0100");
      expect(valueOf("data-provider-form", "placeIds")()).toBe(RIVERSIDE.id);

      await userEvent.click(page.getByRole("button", { name: "Cancel" }));
      await expect.poll(() => device.location()).toBe(TIMELINE_URL);
      await expect.element(box()).toHaveValue("");
      expect(await device.query("SELECT id FROM provider WHERE id <> ?", [RIVERSIDE.id])).toEqual([]);
      expect(await device.queued()).toEqual([]);

      // Edit opens the sheet too; a provider with its address saves as the sheet does.
      const LINE2 = "add contact dr kim, heart doctor, (555) 555-0100, 12 Main St, Springfield";
      await type(LINE2, ["provider"]);
      await userEvent.click(page.getByRole("button", { name: `Edit "${LINE2}"` }));
      await expect.poll(() => device.location()).toBe(`${GROUP_URL}/contacts/new`);
      await expect.poll(valueOf("data-provider-form", "address")).toBe("12 Main St, Springfield");
      await userEvent.click(page.getByRole("button", { name: "Add contact" }));
      await expect.poll(() => device.location()).toMatch(/\/contacts\/[0-9a-f-]{36}$/);
      const saved = await device.query<{ name: string; specialty: string; address: string }>(
        "SELECT name, specialty, address FROM provider WHERE id <> ?",
        [RIVERSIDE.id],
      );
      expect(saved).toEqual([
        { name: "Dr Kim", specialty: "Heart doctor", address: "12 Main St, Springfield" },
      ]);
    });

    test("a listed medicine the group lacks is one to add by its name alone, and a name near a listed one says so", async () => {
      const device = await open();
      await type("metformin 500 mg twice a day", ["medication"]);
      expect(plain(cards()[0]?.querySelector("[data-quick-detail]"))).toBe("500 mg · twice a day");
      await type("new med metformn 500 mg", ["medication"]);
      expect(cards()[0]?.querySelector("[data-quick-title]")?.textContent).toBe("Metformn");
      await expect.poll(() => cards()[0]?.textContent).toContain("Did you mean Metformin?");
      await userEvent.click(await found(saveButton));
      await expect.poll(() => device.location()).toBe(`${GROUP_URL}/medications/list/new`);
      await expect.poll(valueOf("data-medication-form", "name")).toBe("Metformn");
    });

    test("the rest of a line saves first, then the sheet opens", async () => {
      const device = await open();
      await type("pain 4; new med amlodipine 5 mg", ["symptom", "medication"]);
      await userEvent.click(await found(saveButton));
      await expect.poll(() => device.location()).toBe(`${GROUP_URL}/medications/list/new`);
      await expect.poll(valueOf("data-medication-form", "name")).toBe("Amlodipine");
      expect(await device.query("SELECT id FROM timeline_entry WHERE kind = 'symptom'")).toHaveLength(1);
    });

    test("viewers get no such card (no box at all)", async () => {
      await open({ role: "viewer" });
      await waitUntil(() => !!rowWith("Older note"), "the timeline");
      expect(document.querySelector("[data-quick-entry]")).toBeNull();
      expect(
        document.querySelector('[data-quick-card="medication"], [data-quick-card="provider"]'),
      ).toBeNull();
    });
  });
});

describe("timeline quick entry repeat dose", () => {
  // A Jot line whose dose is already on its slot writes nothing for it: the box
  // says it was already logged, with no Undo, and a line that also writes
  // something new offers Undo for the new entry only. Offline; all data is fictional.

  const ROUTES: DeviceRoute[] = [
    {
      path: "/app/groups/:groupId/timeline",
      module: timeline,
      children: [{ path: "/app/groups/:groupId/timeline/new/dose", module: newDose }],
    },
  ];

  const DAY = dayInZone(new Date(TEST_NOW), TEST_TIME_ZONE);
  const ALREADY = jot.text.alreadyLogged;

  const open = async () => {
    fixClock(zonedInstant(DAY, "11:00", TEST_TIME_ZONE));
    const metformin = fx.medication({
      name: "Metformin",
      schedule: { type: "scheduled", slots: [{ time: "08:00" }, { time: "10:00" }] },
    });
    const device = await renderWithDevice({ route: ROUTES, url: TIMELINE_URL, fixtures: [metformin] });
    return { device };
  };

  const box = () => page.getByRole("textbox", { name: "What happened?" });
  const cards = () => [...document.querySelectorAll<HTMLElement>("[data-quick-card]")];
  const saveButton = () =>
    document.querySelector<HTMLButtonElement>("[data-quick-entry] button[type=submit]")!;
  const undoLabel = () =>
    document.querySelector("[data-quick-entry] [data-pass-undo-label]")?.textContent ?? "";
  const undoButton = () =>
    document.querySelector<HTMLButtonElement>("[data-quick-entry] [data-pass-undo-button]");
  const status = () => document.querySelector("[data-quick-entry] [data-quick-status]")?.textContent ?? "";

  type Row = { kind: string; deleted_at: string | null };
  const live = async (device: Awaited<ReturnType<typeof open>>["device"]) =>
    (await device.query<Row>("SELECT kind, deleted_at FROM timeline_entry ORDER BY kind"))
      .filter((r) => !r.deleted_at)
      .map((r) => r.kind);

  /** Type a line, wait for `count` cards and an enabled Save, and save it. */
  const saveLine = async (line: string, count: number) => {
    await userEvent.fill(box(), line);
    await waitUntil(
      () => cards().length === count && cards().some((c) => c.textContent?.includes("Metformin")),
      `${count} cards, one for Metformin`,
    );
    await waitUntil(() => !saveButton().disabled, "Save");
    await userEvent.click(saveButton());
  };

  afterEach(() => clearUndo());

  describe("a Jot line repeating a dose already logged", () => {
    test("resets the box and says it was already logged, with no Undo", async () => {
      const { device } = await open();
      await saveLine("gave metformin at 9:50am", 1);
      await expect.poll(undoLabel).toBe("Saved 1 entry");
      expect(await live(device)).toEqual(["dose"]);
      // That line's Undo has run out.
      clearUndo();
      await expect.poll(undoLabel).toBe("");
      // The first save's live queries rerun before the next line: under load its save waits behind them.
      await device.settle();

      await saveLine("gave metformin at 9:50am", 1);
      await expect.poll(status).toBe(ALREADY);
      await expect.element(box()).toHaveValue("");
      expect(undoLabel()).toBe("");
      expect(undoButton()).toBeNull();
      expect(await live(device)).toEqual(["dose"]);
    });

    test("with something new beside it, offers Undo for the new entry only", async () => {
      const { device } = await open();
      await saveLine("gave metformin at 9:50am", 1);
      await expect.poll(undoLabel).toBe("Saved 1 entry");
      clearUndo();
      await expect.poll(undoLabel).toBe("");
      await device.settle();

      await saveLine("gave metformin at 9:50am, bp 120/80", 2);
      await expect.poll(undoLabel).toBe("Saved 1 entry");
      expect(status()).toBe("");
      expect(await live(device)).toEqual(["dose", "vital"]);

      await userEvent.click(await found(undoButton));
      await expect.poll(() => live(device)).toEqual(["dose"]);
    });
  });
});

describe("timeline quick entry repeats", () => {
  // Quick entry makes a repeating todo (B-254), on the test device
  // (offline): the item's line "bins out every monday" previews as "Todo · Due
  // Mon · Repeats weekly on Monday", Save writes one repeating todo, Undo takes
  // it back, and Edit opens the add-todo sheet with the repeat filled in,
  // writing nothing until its own Save. And a todo naming an event writes a link row (B-245).
  // The parser's phrases are rows in quickEntry.test.ts.

  const ROUTES: DeviceRoute[] = [
    { path: "/app/groups/:groupId/timeline", module: timeline },
    { path: "/app/groups/:groupId/todos/new", module: newTodo },
  ];

  const VISIT_ID = "5b0e9d2c-6a41-4f7e-9c3d-2e8f1a7b4c01";
  const VISIT = fx.event({ id: VISIT_ID, title: "Follow-up visit" });

  const open = (options: Parameters<typeof renderWithDevice>[0] = {}) =>
    renderWithDevice({ route: ROUTES, url: TIMELINE_URL, fixtures: [VISIT], ...options });

  const WEEKLY_MONDAY = "FREQ=WEEKLY;INTERVAL=1;BYDAY=MO";
  const today = localDate(new Date(), TEST_TIME_ZONE);
  /** The first Monday from today (the test clock's day is a Wednesday). */
  const monday = [0, 1, 2, 3, 4, 5, 6]
    .map((n) => addDays(today, n))
    .find((d) => new Date(`${d}T12:00:00Z`).getUTCDay() === 1)!;

  const box = () => page.getByRole("textbox", { name: "What happened?" });
  const cards = () => [...document.querySelectorAll<HTMLElement>("[data-quick-card]")];
  const cardKinds = () => cards().map((c) => c.dataset.quickCard);
  const headingOf = (card: HTMLElement | undefined) =>
    card ? document.getElementById(card.getAttribute("aria-labelledby") ?? "") : null;
  const saveButton = () =>
    document.querySelector<HTMLButtonElement>("[data-quick-entry] button[type=submit]");
  const status = () =>
    document.querySelector("[data-quick-entry] [data-pass-undo-label]")?.textContent ||
    (document.querySelector("[data-quick-status]")?.textContent ?? "");
  const type = async (text: string, kinds: string[]) => {
    await userEvent.fill(box(), text);
    await waitUntil(() => cardKinds().join() === kinds.join(), "the cards");
  };

  type TodoDbRow = {
    id: string;
    title: string;
    due_on: string | null;
    repeat_rule: string | null;
    repeat_starts_on: string | null;
    repeat_id: string | null;
    deleted_at: string | null;
  };
  const SELECT_TODOS = "SELECT * FROM todo";

  afterEach(() => clearUndo());

  describe("quick entry makes a repeating todo", () => {
    test("the item's line shows the card; Save makes one repeating todo, and Undo removes it; Edit opens the sheet with the repeat filled in, saving nothing until its Save", async () => {
      const device = await open();
      await expect.element(box()).toBeVisible();
      await type("bins out every monday", ["todo"]);
      const card = cards()[0]!;
      expect(headingOf(card)?.textContent).toBe("Todo · Due Mon · Repeats weekly on Monday");
      expect(card.querySelector("[data-quick-title]")?.textContent).toBe("Bins out");

      await userEvent.click(await found(saveButton));
      await expect.poll(status).toBe("Saved 1 todo");
      const saved = await device.query<TodoDbRow>(SELECT_TODOS);
      expect(saved).toEqual([
        expect.objectContaining({
          title: "Bins out",
          due_on: monday,
          repeat_rule: WEEKLY_MONDAY,
          repeat_starts_on: monday,
          repeat_id: saved[0]?.id,
          deleted_at: null,
        }),
      ]);
      expect((await device.queued()).map((w) => `${w.type} ${w.op}`)).toEqual(["todo PUT"]);

      await userEvent.click(page.getByRole("button", { name: "Undo" }));
      await expect
        .poll(async () => (await device.query<TodoDbRow>(SELECT_TODOS))[0]?.deleted_at)
        .toBeTruthy();
      expect(await device.query<TodoDbRow>(SELECT_TODOS)).toHaveLength(1);
      await expect.element(box()).toHaveValue("");

      // Edit opens the sheet with the repeat filled in, and saves nothing until its Save.
      const queuedBefore = (await device.queued()).length;
      await type("bins out every monday", ["todo"]);
      await userEvent.click(page.getByRole("button", { name: 'Edit "bins out every monday"' }));
      const dialog = page.getByRole("dialog", { name: "Add a todo" });
      await expect.element(dialog).toBeVisible();
      await expect.element(dialog.getByRole("textbox", { name: "Todo" })).toHaveValue("Bins out");
      expect(postedDay("dueOn")).toBe(monday);
      await expect
        .element(dialog.getByRole("button", { name: "Repeat: Repeats weekly on Monday" }))
        .toBeInTheDocument();
      expect(await device.query(SELECT_TODOS)).toHaveLength(1);
      expect(await device.queued()).toHaveLength(queuedBefore);

      await userEvent.click(dialog.getByRole("button", { name: "Add todo" }));
      await expect.poll(async () => (await device.query<TodoDbRow>(SELECT_TODOS)).length).toBe(2);
      const fromSheet = (await device.query<TodoDbRow>(SELECT_TODOS)).find((t) => !t.deleted_at);
      expect(fromSheet).toMatchObject({
        title: "Bins out",
        due_on: monday,
        repeat_rule: WEEKLY_MONDAY,
        repeat_starts_on: monday,
        repeat_id: fromSheet?.id,
      });
    });
  });

  describe("a todo naming an entry (planner-3)", () => {
    test("the runner writes a link row, in the batch's one write; an entry that's gone is refused, writing nothing", async () => {
      const device = await open();
      const gone = await runActions(device.db, TEST_GROUP.id, [
        { type: "addTodo", title: "Book a ride", eventId: crypto.randomUUID() },
      ]);
      expect(gone).toMatchObject({ ok: false, index: 0, issues: [{ path: "eventId" }] });
      expect(await device.query(SELECT_TODOS)).toEqual([]);
      expect(await device.queued()).toEqual([]);

      const result = await runActions(device.db, TEST_GROUP.id, [
        { type: "addTodo", title: "Book a ride", eventId: VISIT_ID },
      ]);
      if (!result.ok) throw new Error(result.error);
      const [todoId] = result.byAction[0]!;
      expect(await device.query<TodoDbRow>(SELECT_TODOS)).toEqual([
        expect.objectContaining({ id: todoId, title: "Book a ride" }),
      ]);
      expect(await device.query("SELECT id, entry_id, todo_id, created_by FROM timeline_entry_todo")).toEqual(
        [
          {
            id: entryTodoId(VISIT_ID, todoId ?? ""),
            entry_id: VISIT_ID,
            todo_id: todoId,
            created_by: TEST_USER.id,
          },
        ],
      );
      const queued = await device.queued();
      expect(queued.map((w) => `${w.type} ${w.op}`)).toEqual(["todo PUT", "timeline_entry_todo PUT"]);
    });
  });
});
