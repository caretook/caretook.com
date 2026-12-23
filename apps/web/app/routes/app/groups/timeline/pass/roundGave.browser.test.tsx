import type { DeviceRoute } from "../../../../../../test/device";
import type { Fixtures, GroupRole } from "../../../../../../test/fixtures";

import { entryMembers as words, listWords } from "@caretook/data/i18n";
import { entryMemberId } from "@caretook/data/schema";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { replaceMembers } from "~/lib/timeline/entryMembers.sync";
import { updateDoses } from "~/lib/medications/passLogs.sync";
import { openDevice, renderWithDevice } from "../../../../../../test/device";
import { at, entryMember, fx, hoursAgo, newId, TEST_USER } from "../../../../../../test/fixtures";
import { found, waitUntil } from "../../../../../../test/found";
import * as timeline from "../route";
import { TIMELINE_URL } from "../timelineWorld";
import * as passSheet from "./route";

// Who gave a round, in the pass sheet (`RoundGave`): one Gave over the given
// doses. Three doses, two given and one skipped. The device is offline
// throughout, so every write is the offline one. Every name is made up. The
// writer's tests read only the database, so they open it with no screen.

const ROUTES: DeviceRoute[] = [
  {
    path: "/app/groups/:groupId/timeline",
    module: timeline,
    children: [{ path: "/app/groups/:groupId/timeline/pass/:passLogId/edit", module: passSheet }],
  },
];
const ROSA = fx.user({ id: "5d0b7e31-6a1c-4c2e-9f04-1b8e3d7a2c51", name: "Rosa Delgado" });
const IVO = fx.user({ id: "5d0b7e31-6a1c-4c2e-9f04-1b8e3d7a2c52", name: "Ivo Marsh" });
const MEMBERS = [ROSA, fx.member({ userId: ROSA.id }), IVO, fx.member({ userId: IVO.id })];
const LOG = newId();
const round = (name: string, status: "given" | "skipped" | "refused") => {
  const medication = fx.medication({ name, strength: "5 mg", dose: "1 tablet" });
  const details = { medicationId: medication.id, status, amount: "1 tablet", passLogId: LOG };
  const occurredAt = at(new Date(Date.now() - 3 * 60_000));
  const dose = fx.dose({
    medicationId: medication.id,
    status,
    occurredAt,
    details: JSON.stringify(details),
  });
  return { medication, dose };
};
const A = round("Alba", "given");
const B = round("Brio", "given");
const C = round("Cora", "skipped");
const doses = (...rounds: ReturnType<typeof round>[]) => rounds.flatMap((r) => [r.medication, r.dose]);
const ROUND = doses(A, B, C);
const gave = (of: typeof A, person: { userId: string } | { name: string }) =>
  entryMember(of.dose.id, "gave", person);

const open = (fixtures: Fixtures = [], options: { role?: GroupRole; round?: Fixtures } = {}) =>
  renderWithDevice({
    route: ROUTES,
    url: `${TIMELINE_URL}/pass/${LOG}/edit`,
    ...(options.role && { role: options.role }),
    fixtures: [MEMBERS, options.round ?? ROUND, fixtures],
  });
/** A device with or without the sheet: what the database reads need. */
type Device = Pick<Awaited<ReturnType<typeof open>>, "db" | "query">;

const { person, remove } = words.text;
const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => values[key] ?? "");
const YOU = fill(person.you, { name: TEST_USER.name });

const SHEET = () => document.querySelector<HTMLElement>("[role=dialog]");
const FORM = () => SHEET()?.querySelector<HTMLFormElement>("[data-pass-log-form]") ?? null;
const REGION = () => SHEET()?.querySelector<HTMLElement>("[data-round-gave]") ?? null;
const CHANGE = () => REGION()?.querySelector<HTMLButtonElement>("[data-change-person]") ?? null;
const RESET = () => REGION()?.querySelector<HTMLButtonElement>("[data-reset-person]") ?? null;
const PICKER = () => REGION()?.querySelector("[data-person-picker=gave]") ?? null;
/** The round's people, sorted: the doses share a time, so their order is their names'. */
const people = () =>
  [...(REGION()?.querySelectorAll<HTMLElement>("li") ?? [])]
    .map((li) => {
      const copy = li.cloneNode(true) as HTMLElement;
      copy.querySelectorAll("[aria-hidden]").forEach((el) => el.remove());
      return copy.textContent.trim();
    })
    .sort();
