import type { Device } from "../../../../../test/device";
import type { EventDraft } from "~/lib/assistant/quickEntryDraft";
import type { GroupRole } from "../../../../../test/fixtures";

import { entryMembers } from "@caretook/data/i18n";
import { useNavigate } from "react-router";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { draftState } from "~/lib/assistant/quickEntryDraft";
import { applyLanguage } from "~/lib/i18n/language";
import { fixClock, found, waitUntil } from "../../../../../test/found";
import { fx, TEST_USER } from "../../../../../test/fixtures";
import { renderWithDevice } from "../../../../../test/device";
import { entryUrl, fromNow, NOW, PLANNER_ROUTES, TRAN } from "../planner/plannerWorld";
import { ADD_LINK, openProviders, openSection } from "./entrySectionsWorld";

// An event draft with a provider (`?provider=`, quick entry's), when the one
// writing it can't link providers any more: the page says the event won't have
// any, and it saves without them and without an error. The role back before
// the save, so are the providers. The clock is the Planner tests'.

const LEE = fx.provider({ name: "Dr. Sandra Lee" });
const NEW_EVENT = entryUrl("new?kind=event");
const LAUNCH = "/launch";

const TITLE = () => document.querySelector<HTMLTextAreaElement>('main [data-region="title"] textarea');
const PLACE = () => document.querySelector<HTMLTextAreaElement>('main [data-region="place"] textarea');
const EDITOR = () => document.querySelector<HTMLElement>(".ProseMirror");
const LOST = () => document.querySelector<HTMLElement>("main [data-providers-lost]");
const REPEAT_LOST = () => document.querySelector<HTMLElement>("main [data-repeat-lost]");
const REPEAT = () => document.querySelector<HTMLButtonElement>("main [data-repeat-button]");
const PRESET = () => document.querySelector<HTMLSelectElement>('[data-repeat-field] select[name="repeat"]');
const ERROR = () => document.querySelector<HTMLElement>('main p[role="alert"]:not(:empty)');
const CHIP = () =>
  document.querySelector<HTMLElement>(`main header [data-region="with"] li[data-chip="${TRAN.id}"]`);
const SHEET = () => document.querySelector<HTMLElement>('[data-sheet="panel"]');
const SEARCH = () => SHEET()?.querySelector<HTMLElement>("[data-people-search] input") ?? null;
const REMOVE_LABEL = entryMembers.text.sheet.list.remove.replace("{{name}}", String(TRAN.row.name));
const REMOVE = () => SHEET()?.querySelector<HTMLElement>(`button[aria-label="${REMOVE_LABEL}"]`) ?? null;
const openSheet = async () => {
  await openSection("with");
  await openProviders();
  await found(SEARCH);
};
const DONE = () =>
  [...document.querySelectorAll<HTMLButtonElement>("[role=dialog] button")].find(
    (b) => b.textContent?.trim() === "Done",
  );
const chips = () =>
  [...document.querySelectorAll('main header [data-region="with"] li[data-chip]')].map((li) =>
    li.textContent.trim(),
  );
const ON_ENTRY = /\/entries\/[0-9a-f-]{36}$/;

const ME = fx.member({ userId: TEST_USER.id, role: "caretaker" });
const me = (role: GroupRole) => ({ ...ME, row: { ...ME.row, role } });
const become = async (device: Device, role: GroupRole) => {
  await device.sync(me(role));
  await device.settle();
};
/** The same, for a test that waits on what it brings (the notice, the sheet closing) anyway. */
const becomeThen = (device: Device, role: GroupRole) => device.sync(me(role));

/** A caretaker's new event from a provider's page, nothing saved. */
const openDraft = async (role: GroupRole = "caretaker") => {
  const device = await renderWithDevice({
    route: PLANNER_ROUTES,
    url: `${NEW_EVENT}&provider=${TRAN.id}`,
    role: null,
    fixtures: [me(role), TRAN, LEE],
  });
  if (role === "caretaker") await found(CHIP);
  return device;
};

