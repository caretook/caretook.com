import { entryMembers as words } from "@caretook/data/i18n";
import { entryProviderId } from "@caretook/data/schema";
import { beforeEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { clearToasts } from "~/components/ui";
import { applyLanguage } from "~/lib/i18n/language";
import { renderWithDevice } from "../../../../../test/device";
import { at, entryMember, entryNeed, fx, hoursAgo } from "../../../../../test/fixtures";
import { found, waitUntil } from "../../../../../test/found";
import {
  ADD_LINK,
  ALVAREZ,
  chips,
  closeSheet,
  CORNERSTONE,
  directory,
  ENTRY_TITLE,
  entryUrl,
  GROUP,
  MARIA,
  MERCY,
  NOTES,
  option,
  PATEL,
  pick,
  PICKER,
  PROVIDER_ROUTES,
  providerUrl,
  SECOND_GROUP,
  secondGroup,
  SHEET,
  suggested,
  suggestion,
  SUGGESTIONS,
  WESTSIDE,
  WITH,
} from "../providers/providerWorld";

// The entry page's With row on the test device: the People button and the
// sheet it opens (its tabs, Escape, focus, linking from it), chips that open
// the provider, the same link from another device making one chip, a deleted
// provider's greyed chip, who has the button, and suggestions (a named
// clinician first, a title used before, recent links; one row at 420, wrapping
// at 1280). The device is offline throughout, so it's all the offline With row
// too. What the sheet's parts do is their own files' (people/). The ranking is
// providerSuggestions.test.ts's; links reaching another device are
// roundtrip.mjs's sync matrix (6b).

const { roles, remove, sheet } = words.text;
const named = (text: string, name: string) => text.replace("{{name}}", name);

const NEW_NOTE = `/app/groups/${GROUP}/entries/new?kind=note`;
const NEW_EVENT = `/app/groups/${GROUP}/entries/new?kind=event`;
const VISIT = fx.event({ title: "Heart check", occurredAt: hoursAgo(5) });

const open = (url: string, options: Partial<Parameters<typeof renderWithDevice>[0]> = {}) =>
  renderWithDevice({ route: PROVIDER_ROUTES, url, fixtures: [directory(), VISIT], ...options });

type Device = Awaited<ReturnType<typeof open>>;
const linkedIds = async (device: Device, entryId: string) =>
  (
    await device.query<{ provider_id: string }>(
      "SELECT provider_id FROM timeline_entry_provider WHERE entry_id = ? ORDER BY provider_id",
      [entryId],
    )
  ).map((r) => r.provider_id);
const ON_ENTRY = /\/entries\/[0-9a-f-]{36}$/;
const idOf = (path: string) => path.split("/").at(-1)!;

const UPCOMING = fx.event({ title: "Walk by the river", occurredAt: hoursAgo(-24) });
const CANCELLED = fx.event({ title: "Picnic", occurredAt: hoursAgo(-24), cancelledAt: at() });
const NOTE = fx.note({ text: "Quiet morning", occurredAt: hoursAgo(4) });
const ENTRIES = [directory(), VISIT, UPCOMING, CANCELLED, NOTE];
const tabs = () => [...(SHEET()?.querySelectorAll("[role=tab]") ?? [])].map((tab) => tab.textContent.trim());
const tab = (name: string) => page.getByRole("tab", { name, exact: true });
const openSheet = async () => {
  await userEvent.click(await found(ADD_LINK));
  await found(PICKER);
};
const focusedOn = (el: () => Element | null) =>
  expect.poll(() => !!el() && document.activeElement === el()).toBe(true);
const REMOVE = (name: string) => () =>
  SHEET()?.querySelector<HTMLElement>(`button[aria-label="${named(sheet.list.remove, name)}"]`) ?? null;

beforeEach(clearToasts);

describe("the People button", () => {
  for (const { what, url, want } of [
    { what: "an upcoming event", url: entryUrl(UPCOMING.id), want: [sheet.list.title, sheet.needs.title] },
    { what: "a past event", url: entryUrl(VISIT.id), want: [] },
    { what: "a cancelled event", url: entryUrl(CANCELLED.id), want: [] },
    { what: "a note", url: entryUrl(NOTE.id), want: [] },
  ])
    test(`${what}: one button opens the sheet (${want.length || "no"} tabs), and Close returns focus to it`, async () => {
      const device = await open(url, { fixtures: ENTRIES });
      await found(ADD_LINK);
      expect(WITH()?.querySelectorAll("[data-people-button]")).toHaveLength(1);
      expect(WITH()?.querySelector("input, [data-add-provider-link]")).toBeNull();
      await openSheet();
      expect(page.getByRole("dialog", { name: sheet.list.title }).query()).not.toBeNull();
      expect(tabs()).toEqual(want);
      await closeSheet();
      await focusedOn(ADD_LINK);
      expect(await device.queued()).toEqual([]);
    });

  for (const role of ["viewer", "easy_helper", "easy_viewer"] as const)
    test(`${role}: the chips, and no button`, async () => {
      await open(entryUrl(VISIT.id), {
        role,
        fixtures: [ENTRIES, fx.link(VISIT.id, PATEL.id), fx.link(VISIT.id, CORNERSTONE.id)],
      });
      await waitUntil(() => chips().length === 2, "the chips");
      expect(chips().every((c) => !c.remove && !!c.href === (role === "viewer"))).toBe(true);
      expect(ADD_LINK()).toBeNull();
    });

  test("a viewer of an entry with nobody: no row", async () => {
    await open(entryUrl(VISIT.id), { role: "viewer" });
    await waitUntil(() => !!NOTES());
    expect(WITH()?.textContent ?? "").toBe("");
  });

  test("an Undo refused once the sheet is closed says so by the button, until it opens again", async () => {
    const device = await open(entryUrl(UPCOMING.id), {
      fixtures: [ENTRIES, fx.link(UPCOMING.id, PATEL.id)],
    });
    await openSheet();
    await userEvent.click(await found(REMOVE(String(PATEL.row.name))));
    await waitUntil(() => chips().length === 0, "the chip gone");
    await closeSheet();
    await device.sync({ ...PATEL, row: { ...PATEL.row, deleted_at: at() } });
    const toast = page.getByRole("alertdialog", { name: named(remove.removed, String(PATEL.row.name)) });
    await userEvent.click(toast.getByRole("button", { name: "Undo" }));
    const ERROR = () => WITH()?.querySelector('[role="alert"]:not(:empty)') ?? null;
    await found(ERROR);
    expect(await linkedIds(device, UPCOMING.id)).toEqual([]);
    await openSheet();
    expect(ERROR()).toBeNull();
  });
});

describe("the sheet's Roles needed tab", () => {
  const GROUPS = ["going", "driver", "phoneSupport"] as const;
  const FILL = () => SHEET()?.querySelector<HTMLElement>("[data-need-role=driver] [data-fill-need]") ?? null;
  const INPUT = () => SHEET()?.querySelector<HTMLElement>("[data-person-picker] input") ?? null;
  const LIST = () => document.querySelector('[role="listbox"]');
  const openTab = async (name: string) => {
    await openSheet();
    await userEvent.click(tab(name));
  };

  test("on a draft, opening it stores nothing; the first tick saves the event, the sheet still open", async () => {
    const start = encodeURIComponent(hoursAgo(-48));
    const device = await open(`${NEW_EVENT}&at=${start}`);
    await openTab(sheet.needs.title);
    expect(await device.queued()).toEqual([]);
    await userEvent.click(page.getByRole("checkbox", { name: roles.driver, exact: true }));
    await found(FILL);
    await expect.poll(() => device.location()).toMatch(ON_ENTRY);
    expect(tab(sheet.needs.title).element().getAttribute("aria-selected")).toBe("true");
  });

  for (const list of ["open", "closed"])
    test(`Escape in a "Fill it" picker, its list ${list}, closes the picker and not the sheet`, async () => {
      await open(entryUrl(UPCOMING.id), { fixtures: [ENTRIES, entryNeed(UPCOMING.id, "driver")] });
      await openTab(sheet.needs.title);
      await userEvent.click(await found(FILL));
      await focusedOn(INPUT);
      await found(LIST);
      if (list === "closed") {
        // A scroll closes the list alone.
        document.dispatchEvent(new Event("scroll"));
        await expect.poll(LIST).toBeNull();
        expect(INPUT()).not.toBeNull();
      }
      await userEvent.keyboard("{Escape}");
      await expect.poll(INPUT).toBeNull();
      await focusedOn(FILL);
      expect(document.querySelector("[data-closing]")).toBeNull();
      // Nothing left to close but the sheet.
      await userEvent.keyboard("{Escape}");
      await waitUntil(() => !SHEET(), "the sheet, closed");
      await focusedOn(ADD_LINK);
    });

  test("at a phone's width, in Spanish, long names wrap inside the sheet", async () => {
    const people = GROUPS.flatMap((role) =>
      ["Maximiliana Fernández de la Vega y Castellanos", "Tío Bartolomé", "Ana"].map((name) =>
        entryMember(UPCOMING.id, role, { name }),
      ),
    );
    await open(entryUrl(UPCOMING.id), {
      width: 360,
      fixtures: [ENTRIES, GROUPS.map((role) => entryNeed(UPCOMING.id, role)), people],
    });
    await applyLanguage("es");
    await openSheet();
    await userEvent.click(page.getByRole("tab").nth(1));
    const rows = () => [...(SHEET()?.querySelectorAll<HTMLElement>("[data-need-role]") ?? [])];
    await waitUntil(() => rows().length === 3 && rows().every((r) => r.querySelectorAll("li").length === 3));
    const panel = await found(() => document.querySelector('[data-sheet="panel"]'));
    expect(panel.scrollWidth).toBeLessThanOrEqual(panel.clientWidth);
    for (const row of rows()) {
      const edge = row.getBoundingClientRect().right;
      for (const chip of row.querySelectorAll("li"))
        expect(chip.getBoundingClientRect().right).toBeLessThanOrEqual(edge + 0.5);
      for (const label of row.querySelectorAll("label"))
        expect(label.scrollWidth).toBeLessThanOrEqual(label.clientWidth + 1);
    }
    await applyLanguage("en");
  });
});

describe("linking", () => {
  test("on a new note's draft: opening the sheet stores nothing; linking saves the note and keeps the editor (the same element)", async () => {
    const device = await open(NEW_NOTE);
    await waitUntil(() => !!NOTES() && !!ADD_LINK(), "the draft's With row");
    expect(chips()).toEqual([]);
    const editor = NOTES();
    await openSheet();
    expect(await device.queued()).toEqual([]);

    await pick("patel", "Dr. Samuel Patel");
    await expect.poll(() => device.location()).toMatch(ON_ENTRY);
    const id = idOf(device.location());
    await waitUntil(() => chips().length === 1, "the chip");
    expect(NOTES()).toBe(editor);
    expect(
      (await device.query<{ kind: string }>("SELECT kind FROM timeline_entry WHERE id = ?", [id]))[0]?.kind,
    ).toBe("note");
    expect(await linkedIds(device, id)).toEqual([PATEL.id]);
    await closeSheet();
    await focusedOn(ADD_LINK);
  });

  test("two providers on an event: each chip opens the provider's page and has no ×; removing one in the sheet deletes its link", async () => {
    const device = await open(entryUrl(VISIT.id));
    await pick("cardio", "Dr. Samuel Patel");
    await waitUntil(() => chips().length === 1);
    await pick("cornerstone", "Cornerstone Pharmacy");
    await waitUntil(() => chips().length === 2, "two chips");
    expect(await linkedIds(device, VISIT.id)).toEqual([CORNERSTONE.id, PATEL.id].sort());
    for (const chip of chips()) {
      expect(chip.href).toBe(providerUrl(chip.id));
      expect(chip.remove || chip.muted).toBe(false);
    }

    await userEvent.click(await found(REMOVE("Cornerstone Pharmacy")));
    await waitUntil(() => chips().length === 1, "one chip left");
    expect(chips()[0]?.text).toBe("Dr. Samuel Patel");
    expect(await linkedIds(device, VISIT.id)).toEqual([PATEL.id]);
    // Linked then unlinked before uploading: the queue holds the PUT and the DELETE, in order.
    const cornerstoneLink = entryProviderId(VISIT.id, CORNERSTONE.id);
    expect((await device.queued()).filter((w) => w.id === cornerstoneLink).map((w) => w.op)).toEqual([
      "PUT",
      "DELETE",
    ]);
    await closeSheet();
    await userEvent.click(await found(() => WITH()?.querySelector(`li[data-chip="${PATEL.id}"] a`)));
    await expect.poll(() => device.location()).toBe(providerUrl(PATEL.id));
  });

  test("a new name: added as a clinician and linked in one write (the provider queued before its link), staying on the entry", async () => {
    const device = await open(entryUrl(VISIT.id));
    await pick("Dr. Rosa Lin", named(sheet.search.addProvider, "Dr. Rosa Lin"));
    await waitUntil(() => chips().some((c) => c.text === "Dr. Rosa Lin"), "the new chip");
    const [made] = await device.query<{ id: string; type: string }>(
      "SELECT id, type FROM provider WHERE name = 'Dr. Rosa Lin'",
    );
    expect(made?.type).toBe("clinician");
    expect(await linkedIds(device, VISIT.id)).toEqual([made!.id]);
    expect(device.location()).toBe(entryUrl(VISIT.id));
    const order = (await device.queued())
      .filter((w) => w.type === "provider" || w.type === "timeline_entry_provider")
      .map((w) => [w.op, w.type, w.id]);
    expect(order).toEqual([
      ["PUT", "provider", made!.id],
      ["PUT", "timeline_entry_provider", entryProviderId(VISIT.id, made!.id)],
    ]);
  });

  test("the same provider linked here and on another device is one link and one chip (its id comes from the pair)", async () => {
    const device = await open(entryUrl(VISIT.id));
    await pick("westside", "Westside Family Medicine");
    await waitUntil(() => chips().length === 1);
    await device.sync(fx.link(VISIT.id, WESTSIDE.id, { createdBy: "another-member" }));
    await device.settle();
    expect(chips().map((c) => c.text)).toEqual(["Westside Family Medicine"]);
    expect(await linkedIds(device, VISIT.id)).toEqual([WESTSIDE.id]);
  });

  test("a provider deleted on another device: its chip is greyed “Removed provider” and not a link, scrubbed or not; the entry is otherwise unchanged", async () => {
    const device = await open(entryUrl(VISIT.id), {
      fixtures: [directory(), VISIT, fx.link(VISIT.id, PATEL.id), fx.link(VISIT.id, MARIA.id)],
    });
    await waitUntil(() => chips().length === 2);
    const title = document.querySelector<HTMLElement>("main h1, main header input")?.outerHTML;
    // The same row, deleted (soft) elsewhere.
    await device.sync({ ...MARIA, row: { ...MARIA.row, deleted_at: at() } });
    await device.settle();
    const gone = chips().find((c) => c.id === MARIA.id)!;
    expect(gone).toMatchObject({ text: "Removed provider", href: null, muted: true });
    expect(chips().length).toBe(2);
    // Scrubbed by the delete: the name is gone too.
    await device.sync({ ...MARIA, row: { ...MARIA.row, name: "", deleted_at: at() } });
    await device.settle();
    expect(chips().find((c) => c.id === MARIA.id)).toMatchObject({
      text: "Removed provider",
      href: null,
      muted: true,
    });
    expect(document.querySelector<HTMLElement>("main h1, main header input")?.outerHTML).toBe(title);
    expect(NOTES()).not.toBeNull();
  });
});

describe("suggestions", () => {
  /** A new draft of `kind` with `title` typed (not saved). */
  const draft = async (kind: "note" | "event", title: string, options = {}) => {
    const device = await open(kind === "note" ? NEW_NOTE : NEW_EVENT, options);
    await waitUntil(() => !!NOTES() && !!ENTRY_TITLE(), "the draft");
    if (title) {
      await userEvent.click(await found(ENTRY_TITLE));
      await userEvent.keyboard(title);
    }
    return device;
  };
  const layout = () => {
    const ul = SUGGESTIONS()!.querySelector("ul")!;
    const items = [...ul.children];
    const style = getComputedStyle(ul);
    const chip = items[0]!.getBoundingClientRect().height;
    return {
      chips: items.length,
      rows: new Set(items.map((li) => Math.round(li.getBoundingClientRect().top))).size,
      wrap: style.flexWrap,
      overflowX: style.overflowX,
      fitsOneRow: SUGGESTIONS()!.getBoundingClientRect().height < chip * 1.6,
      clipped: ul.scrollWidth > ul.clientWidth + 1,
    };
  };

  test("a title naming a clinician suggests them first; at 420 the chips stay on one scrolling row, at 1280 every one shows, wrapping (B-72)", async () => {
    // Recent links to five others, so there are more chips than fit a phone's row.
    const CALL = fx.note({ occurredAt: hoursAgo(2), text: "Checked in" });
    const recent = [WESTSIDE, CORNERSTONE, MARIA, ALVAREZ, MERCY].map((p) =>
      fx.link(CALL.id, p.id, { createdAt: hoursAgo(2) }),
    );
    await draft("event", "Dr. Patel follow-up", { fixtures: [directory(), VISIT, CALL, recent] });
    await waitUntil(() => suggested()[0] === "Dr. Samuel Patel", "Dr. Patel first");
    expect(suggested().length).toBe(5);
    const phone = layout();
    expect(phone).toMatchObject({ rows: 1, wrap: "nowrap", overflowX: "auto", fitsOneRow: true });

    await page.viewport(1280, 900);
    await waitUntil(() => layout().wrap === "wrap", "wrapping at 1280");
    expect(layout()).toMatchObject({ chips: phone.chips, overflowX: "visible", clipped: false });
  });

  test("one tap after the title saves the event with its title and links the clinician; the suggestions go once linked", async () => {
    const device = await draft("event", "Dr. Patel follow-up");
    await waitUntil(() => !!suggestion("Dr. Samuel Patel"), "the suggestion");
    await userEvent.click(await found(() => suggestion("Dr. Samuel Patel")));
    await expect.poll(() => device.location()).toMatch(ON_ENTRY);
    const id = idOf(device.location());
    await waitUntil(() => chips().length === 1, "the chip");
    expect(await linkedIds(device, id)).toEqual([PATEL.id]);
    expect(
      (await device.query<{ title: string }>("SELECT title FROM timeline_entry WHERE id = ?", [id]))[0]
        ?.title,
    ).toBe("Dr. Patel follow-up");
    expect(SUGGESTIONS()).toBeNull();
  });

  test("a title used before suggests the providers linked to it, first", async () => {
    await draft("event", "Pharmacy pickup");
    const firstTwo = () => suggested().slice(0, 2).sort();
    await waitUntil(
      () => JSON.stringify(firstTwo()) === JSON.stringify(["Cornerstone Pharmacy", "Dr. Samuel Patel"]),
      "the pickup's providers first",
    );
  });

  test("with nothing to match, recently linked providers are suggested (at most 5)", async () => {
    const CALL = fx.note({ occurredAt: hoursAgo(2), text: "Checked in" });
    await draft("note", "", {
      fixtures: [directory(), VISIT, CALL, fx.link(CALL.id, MARIA.id, { createdAt: hoursAgo(2) })],
    });
    await waitUntil(() => suggested().includes("Maria Reyes"), "a recent link");
    expect(suggested().length).toBeLessThanOrEqual(5);
  });
});

describe("other groups' providers in the sheet", () => {
  /** Another group's practice and its clinician (fictional). */
  const HARBOR = fx.provider({
    groupId: SECOND_GROUP.id,
    type: "practice",
    name: "Harbor Clinic",
    phones: [{ label: "Front desk", number: "(555) 010-1100" }],
  });
  const OKAFOR = fx.provider({
    groupId: SECOND_GROUP.id,
    name: "Dr. Nia Okafor",
    specialty: "Geriatrics",
    practiceId: HARBOR.id,
  });
  const OTHERS = [secondGroup(), HARBOR, OKAFOR];

  test("picking one copies it with its practice and links the copy, whose chip opens this group's page", async () => {
    const device = await open(entryUrl(VISIT.id), { fixtures: [directory(), VISIT, ...OTHERS] });
    await openSheet();
    await userEvent.fill(await found(PICKER), "dr");
    await userEvent.click(await found(() => option("Dr. Nia Okafor")));
    await waitUntil(() => chips().length === 1, "the chip");
    const copied = await device.query<{ id: string; name: string; practice_id: string | null }>(
      "SELECT id, name, practice_id FROM provider WHERE group_id = ? AND name IN ('Dr. Nia Okafor', 'Harbor Clinic') ORDER BY name",
      [GROUP],
    );
    const [copy, practice] = copied;
    expect(copied.map((p) => p.name)).toEqual(["Dr. Nia Okafor", "Harbor Clinic"]);
    expect([copy?.id, practice?.id]).not.toContain(OKAFOR.id);
    expect(copy?.practice_id).toBe(practice!.id);
    expect(await linkedIds(device, VISIT.id)).toEqual([copy!.id]);
    // One write: the practice, the clinician, then the link.
    const order = (await device.queued())
      .filter((w) => w.type === "provider" || w.type === "timeline_entry_provider")
      .map((w) => w.id);
    expect(order).toEqual([practice!.id, copy!.id, entryProviderId(VISIT.id, copy!.id)]);

    expect(chips()[0]).toMatchObject({ id: copy!.id, text: "Dr. Nia Okafor", href: providerUrl(copy!.id) });
    await closeSheet();
    await userEvent.click(await found(() => WITH()?.querySelector(`li[data-chip="${copy?.id}"] a`)));
    await expect.poll(() => device.location()).toBe(providerUrl(copy!.id));
  });
});
