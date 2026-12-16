import type { RouteModule } from "../../../../../../test/device";
import type { Fixtures } from "../../../../../../test/fixtures";
import type { EntryPageData } from "../loadEntry";

import { entryMembers as words } from "@caretook/data/i18n";
import { useState } from "react";
import { beforeEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { clearToasts } from "~/components/ui";
import { renderWithDevice } from "../../../../../../test/device";
import { fx, TEST_GROUP } from "../../../../../../test/fixtures";
import { found } from "../../../../../../test/found";
import { LINDQVIST, secondGroup } from "../../providers/providerWorld";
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

const { sheet, remove } = words.text;
const fill = (text: string, name: string) => text.replaceAll("{{name}}", name);

function Page({ loaderData, params }: { loaderData: EntryPageData; params: { groupId: string } }) {
  const entry = useLiveEntry(loaderData, params.groupId);
  const [isOpen, setOpen] = useState(false);
  const [onClose] = useState(() => () => setOpen(false));
  return (
    <main>
      <button type="button" data-open="" onClick={() => setOpen(true)}>
        {sheet.providers.title}
      </button>
      <ProvidersSheet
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

  test("a new one by the typed name is a clinician; another group's match is copied here and linked", async () => {
    const device = await open(secondGroup());
    await pick("Dr. Ana Wren", fill(sheet.search.addProvider, "Dr. Ana Wren"));
    await expect.poll(() => linked(device)).toEqual(["clinician:Dr. Ana Wren"]);
    await pick("grace", "Dr. Grace Lindqvist");
    await expect
      .poll(() => linked(device))
      .toEqual(["clinician:Dr. Ana Wren", "clinician:Dr. Grace Lindqvist"]);
    const copies = await device.query<{ id: string }>(
      "SELECT p.id FROM provider p JOIN timeline_entry_provider l ON l.provider_id = p.id AND l.group_id = p.group_id WHERE p.name = 'Dr. Grace Lindqvist'",
    );
    expect(copies).toHaveLength(1);
    expect(copies[0]?.id).not.toBe(LINDQVIST.id);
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

  test("a draft's provider is listed and can be taken off, storing nothing", async () => {
    const device = await mount(`new?kind=event&provider=${LEE.id}`, []);
    await shows(["Dr. Sandra Lee"]);
    await userEvent.click(await found(REMOVE("Dr. Sandra Lee")));
    await shows([]);
    expect(await device.queued()).toEqual([]);
    await undo("Dr. Sandra Lee");
    await shows(["Dr. Sandra Lee"]);
    expect(await device.queued()).toEqual([]);
  });
});

test("a viewer gets no sheet", async () => {
  const device = await mount(VISIT.id, [], "viewer");
  await device.settle();
  expect(SHEET()).toBeNull();
});
