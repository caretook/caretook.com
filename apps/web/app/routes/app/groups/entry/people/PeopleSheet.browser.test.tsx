import type { Device, RouteModule } from "../../../../../../test/device";
import type { Fixtures, GroupRole } from "../../../../../../test/fixtures";
import type { EntryPageData } from "../loadEntry";

import { entryMembers as words } from "@caretook/data/i18n";
import { useState } from "react";
import { beforeEach, describe, expect, onTestFinished, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { clearToasts } from "~/components/ui";
import { HELP_PAGES, HELP_SITE } from "~/lib/app-shell/helpSite";
import { renderWithDevice } from "../../../../../../test/device";
import {
  entryMember,
  entryNeed,
  fx,
  hoursAgo,
  newId,
  TEST_GROUP,
  TEST_USER,
} from "../../../../../../test/fixtures";
import { found, waitUntil } from "../../../../../../test/found";
import { pressHelpLink } from "../../../../../../test/helpLink";
import * as entryRoute from "../route";
import { useLiveEntry } from "../useLiveEntry";
import { PeopleSheet } from "./PeopleSheet";

// The Manage caretakers sheet and its list, on a page of its own around the
// entry's live state: who has a row, taking them off with Undo, what asks
// first, focus, and a role lost while it's open. Every name is made up.

const ROSA = fx.user({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1a61", name: "Rosa Delgado" });
const ME = fx.member({ userId: TEST_USER.id, role: "caretaker" });
const me = (role: GroupRole) => ({ ...ME, row: { ...ME.row, role } });
const VISIT = fx.event({ title: "Heart check" });
const LEE = fx.provider({ name: "Dr. Sandra Lee" });
const GOING = entryMember(VISIT.id, "going", { userId: ROSA.id });
const DRIVING = entryMember(VISIT.id, "driver", { userId: ROSA.id });
const MAY = entryMember(VISIT.id, "driver", { name: "Aunt May" });
// Put on after Aunt May: one role's people are listed oldest first, and a tie goes by their random ids.
const IVO = entryMember(VISIT.id, "driver", { name: "Ivo Marsh" }, { createdAt: hoursAgo(0.5) });
const FORMER = entryMember(VISIT.id, "phoneSupport", { userId: newId() });

const { roles, person, remove, sections, sheet } = words.text;
const fill = (text: string, name: string) => text.replaceAll("{{name}}", name);

type PageProps = { loaderData: EntryPageData; params: { groupId: string } };

function Page({ loaderData, params, needs }: PageProps & { needs?: boolean }) {
  const entry = useLiveEntry(loaderData, params.groupId);
  const [isOpen, setOpen] = useState(false);
  const [onClose] = useState(() => () => setOpen(false));
  return (
    <main>
      <button type="button" data-open="" onClick={() => setOpen(true)}>
        {sections.assigned}
      </button>
      <PeopleSheet
        isOpen={isOpen}
        needs={needs}
        onClose={onClose}
        ensureStored={entry.ensureStored}
        entry={{ id: entry.entry.id, kind: entry.entry.kind, createdBy: entry.entry.createdBy }}
      />
    </main>
  );
}
const module: RouteModule = {
  default: Page,
  clientLoader: entryRoute.clientLoader,
  shouldRevalidate: entryRoute.shouldRevalidate,
};

/** The same page for an event still to come: the sheet has its Roles needed tab. */
const needsModule: RouteModule = { ...module, default: (props: PageProps) => <Page {...props} needs /> };

const OPEN = () => document.querySelector<HTMLElement>("[data-open]");
const SHEET = () => document.querySelector<HTMLElement>('[data-sheet="panel"]');
const PLACE = () => document.querySelector<HTMLElement>("[data-people-search]");
const SEARCH = () => document.querySelector<HTMLInputElement>("[data-people-search] input");
const LIST = () => document.querySelector<HTMLElement>('[role="listbox"]');
/** By its place: while a list is open, all outside it is hidden from roles. */
const CLOSE = () => document.querySelector<HTMLElement>("[data-sheet-title] button");
const DIALOG = () => SHEET()?.querySelector<HTMLDialogElement>("dialog[open]") ?? null;
const TOAST = () => document.querySelector<HTMLElement>("[data-person-removed]");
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

const open = (...fixtures: Fixtures[]) => openOn(module, fixtures);
const openOn = async (shown: RouteModule, fixtures: Fixtures[] = []) => {
  const device = await renderWithDevice({
    route: { path: "/app/groups/:groupId/entries/:entryId", module: shown },
    url: `/app/groups/${TEST_GROUP.id}/entries/${VISIT.id}`,
    role: null,
    fixtures: [me("caretaker"), ROSA, fx.member({ userId: ROSA.id }), LEE, VISIT, fixtures],
  });
  await userEvent.click(await found(OPEN));
  await found(SHEET);
  return device;
};
const become = async (device: Device, role: GroupRole) => {
  await device.sync(me(role));
  await device.settle();
};
const people = (device: Device) =>
  device.query("SELECT id, role, user_id, name, claimed FROM timeline_entry_member ORDER BY id");

const ROSA_ROW = ["Rosa Delgado", roles.driver];
const MAY_ROW = ["Aunt May", roles.driver];

beforeEach(clearToasts);

describe("the list", () => {
  test("a member in a role and in none (once, by the role), a typed name and a former member each have a row, a provider none", async () => {
    const device = await open(GOING, DRIVING, MAY, FORMER, fx.link(VISIT.id, LEE.id));
    await shows([ROSA_ROW, MAY_ROW, [person.former, roles.phoneSupport]]);
    expect(page.getByRole("dialog", { name: words.text.people.title }).query()).not.toBeNull();
    expect(document.querySelectorAll("[data-sheet-remove]")).toHaveLength(3);
    expect(await device.queued()).toEqual([]);
  });

  test("closed and opened again, focus goes back to what opened it; the Roles needed tab links to its help page, and a press leaves the sheet open", async () => {
    await openOn(needsModule, [MAY]);
    await userEvent.keyboard("{Escape}");
    await expect.poll(SHEET).toBeNull();
    await focusedOn(OPEN);
    await userEvent.click(await found(OPEN));
    await shows([MAY_ROW]);
    await userEvent.click(page.getByRole("tab", { name: sheet.needs.title }));
    const link = await pressHelpLink("eventRoles");
    expect(link.href).toBe(`${HELP_SITE}${HELP_PAGES.eventRoles}`);
    expect(SHEET()).not.toBeNull();
  });
});

test("closing it over a new role's half typed name asks, and Keep editing keeps it", async () => {
  await openOn(needsModule);
  await userEvent.click(page.getByRole("tab", { name: sheet.needs.title }));
  await userEvent.click(page.getByRole("button", { name: sheet.newRole.button }));
  const name = page.getByRole("textbox", { name: sheet.newRole.name });
  await userEvent.fill(name, "Brings lun");
  await userEvent.click(page.getByRole("button", { name: "Close", exact: true }));
  await found(DIALOG);
  await userEvent.click(page.getByRole("button", { name: "Keep editing" }));
  await expect.poll(DIALOG).toBeNull();
  await expect.element(name).toHaveValue("Brings lun");
});

test("closing over a new name typed in Fill it asks, and Keep editing puts the cursor back in it; a tap elsewhere closes the box", async () => {
  await openOn(needsModule, [entryNeed(VISIT.id, "driver")]);
  await userEvent.click(page.getByRole("tab", { name: sheet.needs.title }));
  await userEvent.click(await found(() => document.querySelector<HTMLElement>("[data-fill-need]")));
  const box = page.getByRole("combobox");
  await userEvent.fill(box, "Ivo Marsh");
  await userEvent.click(await found(CLOSE));
  await found(DIALOG);
  await userEvent.click(page.getByRole("button", { name: "Keep editing" }));
  await expect.element(box).toHaveValue("Ivo Marsh");
  await expect.element(box).toHaveFocus();
  SHEET()?.querySelector<HTMLElement>("[role=tab]")?.focus();
  await expect.element(box).not.toBeInTheDocument();
});

/** Presses as Safari does: the field loses the focus, and the button pressed gets none. */
function pressAsSafari() {
  const press = (e: MouseEvent) => {
    e.preventDefault();
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  };
  document.addEventListener("mousedown", press, true);
  onTestFinished(() => document.removeEventListener("mousedown", press, true));
}

test("in Safari too, where a pressed button gets no focus: Close asks about the name typed in Fill it, and a tap on another button closes the box", async () => {
  await openOn(needsModule, [entryNeed(VISIT.id, "driver")]);
  await userEvent.click(page.getByRole("tab", { name: sheet.needs.title }));
  const FILL = () => document.querySelector<HTMLElement>("[data-fill-need]");
  await userEvent.click(await found(FILL));
  const box = page.getByRole("combobox");
  await userEvent.fill(box, "Ivo Marsh");
  pressAsSafari();
  await userEvent.click(await found(CLOSE));
  await found(DIALOG);
  await userEvent.click(page.getByRole("button", { name: "Keep editing" }));
  await expect.element(box).toHaveValue("Ivo Marsh");
  await expect.element(box).toHaveFocus();
  await userEvent.click(
    await found(() => SHEET()?.querySelector<HTMLElement>("[role=tab][aria-selected=true]")),
  );
  await expect.element(box).not.toBeInTheDocument();
  expect(DIALOG()).toBeNull();
});

test("a new role added to someone's step but not saved yet asks too; with it unpicked, closing asks nothing", async () => {
  await open(GOING);
  await userEvent.click(page.getByRole("button", { name: fill(sheet.roles.buttonLabel, "Rosa Delgado") }));
  await userEvent.click(page.getByRole("button", { name: sheet.newRole.button }));
  await userEvent.fill(page.getByRole("textbox", { name: sheet.newRole.name }), "Brings lunch");
  await userEvent.click(page.getByRole("button", { name: sheet.newRole.add }));
  const role = page.getByRole("button", { name: "Brings lunch" });
  await expect.element(role).toHaveAttribute("aria-pressed", "true");
  await userEvent.click(page.getByRole("button", { name: "Close", exact: true }));
  await found(DIALOG);
  await userEvent.click(page.getByRole("button", { name: "Keep editing" }));
  await expect.poll(DIALOG).toBeNull();
  await userEvent.click(role);
  await userEvent.click(page.getByRole("button", { name: "Close", exact: true }));
  await expect.poll(SHEET).toBeNull();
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

  test("a former member asks first, and then has no Undo", async () => {
    const device = await open(MAY, FORMER);
    const queued = await device.queued();
    await pressRemove(person.former);
    const dialog = await found(DIALOG);
    expect(dialog.textContent).toContain(fill(sheet.list.confirmTitle, person.former));
    expect(await device.queued()).toEqual(queued);

    await userEvent.keyboard("{Escape}");
    await expect.poll(DIALOG).toBeNull();
    expect(rows()).toHaveLength(2);

    await pressRemove(person.former);
    await found(DIALOG);
    await confirm();
    await shows([MAY_ROW]);
    expect((await found(TOAST)).querySelector("[data-toast-action]")).toBeNull();
    await focusedOn(REMOVE("Aunt May"));
  });
});

describe("focus after a removal", () => {
  test("goes to the next row's ×, the last one's, then the search", async () => {
    await open(GOING, MAY, IVO);
    await pressRemove("Rosa Delgado");
    await focusedOn(REMOVE("Aunt May"));
    await userEvent.keyboard("{Enter}");
    await focusedOn(REMOVE("Ivo Marsh"));
    await userEvent.keyboard("{Enter}");
    await shows([]);
    await focusedOn(PLACE);
    // The search's list stays shut, and after the last row one Escape closes the sheet.
    expect(LIST()).toBeNull();
    await undo("Rosa Delgado");
    await shows([["Rosa Delgado", ""]]);
    await pressRemove("Rosa Delgado");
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
    const device = await open(GOING, MAY, IVO);
    (await found(REMOVE("Rosa Delgado"))).focus();
    await device.unsync([MAY]);
    await shows([
      ["Rosa Delgado", ""],
      ["Ivo Marsh", roles.driver],
    ]);
    await focusedOn(REMOVE("Rosa Delgado"));
  });
});

describe("the writer role lost", () => {
  test("while it asks, the question goes too and removes nobody; made a viewer the sheet closes, and stays closed when the role is back", async () => {
    const device = await open(MAY, FORMER);
    await shows([MAY_ROW, [person.former, roles.phoneSupport]]);
    await pressRemove(person.former);
    await found(DIALOG);
    await become(device, "viewer");
    await expect.poll(SHEET).toBeNull();
    await become(device, "caretaker");
    await userEvent.click(await found(OPEN));
    await waitUntil(() => rows().length === 2);
    expect(DIALOG()).toBeNull();
    expect(await device.queued()).toEqual([]);

    await become(device, "viewer");
    await expect.poll(SHEET).toBeNull();
    await become(device, "caretaker");
    expect(SHEET()).toBeNull();
    await userEvent.click(await found(OPEN));
    await shows([MAY_ROW, [person.former, roles.phoneSupport]]);
  });
});
