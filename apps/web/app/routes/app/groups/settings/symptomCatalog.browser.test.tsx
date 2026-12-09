import type { DeviceRoute } from "../../../../../test/device";
import type { GroupRole } from "../../../../../test/fixtures";

import { members } from "@caretook/data/i18n";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import * as settingsIndex from "./index/route";
import * as settingsLayout from "./layout/route";
import * as symptomsPage from "./symptoms/route";
import { rows, TIMELINE_ROUTES } from "../timeline/timelineWorld";
import { apiCalls } from "../../../../../test/api";
import { renderWithDevice } from "../../../../../test/device";
import { at, fx, symptomType, TEST_GROUP } from "../../../../../test/fixtures";
import { found } from "../../../../../test/found";

// The Symptoms page in group settings: the
// group's symptoms A to Z with a live count of the live entries using each,
// then an Archived section; a merged symptom (a tombstone) isn't listed.
// Writers archive and unarchive through the API (the test's `api`
// handlers), and the row moves once the change syncs back; a viewer sees the
// lists only; offline, a tap says it needs a connection. Who may is
// groupSettings.test.ts's `symptomCatalogAccess`; what the server decides is
// syncSymptomTypes.int.test.ts's. Owners delete a symptom into another
// active one: the dialog names both and how many
// entries move, `replace` runs online, and the row leaves once its tombstone
// syncs back. A symptom's count links to the timeline filtered to it
// (plain text at 0).

const BASE = "/app/groups/:groupId/settings";
const ROUTES: DeviceRoute[] = [
  {
    path: BASE,
    module: settingsLayout,
    children: [
      { path: BASE, id: "group-settings-index", module: settingsIndex },
      { path: `${BASE}/symptoms`, module: symptomsPage },
    ],
  },
  ...TIMELINE_ROUTES,
];
const SETTINGS = `/app/groups/${TEST_GROUP.id}/settings`;
const SYMPTOMS = `${SETTINGS}/symptoms`;

const minutesAgo = (m: number) => at(new Date(Date.now() - m * 60_000));
const NAUSEA = symptomType("Nausea");
const KNEE = symptomType("Sore knee");
const DIZZY = symptomType("Dizziness", { archivedAt: minutesAgo(60) });
const MERGED = symptomType("Head ache", { replacedById: symptomType("Headache").id });
const fixtures = [
  NAUSEA,
  KNEE,
  DIZZY,
  MERGED,
  fx.symptom({ occurredAt: minutesAgo(10), name: "Nausea", severity: 4 }),
  fx.symptom({ occurredAt: minutesAgo(20), name: "Nausea", severity: 2 }),
  // A deleted entry isn't counted.
  fx.symptom({ occurredAt: minutesAgo(30), name: "Nausea", deletedAt: minutesAgo(1) }),
  fx.symptom({ occurredAt: minutesAgo(40), name: "Dizziness", severity: 5 }),
];

const open = (
  role: GroupRole = "caretaker",
  api?: Record<string, (input: unknown) => unknown>,
  url = SYMPTOMS,
) => renderWithDevice({ route: ROUTES, url, role, fixtures, api });

const LIST = (which: "active" | "archived") =>
  document.querySelector<HTMLElement>(`main [data-symptom-list="${which}"]`);
const listed = (which: "active" | "archived") =>
  [...(LIST(which)?.querySelectorAll("[data-symptom-row]") ?? [])].map((r) =>
    [
      r.querySelector("[data-symptom-name]")?.textContent?.trim(),
      r.querySelector("[data-symptom-entries]")?.textContent?.trim(),
    ].join(" · "),
  );
const buttonsIn = (el: Element | null) => el?.querySelectorAll("button").length ?? 0;
const DIALOG = () => document.querySelector<HTMLDialogElement>("dialog[open]");