const shows = (...names: string[]) => expect.poll(people).toEqual([...names].sort());
/** A choice by its name, whatever is said of them after it. */
const option = (name: string) => page.getByRole("option", { name: new RegExp(`^${name}`) });
const openPicker = async () => {
  await userEvent.click(await found(CHANGE));
  await waitUntil(() => document.activeElement?.matches("[data-person-picker] input") ?? false, "the picker");
};
const pick = async (typed: string, name: string) => {
  await openPicker();
  await userEvent.keyboard(typed);
  await userEvent.click(option(name));
};
const reset = async () => userEvent.click(await found(RESET));
const DIALOG = () => REGION()?.querySelector<HTMLDialogElement>("dialog[open]") ?? null;
/** Answers the question, which names exactly these people. */
const answer = async (button: string, ...names: string[]) => {
  const dialog = await found(DIALOG);
  const title = fill(remove.confirmTitle, { name: listWords(names), role: words.text.roles.gave });
  expect(dialog.textContent).toContain(title);
  await userEvent.click(
    await found(() => [...dialog.querySelectorAll("button")].find((b) => b.textContent?.trim() === button)),
  );
  await expect.poll(DIALOG).toBeNull();
};
const TOAST = (...names: string[]) =>
  page.getByRole("alertdialog", { name: fill(remove.removed, { name: listWords(names) }) });
const undo = (...names: string[]) => userEvent.click(TOAST(...names).getByRole("button", { name: "Undo" }));
/** Every stored Gave: its dose, and who. */
const stored = async (device: Device) =>
  (
    await device.query<{ entry_id: string; user_id: string | null; name: string | null }>(
      "SELECT entry_id, user_id, name FROM timeline_entry_member WHERE role = 'gave'",
    )
  )
    .map((r) => `${r.entry_id} ${r.user_id ?? r.name}`)
    .sort();
const holds = (device: Device, ...want: [typeof A, string][]) =>
  expect.poll(() => stored(device)).toEqual(want.map(([of, who]) => `${of.dose.id} ${who}`).sort());
const crudOf = async (device: Device) => (await device.db.powersync.getCrudBatch(100))?.crud ?? [];
/** What's queued: the ops, and how many transactions they are. */
const writes = async (device: Device) => {
  const crud = await crudOf(device);
  return { ops: crud.map((c) => c.op), transactions: new Set(crud.map((c) => c.transactionId)).size };
};

