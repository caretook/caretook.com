import type { DeviceRoute } from "../../../../../test/device";

import { expect } from "vitest";
import { page, userEvent } from "vitest/browser";
import { fx, hoursAgo, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import { found, waitUntil } from "../../../../../test/found";
import { getByCss } from "../../../../../test/locators";
import { sheetFits } from "../../../../../test/sheet";
import { openProviders } from "../entry/entrySectionsWorld";
import * as entryRoute from "../entry/route";
import * as providerRoute from "../provider/route";
import * as editSheet from "./edit/route";
import * as importSheet from "./import/route";
import * as newSheet from "./new/route";
import * as oldProviders from "./old/route";
import * as providers from "./route";

export {
  ADD_LINK,
  addLink,
  offersManageCaretakers,
  openPeople,
  openProviders,
  openSection,
  sectionToggle,
} from "../entry/entrySectionsWorld";

// The providers' component tests share one fictional directory, shaped like
// the seeds' (providers.mjs used them): a primary practice and its clinician
// (an office number with an extension), a cardiologist, a pharmacy, a home
// health aide, a hospital and a past orthopedist, a few shared notes, and
// two "Pharmacy pickup" events linked to the pharmacy and the cardiologist.
// A second group the user is also in has one provider of its own. Only
// `*.browser.test.tsx` files import it.

export const GROUP = TEST_GROUP.id;

export const WESTSIDE = fx.provider({
  type: "practice",
  name: "Westside Family Medicine",
  specialty: "Primary care",
  phones: [
    { label: "Front desk", number: "(555) 010-2200" },
    { label: "Fax", number: "(555) 010-2201" },
    { label: "Nurse line", number: "(555) 010-2210" },
  ],
  address: "1200 Westside Ave, Suite 300\nSpringfield, CA 90000",
  website: "westsidefamily.example",
  isPrimary: 1,
});
export const ALVAREZ = fx.provider({
  name: "Dr. Elena Alvarez",
  specialty: "Internal medicine",
  placeIds: [WESTSIDE.id],
  phones: [
    { label: "Office", number: "(555) 010-2200 x214" },
    { label: "After hours", number: "(555) 010-2299" },
  ],
  email: "e.alvarez@westsidefamily.example",
  isPrimary: 1,
});
export const PATEL = fx.provider({
  name: "Dr. Samuel Patel",
  specialty: "Cardiology",
  phones: [{ label: "Office", number: "(555) 010-3300" }],
  address: "48 Harbor Heart Center\nSpringfield, CA 90000",
  website: "https://harborheart.example/patel",
});
export const CORNERSTONE = fx.provider({
  type: "pharmacy",
  name: "Cornerstone Pharmacy",
  specialty: null,
  phones: [
    { label: "Pharmacy", number: "(555) 010-4400" },
    { label: "Refills", number: "(555) 010-4401" },
  ],
  address: "310 Main St\nSpringfield, CA 90000",
  website: "cornerstonepharmacy.example",
  isPrimary: 1,
});
export const MARIA = fx.provider({
  type: "other",
  name: "Maria Reyes",
  specialty: "Home health aide",
  phones: [{ label: "Mobile", number: "+1 555 010 5500" }],
  email: "maria.reyes@example.com",
});
export const WHITFORD = fx.provider({
  name: "Dr. Alan Whitford",
  specialty: "Orthopedics",
  phones: [{ label: "Office", number: "(555) 010-6600" }],
  status: "past",
});
export const MERCY = fx.provider({
  type: "practice",
  name: "Mercy General Hospital",
  specialty: "Hospital",
  phones: [{ label: "Main", number: "(555) 010-8800" }],
  address: "2500 Mercy Way\nSpringfield, CA 90000",
  website: "mercygeneral.example",
});

/** The current people (you among them) and places, each A to Z, and the one list of both. */
export const PEOPLE_NAMES = [TEST_USER.name, "Dr. Elena Alvarez", "Dr. Samuel Patel", "Maria Reyes"];
export const PLACE_NAMES = ["Cornerstone Pharmacy", "Mercy General Hospital", "Westside Family Medicine"];
export const CONTACT_NAMES = [...PEOPLE_NAMES, ...PLACE_NAMES].sort((a, b) => a.localeCompare(b));
/** The current ones as the pickers list them: primary first, then by name. */
export const CURRENT_NAMES = [
  "Cornerstone Pharmacy",
  "Dr. Elena Alvarez",
  "Westside Family Medicine",
  "Dr. Samuel Patel",
  "Maria Reyes",
  "Mercy General Hospital",
];

/** Shared notes, as provider documents. */
export const WESTSIDE_NOTES = fx.document({
  ownerId: WESTSIDE.id,
  subject: "provider",
  text: "Park on level 2 of the garage; ask for Rosa at the front desk.",
});
export const ALVAREZ_NOTES = fx.document({
  ownerId: ALVAREZ.id,
  subject: "provider",
  text: "Prefers questions sent through the portal two days before a visit.",
});

/** Two earlier pickups linked to the pharmacy and the cardiologist (what a title used before suggests). */
export const PICKUP = fx.event({ title: "Pharmacy pickup", occurredAt: hoursAgo(24 * 20) });
export const PICKUP_2 = fx.event({ title: "Pharmacy pickup", occurredAt: hoursAgo(24 * 50) });
export const PICKUP_LINKS = [
  fx.link(PICKUP.id, CORNERSTONE.id, { createdAt: hoursAgo(24 * 20) }),
  fx.link(PICKUP.id, PATEL.id, { createdAt: hoursAgo(24 * 20) }),
  fx.link(PICKUP_2.id, CORNERSTONE.id, { createdAt: hoursAgo(24 * 50) }),
];

/** A second group the user also belongs to, with one provider. */
export const SECOND_GROUP = { id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1b02", name: "Lindqvist Family" };
export const LINDQVIST = fx.provider({
  groupId: SECOND_GROUP.id,
  name: "Dr. Grace Lindqvist",
  specialty: "Audiology",
  phones: [{ label: "Office", number: "(555) 010-7700" }],
  isPrimary: 1,
});
export const secondGroup = (role: "caretaker" | "viewer" = "caretaker") => [
  fx.group({ id: SECOND_GROUP.id, name: SECOND_GROUP.name }),
  fx.recipient({
    id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1c02",
    groupId: SECOND_GROUP.id,
    name: "Lou Lindqvist",
    // So the group shows as "Lou Lindqvist", not the default recipient's preferred name.
    preferredName: null,
  }),
  fx.member({ userId: TEST_USER.id, groupId: SECOND_GROUP.id, role }),
  LINDQVIST,
];

/** The whole directory: providers, notes, the pickups and their links. */
export const directory = () => [
  WESTSIDE,
  ALVAREZ,
  PATEL,
  CORNERSTONE,
  MARIA,
  WHITFORD,
  MERCY,
  WESTSIDE_NOTES,
  ALVAREZ_NOTES,
  PICKUP,
  PICKUP_2,
  PICKUP_LINKS,
];

export const PROVIDERS_URL = `/app/groups/${GROUP}/contacts`;
export const PLACES_URL = `${PROVIDERS_URL}?tab=places`;
export const providerUrl = (id: string, group: string = GROUP) => `/app/groups/${group}/contacts/${id}`;
export const entryUrl = (id: string) => `/app/groups/${GROUP}/entries/${id}`;

/** The directory with its sheets, a provider's page and the entry page, as routes.ts nests them. */
export const PROVIDER_ROUTES: DeviceRoute[] = [
  {
    path: "/app/groups/:groupId/contacts",
    module: providers,
    children: [
      { path: "/app/groups/:groupId/contacts/new", module: newSheet },
      { path: "/app/groups/:groupId/contacts/import", module: importSheet },
      { path: "/app/groups/:groupId/contacts/:providerId/edit", module: editSheet },
    ],
  },
  { path: "/app/groups/:groupId/contacts/:providerId", module: providerRoute },
  { path: "/app/groups/:groupId/providers/*", module: oldProviders },
  { path: "/app/groups/:groupId/entries/:entryId", module: entryRoute },
];

// --- DOM helpers (providers.mjs's selectors) ---------------------------------

/** The names in one of the directory's lists. */
export const listNames = (label: "Current contacts" | "Past") =>
  [...document.querySelectorAll<HTMLElement>(`main ul[aria-label="${label}"] [data-provider-name]`)].map(
    (n) => n.textContent.trim(),
  );
export const SEARCH = () => document.querySelector<HTMLInputElement>('main input[type="search"]');
/** The "Filters on" chips' labels. */
export const filterChips = () =>
  [...document.querySelectorAll<HTMLElement>('main ul[aria-label="Filters on"] button')].map((b) =>
    b.textContent.trim(),
  );
/** The Filter button, by its exact name: the sheet ("Filter contacts") and the chips ("Filters on") are named alike. */
export const filterButton = () => page.getByRole("button", { name: /^Filter(, \d+ on)?$/ });
/** The open filter sheet. */
export const filterSheet = () => page.getByRole("dialog", { name: "Filter contacts" });
/** Opens the filter sheet. */
export const openFilterSheet = async () => {
  await userEvent.click(filterButton());
  await expect.element(filterSheet()).toBeVisible();
  await sheetFits();
};
/** The open sheet's sections: each title with its choices. */
export const sheetSections = () =>
  [...filterSheet().element().querySelectorAll("[data-filter-sheet] h3")].map((h) => [
    h.textContent.trim(),
    [...(h.parentElement?.querySelectorAll("button[aria-pressed]") ?? [])].map((b) => b.textContent.trim()),
  ]);
/** Opens the sheet, taps each choice in turn (a second tap of a chosen one turns it off) and closes it. */
export const chooseFilter = async (...options: string[]) => {
  await openFilterSheet();
  for (const option of options)
    await userEvent.click(filterSheet().getByRole("button", { name: option, exact: true }));
  await userEvent.keyboard("{Escape}");
  await expect.element(filterSheet()).not.toBeInTheDocument();
};
export const ADD_PROVIDER = () => document.querySelector<HTMLAnchorElement>("main [data-add-provider]");

export const SHEET = () => document.querySelector<HTMLElement>("[role=dialog]");
export const FORM = () => document.querySelector<HTMLFormElement>("[role=dialog] [data-provider-form]");
export const field = <T extends HTMLElement = HTMLInputElement>(name: string, n = 0) =>
  FORM()?.querySelectorAll<T>(`[name="${name}"]`)[n] ?? null;
/** The kind the form has chosen, and choosing another. */
export const kind = () => field<HTMLSelectElement>("type")?.value;
export const chooseKind = async (type: string) =>
  userEvent.selectOptions(await found(() => field<HTMLSelectElement>("type")), type);
/** Opens the add form's More details. */
export const openMore = async () => {
  const toggle = await found(() => FORM()?.querySelector<HTMLElement>("[data-more-fields]"));
  if (toggle.getAttribute("aria-expanded") !== "true") await userEvent.click(toggle);
};
/** A button in the sheet: the form's, or Delete under the Tags row. */
export const formButton = (text: string) =>
  [...(FORM()?.closest("[role=dialog]")?.querySelectorAll<HTMLButtonElement>("button") ?? [])].find((b) =>
    b.textContent?.includes(text),
  );
/** The sheet's Save, as a locator. */
export const submit = () => getByCss('[role=dialog] [data-provider-form] button[type="submit"]');
/** Each invalid field's name (phones by position) and its message, plus the phones message. */
export const fieldErrors = () => {
  const form = FORM();
  const out: Record<string, string> = {};
  if (!form) return out;
  for (const el of form.querySelectorAll<HTMLInputElement>('[aria-invalid="true"]')) {
    const same = [...form.querySelectorAll(`[name="${el.name}"]`)];
    const key = el.name + (el.name.startsWith("phone") ? same.indexOf(el) : "");
    out[key] =
      document.getElementById(el.getAttribute("aria-describedby")!.split(" ").at(-1)!)?.textContent ?? "";
  }
  const set = form.querySelector("fieldset[aria-describedby]");
  if (set) out.phones = document.getElementById(set.getAttribute("aria-describedby")!)?.textContent ?? "";
  return out;
};
/** Replace a field's text, as typing it would. */
export const fill = async (name: string, value: string, n = 0) => {
  const el = await found(() => field<HTMLInputElement | HTMLTextAreaElement>(name, n));
  await userEvent.clear(el);
  if (value) await userEvent.type(el, value);
};

/** The provider page's editor (its live notes). */
export const NOTES = () => document.querySelector<HTMLElement>(".ProseMirror");
/** The header's details line, without its tags (`QuickTags`: tags' own tests read those). */
const headerDetails = () => {
  const details = document.querySelector<HTMLElement>('main header [data-region="details"]');
  if (!details) return null;
  const copy = details.cloneNode(true) as HTMLElement;
  copy.querySelectorAll("[data-quick-tags], [data-tag-chips]").forEach((t) => t.remove());
  return copy.textContent.trim();
};
export const pageHeader = () => ({
  h1: document.querySelector<HTMLElement>("main h1")?.textContent?.trim() ?? null,
  badges: [...document.querySelectorAll<HTMLElement>('main header [data-region="title"] .badge')].map((b) =>
    b.textContent.trim(),
  ),
  details: headerDetails(),
  places: [...document.querySelectorAll<HTMLElement>("main [data-provider-details] [data-place-link]")].map(
    (a) => a.getAttribute("href"),
  ),
});
export const contactLinks = () =>
  [...document.querySelectorAll<HTMLAnchorElement>("main [data-provider-details] a[data-action]")].map(
    (a) => [a.dataset.action, a.getAttribute("href")],
  );

/** The entry header's linked contacts (Seeing or About): the chips and the suggestions. */
export const WITH = () => document.querySelector<HTMLElement>('main header [data-region="with"]');
/** The sheet's one search. */
export const PICKER = () => SHEET()?.querySelector<HTMLInputElement>("[data-people-search] input") ?? null;
/** Close the open sheet with its Close. */
export const closeSheet = async () => {
  // Not by role: while the search's list is open, what's behind it is hidden from assistive tech.
  await userEvent.click(await found(() => SHEET()?.querySelector('button[aria-label="Close"]')));
  await waitUntil(() => !SHEET(), "the sheet, closed");
};
export const option = (text: string) =>
  [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
    (o) => o.firstElementChild?.textContent === text,
  );
export const chips = () =>
  [...(WITH()?.querySelectorAll<HTMLLIElement>("li[data-chip]") ?? [])].map((li) => ({
    id: li.dataset.chip!,
    text: li.textContent.trim(),
    href: li.querySelector("a")?.getAttribute("href") ?? null,
    muted: /\btext-(faint|base-content\/50)\b/.test(li.className),
    remove: !!li.querySelector("button"),
  }));
export const SUGGESTIONS = () => WITH()?.querySelector<HTMLElement>("[data-provider-suggestions]") ?? null;
export const suggested = () =>
  [...(SUGGESTIONS()?.querySelectorAll("ul button") ?? [])].map((b) => b.textContent.trim());
export const suggestion = (name: string) =>
  [...(SUGGESTIONS()?.querySelectorAll<HTMLButtonElement>("button") ?? [])].find(
    (b) => b.textContent?.trim() === name,
  );
export const ENTRY_TITLE = () => document.querySelector<HTMLTextAreaElement>("main header textarea");

/** Open Manage contacts (unless a sheet is open), type `text` in its search, and take the option `optionText`. */
export const pick = async (text: string, optionText: string) => {
  if (!SHEET()) await openProviders();
  await userEvent.fill(await found(PICKER, { message: "the sheet's search" }), text);
  await userEvent.click(await found(() => option(optionText), { message: `the option ${optionText}` }));
};