// A second spelling to delete into "Nausea", with two live entries.
const NAUSEOUS = symptomType("Nauseous");
const NAUSEOUS_ENTRIES = [
  { id: crypto.randomUUID(), occurredAt: minutesAgo(15), severity: 3 },
  { id: crypto.randomUUID(), occurredAt: minutesAgo(25), severity: 1 },
];
const nauseousEntries = (name: string) => NAUSEOUS_ENTRIES.map((v) => fx.symptom({ ...v, name }));
const openWithNauseous = (role: GroupRole, api?: Record<string, (input: unknown) => unknown>) =>
  renderWithDevice({
    route: ROUTES,
    url: SYMPTOMS,
    role,
    fixtures: [...fixtures, NAUSEOUS, ...nauseousEntries("Nauseous")],
    api,
  });

/** Opens Delete on "Nauseous" and picks "Nausea" to take its place. */
const deleteNauseousIntoNausea = async () => {
  await found(() => LIST("active"));
  await userEvent.click(page.getByRole("button", { name: "Delete Nauseous" }));
  await found(DIALOG);
  const confirm = page.getByRole("button", { name: "Delete symptom" });
  await expect.element(confirm).toBeDisabled();
  // The placeholder first (no value), then the other symptoms.
  expect(
    [...(DIALOG()?.querySelectorAll("option") ?? [])].map((o) => (o.value ? o.textContent : "")),
  ).toEqual(["", "Nausea", "Sore knee"]);
  await userEvent.selectOptions(page.getByRole("combobox", { name: "Replace with" }), "Nausea");
  return confirm;
};

describe("the Symptoms page", () => {
  const countOf = (id: string) =>
    document.querySelector<HTMLElement>(`[data-symptom-row="${id}"] [data-symptom-entries]`);

  test("a viewer: the settings list opens the page; active symptoms A to Z with live counts, then Archived, no merged one, no controls; a count links to the timeline filtered to that symptom (plain text at 0) and following it filters", async () => {
    const device = await open("viewer", undefined, SETTINGS);
    const item = await found(() => document.querySelector<HTMLElement>('[data-settings-item="symptoms"]'));
    expect(item.textContent).toContain("Symptoms");
    await userEvent.click(item);
    await expect.poll(device.location).toBe(SYMPTOMS);
    await expect.element(page.getByRole("heading", { level: 1, name: "Symptoms" })).toBeVisible();
    await found(() => LIST("active"));
    expect(listed("active")).toEqual(["Nausea · 2 entries", "Sore knee · 0 entries"]);
    expect(listed("archived")).toEqual(["Dizziness · 1 entry"]);
    await expect.element(page.getByRole("heading", { name: "Archived" })).toBeVisible();
    expect(document.querySelector(`[data-symptom-row="${MERGED.id}"]`)).toBeNull();
    expect(buttonsIn(LIST("active"))).toBe(0);
    expect(buttonsIn(LIST("archived"))).toBe(0);

    const nausea = countOf(NAUSEA.id)!;
    expect(nausea.tagName).toBe("A");
    expect(nausea.getAttribute("href")).toBe(
      `/app/groups/${TEST_GROUP.id}/timeline?kind=symptom&symptom=${NAUSEA.id}`,
    );
    expect(countOf(DIZZY.id)?.getAttribute("href")).toBe(
      `/app/groups/${TEST_GROUP.id}/timeline?kind=symptom&symptom=${DIZZY.id}`,
    );
    const knee = countOf(KNEE.id)!;
    expect(knee.tagName).toBe("SPAN");
    expect(knee.textContent).toBe("0 entries");
    expect(LIST("active")?.querySelector(`[data-symptom-row="${KNEE.id}"] a`)).toBeNull();

    // Another device logs one: the count follows.
    await device.sync([fx.symptom({ occurredAt: minutesAgo(5), name: "Sore knee" })]);
    await device.settle();
    await expect.poll(() => listed("active")).toEqual(["Nausea · 2 entries", "Sore knee · 1 entry"]);

    await userEvent.click(page.getByRole("link", { name: "2 entries of Nausea, on the timeline" }));
    await expect
      .poll(device.location)
      .toBe(`/app/groups/${TEST_GROUP.id}/timeline?kind=symptom&symptom=${NAUSEA.id}`);
    await expect.poll(() => rows().length).toBe(2);
    expect(rows().every((li) => /nausea/i.test(li.textContent ?? ""))).toBe(true);
    await expect.element(page.getByRole("button", { name: "Nausea: clear this filter" })).toBeVisible();
  });

  test("a caretaker archives one: it moves to Archived after sync, and Unarchive moves it back; no Delete", async () => {
    const calls = apiCalls();
    const device = await openWithNauseous(
      "caretaker",
      calls.record({
        "timeline.symptomTypes.archive": () => ({ ...NAUSEA.row, archived_at: new Date().toISOString() }),
        "timeline.symptomTypes.unarchive": () => ({ ...NAUSEA.row, archived_at: null }),
      }),
    );
    await found(() => LIST("active"));
    expect(document.querySelector("[data-symptom-delete]")).toBeNull();

    await userEvent.click(page.getByRole("button", { name: "Archive Nausea" }));
    await expect
      .poll(() => calls.of("timeline.symptomTypes.archive"))
      .toEqual([{ groupId: TEST_GROUP.id, id: NAUSEA.id }]);
    await device.sync([symptomType("Nausea", { archivedAt: minutesAgo(0) })]);
    await device.settle();
    await expect.poll(() => listed("active")).toEqual(["Nauseous · 2 entries", "Sore knee · 0 entries"]);
    expect(listed("archived")).toEqual(["Dizziness · 1 entry", "Nausea · 2 entries"]);

    await userEvent.click(page.getByRole("button", { name: "Unarchive Nausea" }));
    await expect
      .poll(() => calls.of("timeline.symptomTypes.unarchive"))
      .toEqual([{ groupId: TEST_GROUP.id, id: NAUSEA.id }]);
    await device.sync([symptomType("Nausea", { archivedAt: null })]);
    await device.settle();
    await expect
      .poll(() => listed("active"))
      .toEqual(["Nausea · 2 entries", "Nauseous · 2 entries", "Sore knee · 0 entries"]);
    expect(listed("archived")).toEqual(["Dizziness · 1 entry"]);
  });

  test("offline, a tap and the delete dialog say they need a connection and nothing moves", async () => {
    await openWithNauseous("owner");
    await found(() => LIST("active"));
    await userEvent.click(page.getByRole("button", { name: "Archive Nausea" }));
    const row = LIST("active")!.querySelector(`[data-symptom-row="${NAUSEA.id}"]`)!;
    await expect.poll(() => row.textContent).toContain(members.text.offline);
    const all = ["Nausea · 2 entries", "Nauseous · 2 entries", "Sore knee · 0 entries"];
    expect(listed("active")).toEqual(all);

    const confirm = await deleteNauseousIntoNausea();
    await userEvent.click(confirm);
    await expect.poll(() => DIALOG()?.textContent).toContain(members.text.offline);
    expect(listed("active")).toEqual(all);
  });
});