describe("Change", () => {
  test("reads the logger, with no Reset; sets both given doses, not the skipped one, in one transaction", async () => {
    const device = await open();
    await shows(YOU);
    expect(RESET()).toBeNull();
    await pick("rosa", "Rosa Delgado");
    await shows("Rosa Delgado");
    await holds(device, [A, ROSA.id], [B, ROSA.id]);
    expect(await writes(device)).toEqual({ ops: ["PUT", "PUT"], transactions: 1 });
    const ids = (await crudOf(device)).map((c) => c.id).sort();
    expect(ids).toEqual([A, B].map((of) => entryMemberId(of.dose.id, "gave", ROSA.id)).sort());
    await expect.poll(() => !!CHANGE() && document.activeElement === CHANGE()).toBe(true);
    expect(RESET()).not.toBeNull();
  });

  test("a new person is saved once and gave every dose, in one write; one Undo takes back all, and who gave it before is back", async () => {
    const device = await open([gave(A, { userId: IVO.id }), gave(B, { userId: IVO.id })]);
    await pick("Dee Marsh", "Add “Dee Marsh”");
    await shows("Dee Marsh");
    const people = () => device.query<{ id: string }>("SELECT id FROM provider WHERE deleted_at IS NULL");
    const [dee] = await people();
    expect(await people()).toHaveLength(1);
    expect(
      await device.query("SELECT DISTINCT contact_id FROM timeline_entry_member WHERE role = 'gave'"),
    ).toEqual([{ contact_id: dee!.id }]);
    expect((await writes(device)).transactions).toBe(1);
    const toast = page.getByRole("alertdialog", {
      name: fill(words.text.assign.saved, { name: "Dee Marsh" }),
    });
    await userEvent.click(toast.getByRole("button", { name: "Undo" }));
    await shows("Ivo Marsh");
    await holds(device, [A, IVO.id], [B, IVO.id]);
    expect(await people()).toEqual([]);
  });

  test("the one who gave every dose isn't offered again", async () => {
    await open([gave(A, { userId: IVO.id }), gave(B, { userId: IVO.id })]);
    await shows("Ivo Marsh");
    await openPicker();
    await expect.element(option("Rosa Delgado")).toBeVisible();
    expect(option("Ivo Marsh").query()).toBeNull();
  });

  test("different Gaves show every person, the logger too; Reset names only who it takes off, not the logger", async () => {
    await open([gave(A, { userId: ROSA.id })]);
    await shows("Rosa Delgado", YOU);
    // Reset names only who it takes off, not the logger.
    await reset();
    await shows(YOU);
    await expect.element(TOAST("Rosa Delgado")).toBeVisible();
  });

  test("a mixed round can be set to one of its own givers: one on every dose, beside another", async () => {
    const links = [gave(A, { userId: ROSA.id }), gave(A, { userId: IVO.id }), gave(B, { userId: ROSA.id })];
    const device = await open(links);
    await shows("Rosa Delgado", "Ivo Marsh");
    await pick("rosa", "Rosa Delgado");
    await shows("Rosa Delgado");
    await holds(device, [A, ROSA.id], [B, ROSA.id]);
    expect((await writes(device)).transactions).toBe(1);
  });

  test("over a former member asks first, naming only them", async () => {
    const name = person.former;
    const device = await open([gave(A, { userId: newId() }), gave(B, { userId: IVO.id })]);
    await shows(name, "Ivo Marsh");
    await pick("rosa", "Rosa Delgado");
    expect((await writes(device)).ops).toEqual([]);
    await answer(remove.confirm, name);
    await shows("Rosa Delgado");
    await holds(device, [A, ROSA.id], [B, ROSA.id]);
    expect((await writes(device)).transactions).toBe(1);
  });
});

describe("Reset", () => {
  test("gives both doses back to the logger, and Undo puts both back", async () => {
    const links = [gave(A, { userId: ROSA.id }), gave(B, { name: "Aunt May" })];
    const device = await open(links);
    await shows("Rosa Delgado", "Aunt May");
    const names = ["Rosa Delgado", "Aunt May"];
    await reset();
    await shows(YOU);
    expect(RESET()).toBeNull();
    expect(await writes(device)).toEqual({ ops: ["DELETE", "DELETE"], transactions: 1 });
    await undo(...names);
    await shows(...names);
    await holds(device, [A, ROSA.id], [B, "Aunt May"]);
    const back = (await crudOf(device)).slice(2);
    expect(back.map((c) => c.id).sort()).toEqual(links.map((l) => l.id).sort());
  });

  test("of a blank name asks first, naming everyone it takes off, and has no Undo", async () => {
    const name = person.someone;
    const links = [gave(A, { name: "" }), gave(B, { userId: IVO.id })];
    const device = await open(links);
    await shows(name, "Ivo Marsh");
    await reset();
    await answer("Cancel", name, "Ivo Marsh");
    expect((await writes(device)).ops).toEqual([]);
    await reset();
    await answer(remove.confirm, name, "Ivo Marsh");
    await shows(YOU);
    await holds(device);
    const toast = TOAST(name, "Ivo Marsh");
    await expect.element(toast).toBeVisible();
    expect(toast.getByRole("button", { name: "Undo" }).query()).toBeNull();
  });
});