/** Stands in for quick entry: opens the new-event page with a draft naming two providers. */
function Launch() {
  const navigate = useNavigate();
  const draft: EventDraft = {
    kind: "event",
    title: "Checkup",
    occurredAt: fromNow(86_400_000),
    allDay: false,
    place: "Room 4",
    providerIds: [TRAN.id, LEE.id],
    timeZone: "America/Los_Angeles",
  };
  const open = () => void navigate(NEW_EVENT, { state: draftState(draft) });
  return (
    <button type="button" data-launch="" onClick={open}>
      Open the draft
    </button>
  );
}
const openQuickDraft = async () => {
  const device = await renderWithDevice({
    route: [{ path: LAUNCH, module: { default: Launch } }, ...PLANNER_ROUTES],
    url: LAUNCH,
    role: null,
    fixtures: [me("caretaker"), TRAN, LEE],
  });
  await userEvent.click(await found(() => document.querySelector<HTMLElement>("[data-launch]")));
  await waitUntil(() => chips().length === 2);
  return device;
};

const typeIn = async (field: () => HTMLElement | null, text: string) => {
  await userEvent.click(await found(field));
  await userEvent.keyboard(text);
};
const events = (device: Device) =>
  device.query<{ title: string; place: string | null }>(
    "SELECT title, place FROM timeline_entry WHERE kind = 'event'",
  );
const linked = async (device: Device) =>
  (await device.query<{ provider_id: string }>("SELECT provider_id FROM timeline_entry_provider")).map(
    (r) => r.provider_id,
  );
const savedUnlinked = async (device: Device, event: { title: string; place?: string | null }) => {
  await expect.poll(() => device.location()).toMatch(ON_ENTRY);
  await device.settle();
  expect(await events(device)).toEqual([{ place: null, ...event }]);
  expect(await linked(device)).toEqual([]);
  expect(chips()).toEqual([]);
  expect(ERROR()).toBeNull();
};

beforeEach(() => fixClock(NOW));
afterEach(() => vi.useRealTimers());

