import type { Device, RouteModule } from "../../../../../../test/device";
import type { Fixtures, GroupRole } from "../../../../../../test/fixtures";
import type { EntryPageData } from "../loadEntry";
import type { LiveEntry } from "../useLiveEntry";

import { entryMembers as words, shellText } from "@caretook/data/i18n";
import { useEffect, useState } from "react";
import { beforeEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { clearToasts } from "~/components/ui";
import { renderWithDevice } from "../../../../../../test/device";
import { at, entryMember, fx, newId, TEST_GROUP, TEST_USER } from "../../../../../../test/fixtures";
import { found, waitUntil } from "../../../../../../test/found";
import * as entryRoute from "../route";
import { useLiveEntry } from "../useLiveEntry";
import { PeopleSheet } from "./PeopleSheet";

// The People sheet and its list, on a page of its own around the entry's live
// state: who has a row, taking them off with Undo (a draft's providers too),
// what asks first, focus, and a role lost while it's open. Every name is made up.

const ROSA = fx.user({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1a61", name: "Rosa Delgado" });
const ME = fx.member({ userId: TEST_USER.id, role: "caretaker" });
const me = (role: GroupRole) => ({ ...ME, row: { ...ME.row, role } });
const VISIT = fx.event({ title: "Heart check" });
const LEE = fx.provider({ name: "Dr. Sandra Lee" });
const GONE = fx.provider({ name: "Dr. Omar Finch", deletedAt: at() });
const GOING = entryMember(VISIT.id, "going", { userId: ROSA.id });
const DRIVING = entryMember(VISIT.id, "driver", { userId: ROSA.id });
const MAY = entryMember(VISIT.id, "driver", { name: "Aunt May" });
const FORMER = entryMember(VISIT.id, "phoneSupport", { userId: newId() });

const { roles, person, remove, sheet } = words.text;
const REMOVED_PROVIDER = shellText.text.removedProvider;
const fill = (text: string, name: string) => text.replaceAll("{{name}}", name);

/** The entry's live state, as the page last rendered it. */
const live: { current: LiveEntry | null } = { current: null };

function Page({ loaderData, params }: { loaderData: EntryPageData; params: { groupId: string } }) {
  const entry = useLiveEntry(loaderData, params.groupId);
  const [isOpen, setOpen] = useState(false);
  const [onClose] = useState(() => () => setOpen(false));
  useEffect(() => {
    live.current = entry;
  });
  return (
    <main>
      <button type="button" data-open="" onClick={() => setOpen(true)}>
        {sheet.list.title}
      </button>
      <PeopleSheet
        isOpen={isOpen}
        onClose={onClose}
        ensureStored={entry.ensureStored}
        entry={{ id: entry.entry.id, kind: entry.entry.kind, createdBy: entry.entry.createdBy }}
        pending={{
          ids: entry.pendingProviders,
          onDrop: entry.dropProvider,
          onRestore: entry.restoreProvider,
        }}
      />
    </main>
  );
}
const module: RouteModule = {
  default: Page,
  clientLoader: entryRoute.clientLoader,
  shouldRevalidate: entryRoute.shouldRevalidate,
};

const OPEN = () => document.querySelector<HTMLElement>("[data-open]");
const SHEET = () => document.querySelector<HTMLElement>('[data-sheet="panel"]');
const PLACE = () => document.querySelector<HTMLElement>("[data-people-search]");
const SEARCH = () => document.querySelector<HTMLInputElement>("[data-people-search] input");
const LIST = () => document.querySelector<HTMLElement>('[role="listbox"]');
const DIALOG = () => SHEET()?.querySelector<HTMLDialogElement>("dialog[open]") ?? null;
const TOAST = () => document.querySelector<HTMLElement>("[data-person-removed], [data-provider-removed]");
/** The rows, each as its name and what's under it. */
const rows = () =>
  [...document.querySelectorAll("[data-sheet-row]")].map((row) =>
    [...row.querySelectorAll("p")].map((p) => p.textContent),
  );
const shows = (want: string[][]) => expect.poll(rows).toEqual(want);
const REMOVE = (name: string) => () =>
  SHEET()?.querySelector<HTMLElement>(`button[aria-label="${fill(sheet.list.remove, name)}"]`) ?? null;
const pressRemove = async (name: string) => userEvent.click(await found(REMOVE(name)));
const focusedOn = (el: () => Element | null) =>
  expect.poll(() => !!el() && document.activeElement === el()).toBe(true);
const undo = async (name: string) => {
  const toast = page.getByRole("alertdialog", { name: fill(remove.removed, name) });
  await userEvent.click(toast.getByRole("button", { name: "Undo" }));
};
const confirm = () =>
  userEvent.click(page.getByRole("dialog").getByRole("button", { name: remove.confirm, exact: true }));

const mount = async (path: string, fixtures: Fixtures) => {
  const device = await renderWithDevice({
    route: { path: "/app/groups/:groupId/entries/:entryId", module },
    url: `/app/groups/${TEST_GROUP.id}/entries/${path}`,
    role: null,
    fixtures: [me("caretaker"), ROSA, fx.member({ userId: ROSA.id }), LEE, GONE, VISIT, fixtures],
  });
  await userEvent.click(await found(OPEN));
  await found(SHEET);
  return device;
};
const open = (...fixtures: Fixtures[]) => mount(VISIT.id, fixtures);
const openDraft = () => mount(`new?kind=event&provider=${LEE.id}`, []);
const become = async (device: Device, role: GroupRole) => {
  await device.sync(me(role));
  await device.settle();
};
const people = (device: Device) =>
  device.query("SELECT id, role, user_id, name, claimed FROM timeline_entry_member ORDER BY id");
const linked = async (device: Device) =>
  (await device.query<{ provider_id: string }>("SELECT provider_id FROM timeline_entry_provider")).map(
    (r) => r.provider_id,
  );

const ROSA_ROW = ["Rosa Delgado", `${roles.going} · ${roles.driver}`];
const MAY_ROW = ["Aunt May", roles.driver];
const LEE_ROW = ["Dr. Sandra Lee", sheet.list.provider];

beforeEach(() => {
  clearToasts();
  live.current = null;
});

describe("the list", () => {
  test("a provider, a deleted provider (unnamed), a member in two roles (once), a typed name and a former member each have a row", async () => {
    const device = await open(
      GOING,
      DRIVING,
      MAY,
      FORMER,
      fx.link(VISIT.id, LEE.id),
      fx.link(VISIT.id, GONE.id),
    );
    const gone = [REMOVED_PROVIDER, sheet.list.provider];
    await expect
      .poll(() => rows().filter((row) => row[0] !== REMOVED_PROVIDER))
      .toEqual([LEE_ROW, ROSA_ROW, MAY_ROW, [person.former, roles.phoneSupport]]);
    expect(rows()).toContainEqual(gone);
    expect(page.getByRole("dialog", { name: sheet.list.title }).query()).not.toBeNull();
    expect(document.querySelectorAll("[data-sheet-remove]")).toHaveLength(5);
    expect(await device.queued()).toEqual([]);
  });

  test("a draft's provider is listed, and nothing is stored", async () => {
    const device = await openDraft();
    await shows([LEE_ROW]);
    expect(await device.queued()).toEqual([]);
  });

  test("closed and opened again, focus goes back to what opened it", async () => {
    await open(MAY);
    await userEvent.keyboard("{Escape}");
    await expect.poll(SHEET).toBeNull();
    await focusedOn(OPEN);
    await userEvent.click(await found(OPEN));
    await shows([MAY_ROW]);
  });
});

describe("taking someone off", () => {
  test("a member in two roles goes from both, and one Undo puts both rows back as they were", async () => {
    const claimed = { ...DRIVING, row: { ...DRIVING.row, claimed: 1 } };
    const device = await open(GOING, claimed, MAY);
    await shows([ROSA_ROW, MAY_ROW]);
    const before = await people(device);
    await pressRemove("Rosa Delgado");
    await shows([MAY_ROW]);
    expect(await people(device)).toMatchObject([{ id: MAY.id }]);
    await undo("Rosa Delgado");
    await shows([ROSA_ROW, MAY_ROW]);
    expect(await people(device)).toEqual(before);
    expect(SHEET()).not.toBeNull();
    // A typed name goes the same way, and Undo puts it back.
    await pressRemove("Aunt May");
    await shows([ROSA_ROW]);
    await undo("Aunt May");
    await shows([ROSA_ROW, MAY_ROW]);
  });

  test("a provider goes, and Undo links it again", async () => {
    const device = await open(fx.link(VISIT.id, LEE.id));
    await pressRemove("Dr. Sandra Lee");
    await shows([]);
    expect(await linked(device)).toEqual([]);
    await undo("Dr. Sandra Lee");
    await shows([LEE_ROW]);
    expect(await linked(device)).toEqual([LEE.id]);
  });

  test("a refused Undo says so in the sheet", async () => {
    const device = await open(fx.link(VISIT.id, LEE.id));
    await pressRemove("Dr. Sandra Lee");
    await shows([]);
    await device.sync({ ...LEE, row: { ...LEE.row, deleted_at: at() } });
    await undo("Dr. Sandra Lee");
    await found(() => SHEET()?.querySelector('[role="alert"]:not(:empty)'));
    expect(await linked(device)).toEqual([]);
  });

  test("a former member and a deleted provider ask first, and then have no Undo", async () => {
    const device = await open(MAY, FORMER, fx.link(VISIT.id, GONE.id));
    for (const [name, left] of [
      [person.former, 2],
      [REMOVED_PROVIDER, 1],
    ] as const) {
      const queued = await device.queued();
      await pressRemove(name);
      const dialog = await found(DIALOG);
      expect(dialog.textContent).toContain(fill(sheet.list.confirmTitle, name));
      expect(await device.queued()).toEqual(queued);

      await userEvent.keyboard("{Escape}");
      await expect.poll(DIALOG).toBeNull();
      expect(rows()).toHaveLength(left + 1);

      await pressRemove(name);
      await found(DIALOG);
      await confirm();
      await expect.poll(() => rows().length).toBe(left);
      expect((await found(TOAST)).querySelector("[data-toast-action]")).toBeNull();
      await focusedOn(REMOVE("Aunt May"));
    }
    await shows([MAY_ROW]);
  });
});

describe("a draft's provider", () => {
  test("goes, and Undo brings it back to the draft: nothing is stored, and the save links it", async () => {
    const device = await openDraft();
    await pressRemove("Dr. Sandra Lee");
    await shows([]);
    await undo("Dr. Sandra Lee");
    await shows([LEE_ROW]);
    expect(await device.queued()).toEqual([]);
    expect(await live.current?.ensureStored()).toBe(true);
    await expect.poll(() => linked(device)).toEqual([LEE.id]);
    await shows([LEE_ROW]);
  });

  test("taken off and left off: the save doesn't link it", async () => {
    const device = await openDraft();
    await pressRemove("Dr. Sandra Lee");
    await shows([]);
    expect(await live.current?.ensureStored()).toBe(true);
    await device.settle();
    expect(await linked(device)).toEqual([]);
    expect(rows()).toEqual([]);
  });

  test("the draft saved before Undo: Undo links it", async () => {
    const device = await openDraft();
    await pressRemove("Dr. Sandra Lee");
    await shows([]);
    expect(await live.current?.ensureStored()).toBe(true);
    await device.settle();
    expect(await linked(device)).toEqual([]);
    await undo("Dr. Sandra Lee");
    await expect.poll(() => linked(device)).toEqual([LEE.id]);
    await shows([LEE_ROW]);
  });

  test("Undo while the draft is being saved: it ends up linked", async () => {
    const device = await openDraft();
    await pressRemove("Dr. Sandra Lee");
    await shows([]);
    const saving = live.current?.ensureStored();
    const restored = live.current?.restoreProvider(LEE.id);
    expect(await saving).toBe(true);
    expect(await restored).toEqual({ ok: true });
    expect(await linked(device)).toEqual([LEE.id]);
    await shows([LEE_ROW]);
  });

  test("dropped again before its Undo is done: it stays off", async () => {
    const device = await openDraft();
    live.current?.dropProvider(LEE.id);
    const saving = live.current?.ensureStored();
    const restored = live.current?.restoreProvider(LEE.id);
    live.current?.dropProvider(LEE.id);
    expect(await saving).toBe(true);
    await restored;
    await device.settle();
    expect(await linked(device)).toEqual([]);
  });
});

describe("focus after a removal", () => {
  test("goes to the next row's ×, the last one's, then the search", async () => {
    await open(GOING, MAY, fx.link(VISIT.id, LEE.id));
    await pressRemove("Dr. Sandra Lee");
    await focusedOn(REMOVE("Rosa Delgado"));
    await userEvent.keyboard("{Enter}");
    await focusedOn(REMOVE("Aunt May"));
    await userEvent.keyboard("{Enter}");
    await shows([]);
    await focusedOn(PLACE);
    // The search's list stays shut, and after the last provider one Escape closes the sheet.
    expect(LIST()).toBeNull();
    await undo("Dr. Sandra Lee");
    await shows([LEE_ROW]);
    await pressRemove("Dr. Sandra Lee");
    await shows([]);
    await focusedOn(PLACE);
    expect(LIST()).toBeNull();
    await userEvent.keyboard("{Escape}");
    await expect.poll(SHEET).toBeNull();
  });

  test("the last row's goes to the one before it; after the last row, ArrowDown and a letter in the search's place open its list", async () => {
    await open(GOING, MAY);
    await pressRemove("Aunt May");
    await focusedOn(REMOVE("Rosa Delgado"));
    await userEvent.keyboard("{Enter}");
    await shows([]);
    await focusedOn(PLACE);
    await userEvent.keyboard("{ArrowDown}");
    await focusedOn(SEARCH);
    await found(LIST);
    expect(SEARCH()?.value).toBe("");
    expect(SHEET()).not.toBeNull();
    await userEvent.keyboard("{Escape}");
    await expect.poll(LIST).toBeNull();
    PLACE()?.focus();
    await userEvent.keyboard("r");
    await focusedOn(SEARCH);
    await found(LIST);
    expect(SEARCH()?.value).toBe("r");
    expect(SHEET()).not.toBeNull();
  });

  test("a row taken off elsewhere leaves focus where it is", async () => {
    const other = entryMember(VISIT.id, "driver", { name: "Ivo Marsh" });
    const device = await open(GOING, MAY, other);
    (await found(REMOVE("Rosa Delgado"))).focus();
    await device.unsync([MAY]);
    await shows([
      ["Rosa Delgado", roles.going],
      ["Ivo Marsh", roles.driver],
    ]);
    await focusedOn(REMOVE("Rosa Delgado"));
  });
});

describe("the writer role lost", () => {
  for (const role of ["viewer", "easy_helper"] as const) {
    test(`made ${role} the sheet closes, and stays closed when the role is back`, async () => {
      const device = await open(MAY);
      await shows([MAY_ROW]);
      await become(device, role);
      await expect.poll(SHEET).toBeNull();
      await become(device, "caretaker");
      expect(SHEET()).toBeNull();
      await userEvent.click(await found(OPEN));
      await shows([MAY_ROW]);
    });
  }

  test("while it asks, the question goes too and removes nobody", async () => {
    const device = await open(FORMER);
    await pressRemove(person.former);
    await found(DIALOG);
    await become(device, "viewer");
    await expect.poll(SHEET).toBeNull();
    await become(device, "caretaker");
    await userEvent.click(await found(OPEN));
    await waitUntil(() => rows().length === 1);
    expect(DIALOG()).toBeNull();
    expect(await device.queued()).toEqual([]);
  });
});