describe("what isn't shown", () => {
  test("a skipped dose's Gave survives Change, Reset and Undo, and shows again once it's given; a former member's hidden Gave isn't asked about", async () => {
    const left = newId();
    const device = await open([gave(C, { userId: IVO.id }), gave(C, { userId: left })]);
    await shows(YOU);
    await pick("rosa", "Rosa Delgado");
    await shows("Rosa Delgado");
    expect(DIALOG()).toBeNull();
    await holds(device, [A, ROSA.id], [B, ROSA.id], [C, IVO.id], [C, left]);
    await reset();
    await shows(YOU);
    await holds(device, [C, IVO.id], [C, left]);
    await undo("Rosa Delgado");
    await shows("Rosa Delgado");
    await holds(device, [A, ROSA.id], [B, ROSA.id], [C, IVO.id], [C, left]);
    const marked = await updateDoses(device.db, [{ id: C.dose.id, patch: { status: "given" } as never }]);
    expect(marked).toMatchObject({ ok: true });
    await shows("Rosa Delgado", "Ivo Marsh", person.former);
  });

  test("a round with no given dose has no control", async () => {
    await open([], { round: doses(C, round("Dova", "refused")) });
    await expect.poll(() => FORM()?.querySelectorAll("[data-pass-dose]").length).toBe(2);
    expect(REGION()).toBeNull();
  });
});

describe("who may", () => {
  test("an Easy helper on their own round sees names only", async () => {
    await open([gave(A, { userId: ROSA.id })], { role: "easy_helper" });
    await shows("Rosa Delgado", YOU);
    expect(REGION()?.querySelector("button, input")).toBeNull();
  });
});

describe("the sheet", () => {
  test("a change here alone closes without the discard prompt, and keeps what's typed above; Escape closes the picker, not the sheet", async () => {
    const device = await open();
    await openPicker();
    await userEvent.keyboard("{Escape}");
    if (PICKER()) await userEvent.keyboard("{Escape}");
    await expect.poll(PICKER).toBeNull();
    expect(SHEET()).not.toBeNull();
    await pick("rosa", "Rosa Delgado");
    await shows("Rosa Delgado");
    await userEvent.keyboard("{Escape}");
    await expect.poll(SHEET).toBeNull();
    expect(document.querySelector("dialog[open]")).toBeNull();
    await expect.poll(() => device.location()).toBe(TIMELINE_URL);
    await device.screen.unmount();

    await open();
    const amount = await found(() => FORM()?.querySelector<HTMLInputElement>(`[name="amount:${A.dose.id}"]`));
    await userEvent.fill(amount, "3 tablets");
    await pick("rosa", "Rosa Delgado");
    await shows("Rosa Delgado");
    expect(amount.value).toBe("3 tablets");
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => !!document.querySelector("dialog[open]")).toBe(true);
  });
});

describe("the writer", () => {
  const ALL = [A, B, C].map((of) => of.dose.id);

  test("skips a dose that isn't given, and refuses when none is", async () => {
    const device = await openDevice({ fixtures: [MEMBERS, ROUND] });
    const res = await replaceMembers(device.db, ALL, "gave", { name: "Judy Lark" });
    expect(res.ok && res.ids).toHaveLength(2);
    await holds(device, [A, "Judy Lark"], [B, "Judy Lark"]);
    const none = await replaceMembers(device.db, [C.dose.id], "gave", { name: "Mark Lark" });
    expect(none).toMatchObject({ ok: false });
    expect(await writes(device)).toEqual({ ops: ["PUT", "PUT"], transactions: 1 });
  });

  test("a person who left, or a dose that's gone, is refused and nothing is written", async () => {
    const gone = round("Elm", "given");
    const deleted = { ...gone.dose, row: { ...gone.dose.row, deleted_at: hoursAgo(1) } };
    const device = await openDevice({ fixtures: [MEMBERS, ROUND, gone.medication, deleted] });
    const write = (ids: string[], who: { userId: string } | { name: string }) =>
      replaceMembers(device.db, ids, "gave", who);
    expect(await write(ALL, { userId: newId() })).toMatchObject({ ok: false });
    expect(await write([...ALL, gone.dose.id], { userId: ROSA.id })).toMatchObject({ ok: false });
    expect(await write(ALL, { name: " " })).toMatchObject({ ok: false });
    expect((await writes(device)).ops).toEqual([]);
    expect(await stored(device)).toEqual([]);
  });

  test.each(["viewer", "easy_helper"] as const)("%s can't", async (role) => {
    const device = await openDevice({ role, fixtures: [MEMBERS, ROUND] });
    const res = await replaceMembers(device.db, ALL, "gave", { userId: ROSA.id });
    expect(res).toMatchObject({ ok: false });
    expect((await writes(device)).ops).toEqual([]);
  });
});