describe("made an Easy helper with a provider on the draft", () => {
  test("the page says it won't have any, and the title being typed saves the event", async () => {
    const device = await openDraft();
    // The draft's editor loads late and takes focus as it does: from the title, that would save the event.
    await waitUntil(() => document.activeElement === EDITOR(), "the editor focused");
    await typeIn(TITLE, "Check");
    await becomeThen(device, "easy_helper");
    await found(LOST);
    expect(chips()).toEqual([]);
    expect(TITLE()?.value).toBe("Check");
    expect(document.activeElement === TITLE()).toBe(true);
    expect(await device.queued()).toEqual([]);

    await userEvent.keyboard("up{Enter}");
    await savedUnlinked(device, { title: "Checkup" });

    // It still says so, until it's put away.
    await userEvent.click(await found(() => LOST()?.querySelector("button")));
    await expect.poll(LOST).toBeNull();
  });

  test("focus on the ⋯ menu goes to the notice; put away before the save, it stays away", async () => {
    const device = await openDraft();
    // The draft's editor loads late and takes focus as it does, even from the ⋯.
    await waitUntil(() => document.activeElement === EDITOR(), "the editor focused");
    await openSection("with");
    (await found(ADD_LINK)).focus();
    await becomeThen(device, "easy_helper");
    const ok = await found(() => LOST()?.querySelector("button"));
    await expect.poll(() => document.activeElement === ok).toBe(true);
    await userEvent.click(ok);
    await expect.poll(LOST).toBeNull();
    await typeIn(TITLE, "Checkup{Enter}");
    await savedUnlinked(device, { title: "Checkup" });
    expect(LOST()).toBeNull();
  });

  for (const { what, el } of [
    { what: "its search", el: SEARCH },
    { what: "a provider's ×", el: REMOVE },
  ])
    test(`focus in the sheet, on ${what}, goes to the notice as the sheet closes`, async () => {
      const device = await openDraft();
      await openSheet();
      (await found(el)).focus();
      await becomeThen(device, "easy_helper");
      await expect.poll(SHEET).toBeNull();
      const ok = await found(() => LOST()?.querySelector("button"));
      await expect.poll(() => document.activeElement === ok).toBe(true);
    });

  test("text typed after saves the event, its text kept; the notice reads in Spanish", async () => {
    const device = await openDraft();
    await become(device, "easy_helper");
    await typeIn(EDITOR, "Bring a blanket");
    await savedUnlinked(device, { title: "Event" });
    expect(EDITOR()?.textContent).toContain("Bring a blanket");
    await expect.poll(async () => (await device.queued()).map((op) => op.type)).toContain("note_update");
    await applyLanguage("es");
    await expect.poll(() => LOST()?.textContent).toContain("profesionales de salud");
    expect(LOST()?.querySelector("button")?.textContent).toBe("Aceptar");
  });

  test("a provider deleted meanwhile is no error either", async () => {
    const device = await openDraft();
    await device.sync({ ...TRAN, row: { ...TRAN.row, deleted_at: fromNow(0) } });
    await become(device, "easy_helper");
    await typeIn(PLACE, "Room 2{Enter}");
    await savedUnlinked(device, { title: "Event", place: "Room 2" });
  });

  test("quick entry's draft saves with its title and place, and neither provider", async () => {
    const device = await openQuickDraft();
    await becomeThen(device, "easy_helper");
    await found(LOST);
    expect(chips()).toEqual([]);
    await typeIn(EDITOR, "Bring the list");
    await savedUnlinked(device, { title: "Checkup", place: "Room 4" });
  });

  test("with a repeat picked too, it saves as one event and says both", async () => {
    const device = await openDraft();
    await userEvent.click(await found(REPEAT));
    await userEvent.selectOptions(await found(PRESET), "weekly");
    await userEvent.click(await found(DONE));
    await becomeThen(device, "easy_helper");
    await found(LOST);
    await found(REPEAT_LOST);
    await typeIn(TITLE, "Checkup{Enter}");
    await savedUnlinked(device, { title: "Checkup" });
    expect((await device.query("SELECT id FROM appointment_series")).length).toBe(0);
  });

  test("the role back before the save: the provider is back, and linked", async () => {
    const device = await openDraft();
    await become(device, "easy_helper");
    await found(LOST);
    await become(device, "caretaker");
    await expect.poll(LOST).toBeNull();
    await expect.poll(chips).toEqual([TRAN.row.name]);
    await typeIn(TITLE, "Checkup{Enter}");
    await expect.poll(() => linked(device)).toEqual([TRAN.id]);
    expect(LOST()).toBeNull();
  });

  test("the role back after the save: nothing linked, and a repeat set then links nothing", async () => {
    const device = await openDraft();
    await become(device, "easy_helper");
    await typeIn(TITLE, "Checkup{Enter}");
    await savedUnlinked(device, { title: "Checkup" });
    await become(device, "caretaker");
    await expect.poll(LOST).toBeNull();
    expect(chips()).toEqual([]);
    await userEvent.click(await found(REPEAT));
    await userEvent.selectOptions(await found(PRESET), "weekly");
    await userEvent.click(await found(DONE));
    await expect.poll(async () => (await device.query("SELECT id FROM appointment_series")).length).toBe(1);
    expect(await linked(device)).toEqual([]);
  });
});

test("the draft opened by an Easy helper says so at once, and saves the event", async () => {
  const device = await openDraft("easy_helper");
  await found(LOST);
  expect(chips()).toEqual([]);
  await typeIn(TITLE, "Checkup{Enter}");
  await savedUnlinked(device, { title: "Checkup" });
});

test("a provider taken off first: nothing is said of one", async () => {
  const device = await openDraft();
  await openSheet();
  await userEvent.click(await found(REMOVE));
  await expect.poll(chips).toEqual([]);
  await userEvent.click(await found(() => SHEET()?.querySelector('button[aria-label="Close"]')));
  await expect.poll(SHEET).toBeNull();
  await become(device, "easy_helper");
  expect(LOST()).toBeNull();
  await typeIn(TITLE, "Checkup{Enter}");
  await savedUnlinked(device, { title: "Checkup" });
});

test("made a viewer, they have nothing to save: nothing is said of a provider", async () => {
  const device = await openDraft();
  await become(device, "viewer");
  expect(LOST()).toBeNull();
  expect(await device.queued()).toEqual([]);
});

test("a caretaker's draft is linked to its provider, and nothing is said", async () => {
  const device = await openDraft();
  expect(LOST()).toBeNull();
  await typeIn(TITLE, "Checkup{Enter}");
  await expect.poll(() => linked(device)).toEqual([TRAN.id]);
  await expect.poll(chips).toEqual([TRAN.row.name]);
  expect(LOST()).toBeNull();
});
