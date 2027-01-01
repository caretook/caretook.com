import type { Fixture, GroupRole } from "../../../../../test/fixtures";
import type { DeviceOptions, DeviceRoute } from "../../../../../test/device";
import type { AuthorAvatars } from "@caretook/data/schema";

import { useNavigate, useParams } from "react-router";
import { userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../../../test/device";
import { found, waitUntil } from "../../../../../test/found";
import { getByCss } from "../../../../../test/locators";
import { at, fx, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import { cacheSettings } from "~/lib/app-shell/me";
import * as editSheet from "./edit/route";
import * as newSheet from "./new/route";
import * as timeline from "./route";
import * as timelineWithBox from "./timelineWithBox";

// The timeline's component tests share one fictional world: a few days of
// every kind of entry by two people, providers linked to events, and older
// filler for paging. What phase2.mjs used to check against the seeds, against
// rows this file controls. Only `*.browser.test.tsx` files import it.

export const minutesAgo = (m: number) => at(new Date(Date.now() - m * 60_000));
const daysAgo = (d: number, hour = 10) => {
  const t = new Date();
  t.setDate(t.getDate() - d);
  t.setHours(hour, 0, 0, 0);
  return at(t);
};

export const SAM = fx.person({ name: "Sam Okafor", role: "caretaker" });
export const LONG_TEXT =
  "Slept from ten until six with one waking at three. Asked about the garden twice and wanted to see the tomatoes. " +
  "Ate most of breakfast, half a banana and some toast with jam, and drank a full glass of water before the walk.";

/** The providers on the two events (two names, then two and "+1"). */
const lark = fx.provider({ name: "Dr. Mira Lark" });
const pharmacy = fx.provider({ name: "Corner Pharmacy", type: "pharmacy", specialty: null });
const tran = fx.provider({ name: "Dr. Ana Tran", specialty: "Cardiology" });

export const PHARMACY_PICKUP = fx.event({
  title: "Pharmacy pickup",
  occurredAt: minutesAgo(20),
  text: "Picked up the refill.",
});
export const PRIMARY_VISIT = fx.event({
  title: "Primary care visit",
  occurredAt: minutesAgo(25),
  createdBy: SAM.id,
  text: "Blood pressure looks better.",
});
export const LONG_NOTE = fx.note({ occurredAt: minutesAgo(10), text: LONG_TEXT });
export const SAM_SYMPTOM = fx.symptom({
  name: "Dizzy when standing",
  severity: 4,
  occurredAt: minutesAgo(15),
  createdBy: SAM.id,
});
export const BP = fx.vital({
  occurredAt: minutesAgo(30),
  readings: [
    { type: "bloodPressure", systolic: 128, diastolic: 82 },
    { type: "heartRate", value: 66 },
  ],
} as never);

/** Older filler, alternating kinds and authors, one a few hours apart: `count` entries before today. */
const filler = (count: number) =>
  Array.from({ length: count }, (_, i) => {
    const occurredAt = daysAgo(1 + Math.floor(i / 6), 8 + (i % 6) * 2);
    const createdBy = i % 2 ? SAM.id : TEST_USER.id;
    if (i % 3 === 0) return fx.note({ occurredAt, createdBy, text: `Older note ${i}` });
    if (i % 3 === 1) return fx.symptom({ occurredAt, createdBy: SAM.id, name: `Older symptom ${i}` });
    return fx.vital({ occurredAt, createdBy, readings: [{ type: "heartRate", value: 60 + (i % 20) }] });
  });

/** The today entries (5) and their providers, then `older` filler entries. */
export const world = (older = 40): Fixture[] => [
  SAM,
  lark,
  pharmacy,
  tran,
  LONG_NOTE,
  SAM_SYMPTOM,
  PHARMACY_PICKUP,
  PRIMARY_VISIT,
  BP,
  fx.link(PHARMACY_PICKUP.id, lark.id),
  fx.link(PHARMACY_PICKUP.id, pharmacy.id),
  fx.link(PRIMARY_VISIT.id, lark.id),
  fx.link(PRIMARY_VISIT.id, pharmacy.id),
  fx.link(PRIMARY_VISIT.id, tran.id),
  ...filler(older),
];
export const TODAY_COUNT = 5;

/** An owner of a month, so they set the group up. */
export const EARLIER_OWNER = fx.person({ name: "Robin Vale", role: "owner" });
/**
 * Your membership of an hour: invited, with `EARLIER_OWNER` in the fixtures. Open
 * the device with `role: null`, so there is no other membership of yours.
 */
export const invitedHere = (role: GroupRole = "caretaker") =>
  fx.member({ userId: TEST_USER.id, role, createdAt: new Date(Date.now() - 3_600_000).toISOString() });

/** The account once dismissed the old welcome card: the settings this device knows still say so (`setupDismissed`). */
export const dismissWelcomeInSettings = () =>
  cacheSettings(TEST_USER.id, { setupDismissed: [TEST_GROUP.id] });

/** Day summaries on (they're off by default), as this device last loaded the settings. Call it before the device opens. */
export const showDaySummaries = () => cacheSettings(TEST_USER.id, { daySummary: "highlights" });

/**
 * The rows' author avatars as chosen in View options (unset, they're off but
 * for a filter by two or more authors), as this device last loaded the
 * settings. Call it before the device opens.
 */
export const chooseAuthorAvatars = (choice: AuthorAvatars = "show") =>
  cacheSettings(TEST_USER.id, { authorAvatars: choice });

export const TIMELINE_URL = `/app/groups/${TEST_GROUP.id}/timeline`;

/**
 * Your own setting says Easy mode, as this device last loaded it: a regular
 * role then gets the easy view (an easy role always does). Call it before
 * the device opens; the device's storage is cleared after each test.
 */
export const chooseEasyMode = () =>
  localStorage.setItem(`caretook:settings:${TEST_USER.id}`, JSON.stringify({ easyMode: "easy" }));

/** Stands in for the entry page: says which entry, and has a Back button (history -1). */
function EntryProbe() {
  const { entryId } = useParams();
  const navigate = useNavigate();
  return (
    <main>
      <h1>Entry page {entryId}</h1>
      <button type="button" onClick={() => void navigate(-1)}>
        Go back
      </button>
    </main>
  );
}

/** The timeline with its sheets, and a stand-in entry page. */
const timelineRoutes = (module: DeviceRoute["module"]): DeviceRoute[] => [
  {
    path: "/app/groups/:groupId/timeline",
    module,
    children: [
      { path: "/app/groups/:groupId/timeline/new/:kind", module: newSheet },
      { path: "/app/groups/:groupId/timeline/:entryId/edit", module: editSheet },
    ],
  },
  { path: "/app/groups/:groupId/entries/:entryId", module: { default: EntryProbe } },
];
export const TIMELINE_ROUTES = timelineRoutes(timeline);
/** The same routes with the timeline as the box tests mount it (`timelineWithBox`). */
export const TIMELINE_BOX_ROUTES = timelineRoutes(timelineWithBox);

/** Open the timeline on the test device, with `query` (`?kind=…`) after its URL; `box` mounts it with the quick entry box. */
export const openTimeline = ({
  query = "",
  box = false,
  ...options
}: Partial<DeviceOptions> & { query?: string; box?: boolean } = {}) =>
  renderWithDevice({
    route: box ? TIMELINE_BOX_ROUTES : TIMELINE_ROUTES,
    url: `${TIMELINE_URL}${query}`,
    fixtures: world(),
    ...options,
  });

// --- DOM helpers (the same selectors phase2.mjs used) ------------------------

/** The list's rows (a toast's list item isn't one: a filter's Undo toast shows over the list). */
export const rows = () =>
  [...document.querySelectorAll<HTMLLIElement>("ol > li:not([data-marker])")].filter(
    (li) => !li.closest("[data-toast-region]"),
  );
/** The first row of a kind, by its sr-only "Note: " prefix. */
export const rowOf = (label: string) =>
  rows().find((li) => li.querySelector(".sr-only")?.textContent === `${label}: `);
/** A row by its text, a number's no-break space before its unit read as a space. */
export const rowWith = (text: string) =>
  rows().find((li) => li.textContent?.replaceAll("\u00a0", " ").includes(text));
export const rowKinds = () =>
  [...new Set(rows().map((li) => li.querySelector(".sr-only")?.textContent))].join(",");
/** A section's chips in the Filter sheet (`openFilters()` first), by the section's or sub-section's title. */
export const sheetChips = (title: string) => [
  ...document.querySelectorAll<HTMLButtonElement>(
    `[data-filter-sheet] ul[aria-label="${title}"] > li > button`,
  ),
];
/** The kind chips in the Filter sheet. */
export const chips = () => sheetChips("Kind");
export const chip = (label: string) => chips().find((b) => b.textContent?.trim() === label)!;
/** A sheet chip's label: its own text, not an avatar's initials (nor the check after it when on). */
export const chipLabel = (b: Element) =>
  [...b.childNodes].find((n) => n.nodeType === Node.TEXT_NODE)?.textContent?.trim();
/** A section's chip in the Filter sheet, by its label. */
export const sheetChip = (title: string, label: string) =>
  sheetChips(title).find((b) => chipLabel(b) === label);
/** The labels of a section's chips that are on. */
export const pressedIn = (title: string) =>
  sheetChips(title)
    .filter((b) => b.getAttribute("aria-pressed") === "true")
    .map(chipLabel);
/** The removable chips under the Filter button: one per choice, one per person section, the search's. */
export const activeChips = () => [
  ...document.querySelectorAll<HTMLButtonElement>("[data-active-filters] button[data-active-filter]"),
];
/** An active chip by its id (`author`, `with`, `kind:note`, `tag:<id>`, `when:7d`, `search`). */
export const activeChip = (id: string) =>
  document.querySelector<HTMLButtonElement>(`[data-active-filters] button[data-active-filter="${id}"]`);
/** The filters on, by their chips' names ("Symptoms: clear this filter,Logged by: …"); "" with none. */
export const currentChips = () =>
  activeChips()
    .map((a) => a.getAttribute("aria-label") ?? a.textContent?.trim())
    .join(",");
export const filterButton = () => document.querySelector<HTMLButtonElement>("button[data-filter-button]")!;
const filterSheet = () => document.querySelector('[role="dialog"]');
/** Open the Filter sheet with its button, once the screen is up. */
export const openFilters = async () => {
  await waitUntil(() => !!filterButton(), "the Filter button");
  await userEvent.click(filterButton());
  await found(() => filterSheet()?.querySelector("[data-filter-section]"), {
    message: "the open Filter sheet",
  });
  await waitUntil(() => chips().length > 0, "the Filter sheet's chips");
};
/** Open a folded section of the Filter sheet by its id (`when`, `author`, `with`, `tag`). */
export const unfold = async (sectionId: string) => {
  const toggle = await found(() =>
    document.querySelector<HTMLButtonElement>(`[data-filter-section="${sectionId}"] h3 button`),
  );
  if (toggle.getAttribute("aria-expanded") !== "true") await userEvent.click(toggle);
  await waitUntil(() => toggle.getAttribute("aria-expanded") === "true", `the ${sectionId} section`);
};
/** The footer's "Show N entries" button. */
const SHOW_BUTTON = "[data-filter-footer] button:last-child";
export const showButton = () => document.querySelector<HTMLButtonElement>(SHOW_BUTTON);
/** The footer's Clear all (only while a filter is on). */
export const clearAllButton = () => {
  const buttons = document.querySelectorAll<HTMLButtonElement>("[data-filter-footer] button");
  return buttons.length > 1 ? buttons[0] : null;
};
/** Show N entries: close the Filter sheet (found by its footer, as its name changes with the live count). */
export const closeFilters = async () => {
  await userEvent.click(getByCss(SHOW_BUTTON));
  await waitUntil(() => !filterSheet(), "the Filter sheet to close");
};
export const iconOf = (li: Element) =>
  li.querySelector<HTMLAnchorElement>('a[aria-label^="Show only"]:not([data-author])')!;
export const authorOf = (li: Element) => li.querySelector<HTMLAnchorElement>("a[data-author]")!;
export const openOf = (li: Element) =>
  li.querySelector<HTMLAnchorElement>('a[aria-label^="Open "], a[aria-label^="Edit "]');
export const button = (text: string) =>
  [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === text);
export const view = () => document.querySelector("ol")?.dataset.view;

/** Open the header's View options menu (layout, day summaries, author avatars). */
export const openViewOptions = async () => {
  await userEvent.click(
    await found(() => document.querySelector<HTMLElement>('button[aria-label="View options"]')),
  );
  await waitUntil(() => !!document.querySelector('[role="menu"]'), "the View options menu");
};

/** Choose an item of the View options menu by its name ("Full"). */
export const chooseViewOption = async (name: string) => {
  await openViewOptions();
  const item = [...document.querySelectorAll<HTMLElement>('[role="menu"] [role^="menuitem"]')].find((el) =>
    el.textContent?.trim().startsWith(name),
  );
  if (!item) throw new Error(`no "${name}" in View options`);
  await userEvent.click(item);
};

/** Press the full timeline's header button "Easy mode": this device switches to the easy view. */
export const pressEasyMode = async () =>
  userEvent.click(await found(() => document.querySelector<HTMLElement>('button[data-easy-toggle="easy"]')));

/** Switch condensed/full in the header's View options menu, and wait for the list. */
export const setView = async (to: "Condensed" | "Full") => {
  const id = to === "Condensed" ? "rows" : "cards";
  if (view() === id) return;
  await chooseViewOption(to);
  await waitUntil(() => view() === id, `the ${to} view`);
  // The menu fades out: wait until it has left, so nothing reads it over the list.
  await waitUntil(() => !document.querySelector('[role="menu"]'), "the View options menu to close");
};

export const frames = (n = 2) =>
  new Promise<void>((resolve) => {
    const step = (left: number) => (left ? requestAnimationFrame(() => step(left - 1)) : resolve());
    step(n);
  });

/** A real tap at the centre of an element, landing on whatever is on top there (the row's open target over its text). */
export const tapAt = async (read: Element | (() => Element | null | undefined)) =>
  userEvent.click(typeof read === "function" ? await found(read) : read, { force: true });
