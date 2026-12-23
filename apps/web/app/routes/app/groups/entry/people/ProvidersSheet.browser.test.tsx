import type { RouteModule } from "../../../../../../test/device";
import type { Fixtures } from "../../../../../../test/fixtures";
import type { EntryPageData } from "../loadEntry";
import type { LiveEntry } from "../useLiveEntry";

import { entryMembers as words, shellText } from "@caretook/data/i18n";
import { entryProviderId, PROVIDER_LIMITS } from "@caretook/data/schema";
import { useEffect, useState } from "react";
import { beforeEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { clearToasts } from "~/components/ui";
import { renderWithDevice } from "../../../../../../test/device";
import { at, fx, TEST_GROUP } from "../../../../../../test/fixtures";
import { found } from "../../../../../../test/found";
import { SECOND_GROUP, secondGroup } from "../../providers/providerWorld";
import * as entryRoute from "../route";
import { useLiveEntry } from "../useLiveEntry";
import { ProvidersSheet } from "./ProvidersSheet";

// The Manage providers sheet on a page of its own around the entry's live
// state: linking providers of every type from its search, a new one by name,
// another group's copied, taking one off with Undo (a draft's too), and viewers.
// Every name is made up.

const VISIT = fx.event({ title: "Knee check" });
const LEE = fx.provider({ name: "Dr. Sandra Lee" });
const PRACTICE = fx.provider({ type: "practice", name: "Maplewood Family Clinic" });
const PHARMACY = fx.provider({ type: "pharmacy", name: "Birchline Pharmacy" });

/** The second group's practice and its clinician. */
const HARBOR = fx.provider({ groupId: SECOND_GROUP.id, type: "practice", name: "Harbor Clinic" });
const OKAFOR = fx.provider({ groupId: SECOND_GROUP.id, name: "Dr. Nia Okafor", placeIds: [HARBOR.id] });

const GONE = fx.provider({ name: "Dr. Omar Finch", deletedAt: at() });

const { sheet, remove } = words.text;
const fill = (text: string, name: string) => text.replaceAll("{{name}}", name);

/** The entry's live state, as the page last rendered it. */
const live: { current: LiveEntry | null } = { current: null };
/** Whether saving a draft fails. */
const saving = { fails: false };
const failedSave = () => Promise.resolve(false);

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
        {sheet.providers.title}
      </button>
      <ProvidersSheet
        isOpen={isOpen}
        onClose={onClose}
        ensureStored={saving.fails ? failedSave : entry.ensureStored}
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
const BOX = () => document.querySelector<HTMLInputElement>("[data-people-search] input");
const LIST = () => document.querySelector<HTMLElement>('[role="listbox"]');
const label = (option: Element) => option.firstElementChild?.textContent ?? "";
const OPTION = (text: string) => () =>
  [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((o) => label(o) === text);
const rows = () =>
  [...document.querySelectorAll("[data-sheet-row]")].map((row) => row.querySelector("p")?.textContent);
const shows = (want: string[]) => expect.poll(rows).toEqual(want);
const REMOVE = (name: string) => () =>
  SHEET()?.querySelector<HTMLElement>(`button[aria-label="${fill(sheet.list.remove, name)}"]`) ?? null;
const undo = async (name: string) => {
  const toast = page.getByRole("alertdialog", { name: fill(remove.removed, name) });
  await userEvent.click(toast.getByRole("button", { name: "Undo" }));
};
const ready = async () => {
  await expect.poll(() => document.activeElement === BOX()).toBe(true);
  await expect.poll(() => BOX()?.value).toBe("");
  await expect.poll(LIST).toBeNull();
};
const pick = async (typed: string, choice: string) => {
  await userEvent.click(await found(BOX));
  await userEvent.fill(await found(BOX), typed);
  await userEvent.click(await found(OPTION(choice)));
  await ready();
};

const mount = async (path: string, fixtures: Fixtures, role: "caretaker" | "viewer" = "caretaker") => {
  const device = await renderWithDevice({
    route: { path: "/app/groups/:groupId/entries/:entryId", module },
    url: `/app/groups/${TEST_GROUP.id}/entries/${path}`,
    role,
    fixtures: [LEE, PRACTICE, PHARMACY, VISIT, fixtures],
  });
  await userEvent.click(await found(OPEN));
  return device;
};
const open = async (...fixtures: Fixtures[]) => {
  const device = await mount(VISIT.id, fixtures);
  await found(BOX);
  return device;
};
const linked = async (device: Awaited<ReturnType<typeof open>>) =>
  (
    await device.query<{ name: string; type: string }>(
      "SELECT p.name, p.type FROM timeline_entry_provider l JOIN provider p ON p.id = l.provider_id ORDER BY p.name",
    )
  ).map(({ name, type }) => `${type}:${name}`);

beforeEach(() => {
  clearToasts();
  live.current = null;
  saving.fails = false;
});

describe("linking", () => {
  test("a practice, a pharmacy and a clinician, one after another: all three are on it", async () => {
    const device = await open();
    await pick("maple", "Maplewood Family Clinic");
    await pick("birch", "Birchline Pharmacy");
    await pick("lee", "Dr. Sandra Lee");
    await expect
      .poll(() => linked(device))
      .toEqual([
        "pharmacy:Birchline Pharmacy",
        "clinician:Dr. Sandra Lee",
        "practice:Maplewood Family Clinic",
      ]);
    await expect
      .poll(() => rows().sort())
      .toEqual(["Birchline Pharmacy", "Dr. Sandra Lee", "Maplewood Family Clinic"]);
    // A linked one isn't offered again.
    await userEvent.fill(await found(BOX), "lee");
    await found(LIST);
    expect(OPTION("Dr. Sandra Lee")()).toBeUndefined();
  });

  test("a new one by the typed name is a clinician, queued before its link; another group's match is copied here with its place and linked", async () => {
    const device = await open(secondGroup(), HARBOR, OKAFOR);
    const stored = async (name: string) =>
      (
        await device.query<{ id: string }>("SELECT id FROM provider WHERE group_id = ? AND name = ?", [
          TEST_GROUP.id,
          name,
        ])
      )[0];
    const writes = async () =>
      (await device.queued())
        .filter((w) => w.type === "provider" || w.type === "timeline_entry_provider")
        .map((w) => w.id);
    await pick("Dr. Ana Wren", fill(sheet.search.addProvider, "Dr. Ana Wren"));
    await expect.poll(() => linked(device)).toEqual(["clinician:Dr. Ana Wren"]);
    const made = (await stored("Dr. Ana Wren"))?.id ?? "";
    // The provider uploads before its link.
    const first = [made, entryProviderId(VISIT.id, made)];
    expect(await writes()).toEqual(first);
    await pick("okafor", "Dr. Nia Okafor");
    await expect.poll(() => linked(device)).toEqual(["clinician:Dr. Ana Wren", "clinician:Dr. Nia Okafor"]);
    const copy = await stored("Dr. Nia Okafor");
    const practice = await stored("Harbor Clinic");
    expect(
      await device.query("SELECT provider_id, place_id FROM provider_place WHERE group_id = ?", [
        TEST_GROUP.id,
      ]),
    ).toEqual([{ provider_id: copy?.id, place_id: practice?.id }]);
    expect([copy?.id, practice?.id]).not.toContain(OKAFOR.id);
    // The practice, the clinician, then the link.
    expect(await writes()).toEqual([
      ...first,
      practice?.id,
      copy?.id,
      entryProviderId(VISIT.id, copy?.id ?? ""),
    ]);
  });
});

describe("what can't be linked", () => {
  test("a draft's failed save links nothing and says so: one of the group's, a new one, another group's", async () => {
    saving.fails = true;
    const device = await mount("new?kind=event", secondGroup());
    for (const [typed, choice] of [
      ["lee", "Dr. Sandra Lee"],
      ["Dr. Ana Wren", fill(sheet.search.addProvider, "Dr. Ana Wren")],
      ["grace", "Dr. Grace Lindqvist"],
    ] as const) {
      await pick(typed, choice);
      const error = await found(() => SHEET()?.querySelector('[role="alert"]:not(:empty)'));
      expect(error.textContent).toBe(sheet.search.notSaved);
      expect(await linked(device)).toEqual([]);
      expect(await device.queued()).toEqual([]);
    }
  });

  test("a new name over the limit isn't offered", async () => {
    await open();
    const long = "a".repeat(PROVIDER_LIMITS.name);
    await userEvent.fill(await found(BOX), long);
    await found(OPTION(fill(sheet.search.addProvider, long)));
    await userEvent.fill(await found(BOX), `${long}a`);
    await found(OPTION(sheet.search.noMatch));
    expect(OPTION(fill(sheet.search.addProvider, `${long}a`))()).toBeUndefined();
  });
});

describe("taking one off", () => {
  test("goes, and Undo links it again", async () => {
    const device = await open(fx.link(VISIT.id, PRACTICE.id), fx.link(VISIT.id, LEE.id));
    await expect.poll(() => rows().sort()).toEqual(["Dr. Sandra Lee", "Maplewood Family Clinic"]);
    await userEvent.click(await found(REMOVE("Maplewood Family Clinic")));
    await shows(["Dr. Sandra Lee"]);
    await expect.poll(() => linked(device)).toEqual(["clinician:Dr. Sandra Lee"]);
    await undo("Maplewood Family Clinic");
    await expect
      .poll(() => linked(device))
      .toEqual(["clinician:Dr. Sandra Lee", "practice:Maplewood Family Clinic"]);
    await expect.poll(() => rows().length).toBe(2);
  });

  test("a draft's provider goes and Undo brings it back, storing nothing; the save then links it", async () => {
    const device = await mount(`new?kind=event&provider=${LEE.id}`, []);
    await shows(["Dr. Sandra Lee"]);
    await userEvent.click(await found(REMOVE("Dr. Sandra Lee")));
    await shows([]);
    expect(await device.queued()).toEqual([]);
    await undo("Dr. Sandra Lee");
    await shows(["Dr. Sandra Lee"]);
    expect(await device.queued()).toEqual([]);
    expect(await live.current?.ensureStored()).toBe(true);
    await expect.poll(() => linked(device)).toEqual(["clinician:Dr. Sandra Lee"]);
    await shows(["Dr. Sandra Lee"]);
  });
});

describe("what can't come back", () => {
  test("a deleted provider asks first, and then has no Undo", async () => {
    const device = await mount(VISIT.id, [GONE, fx.link(VISIT.id, GONE.id), fx.link(VISIT.id, LEE.id)]);
    await expect.poll(() => rows().length).toBe(2);
    const queued = await device.queued();
    await userEvent.click(await found(REMOVE(shellText.text.removedProvider)));
    await found(() => SHEET()?.querySelector("dialog[open]"));
    expect(await device.queued()).toEqual(queued);
    await userEvent.click(
      page.getByRole("dialog").getByRole("button", { name: remove.confirm, exact: true }),
    );
    await shows(["Dr. Sandra Lee"]);
    const toast = await found(() => document.querySelector("[data-provider-removed]"));
    expect(toast.querySelector("[data-toast-action]")).toBeNull();
  });

  test("a refused Undo says so in the sheet", async () => {
    const device = await open(fx.link(VISIT.id, LEE.id));
    await userEvent.click(await found(REMOVE("Dr. Sandra Lee")));
    await shows([]);
    await device.sync({ ...LEE, row: { ...LEE.row, deleted_at: at() } });
    await undo("Dr. Sandra Lee");
    await found(() => SHEET()?.querySelector('[role="alert"]:not(:empty)'));
    expect(await linked(device)).toEqual([]);
  });
});

describe("a draft's provider, as it's saved", () => {
  const openDraft = async () => {
    const device = await mount(`new?kind=event&provider=${LEE.id}`, []);
    await userEvent.click(await found(REMOVE("Dr. Sandra Lee")));
    await shows([]);
    return device;
  };
  const ON = ["clinician:Dr. Sandra Lee"];

  test("taken off and left off: the save doesn't link it; the draft saved before Undo: Undo links it", async () => {
    const device = await openDraft();
    expect(await live.current?.ensureStored()).toBe(true);
    await device.settle();
    expect(await linked(device)).toEqual([]);
    expect(rows()).toEqual([]);
    await undo("Dr. Sandra Lee");
    await expect.poll(() => linked(device)).toEqual(ON);
    await shows(["Dr. Sandra Lee"]);
  });

  test("Undo while the draft is being saved: it ends up linked", async () => {
    const device = await openDraft();
    const saving = live.current?.ensureStored();
    const restored = live.current?.restoreProvider(LEE.id);
    expect(await saving).toBe(true);
    expect(await restored).toEqual({ ok: true });
    expect(await linked(device)).toEqual(ON);
    await shows(["Dr. Sandra Lee"]);
  });

  test("dropped again before its Undo is done: it stays off", async () => {
    const device = await mount(`new?kind=event&provider=${LEE.id}`, []);
    await shows(["Dr. Sandra Lee"]);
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

test("after a removal focus goes to the next row's ×, then the search, its list closed", async () => {
  await open(fx.link(VISIT.id, PRACTICE.id), fx.link(VISIT.id, LEE.id));
  await expect.poll(() => rows().length).toBe(2);
  const [first, second] = rows().map((name) => name ?? "");
  await userEvent.click(await found(REMOVE(first ?? "")));
  await expect.poll(() => document.activeElement === REMOVE(second ?? "")()).toBe(true);
  await userEvent.keyboard("{Enter}");
  await shows([]);
  await expect
    .poll(() => document.activeElement === document.querySelector("[data-people-search]"))
    .toBe(true);
  expect(LIST()).toBeNull();
});

test("a viewer gets no sheet", async () => {
  const device = await mount(VISIT.id, [], "viewer");
  await device.settle();
  expect(SHEET()).toBeNull();
});