describe("deleting a symptom", () => {
  test('an owner deletes "Nauseous" into "Nausea": the count moves, and the row leaves after sync', async () => {
    const calls = apiCalls();
    const device = await openWithNauseous(
      "owner",
      calls.record({ "timeline.symptomTypes.replace": () => ({ moved: 2 }) }),
    );
    expect(listed("active")).toEqual(["Nausea · 2 entries", "Nauseous · 2 entries", "Sore knee · 0 entries"]);

    const confirm = await deleteNauseousIntoNausea();
    expect(DIALOG()?.querySelector("h2")?.textContent).toContain("Nauseous");
    expect(DIALOG()?.textContent).toMatch(/\b2 entries\b/);
    await userEvent.click(confirm);
    await expect
      .poll(() => calls.of("timeline.symptomTypes.replace"))
      .toEqual([{ groupId: TEST_GROUP.id, id: NAUSEOUS.id, replacementId: NAUSEA.id }]);
    await expect.poll(DIALOG).toBeNull();

    // The server's change syncs back: a tombstone, and its entries on "Nausea".
    await device.sync([symptomType("Nauseous", { replacedById: NAUSEA.id }), ...nauseousEntries("Nausea")]);
    await device.settle();
    await expect.poll(() => listed("active")).toEqual(["Nausea · 4 entries", "Sore knee · 0 entries"]);
  });
});
