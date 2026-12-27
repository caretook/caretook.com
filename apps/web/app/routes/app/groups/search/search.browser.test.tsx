import type { DeviceOptions, DeviceRoute } from "../../../../../test/device";
import { boxedFocus } from "../../../../../test/focusRing";
import { plainInputFontSize } from "../../../../../test/inputProbe";
import type { Fixture } from "../../../../../test/fixtures";

import { useNavigate, useParams } from "react-router";
import { beforeEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { found } from "../../../../../test/found";
import { shortHold } from "../../../../../test/holdTimers";
import { getByCss } from "../../../../../test/locators";
import { appUrls } from "~/lib/app-shell/appUrls";
import { countText, resultCountText } from "~/lib/search/searchResults";
import { medicationStatus as STATUS_LABELS } from "@caretook/data/labels/medications";
import { renderWithDevice } from "../../../../../test/device";
import {
  at,
  contactShare,
  fx,
  hoursAgo,
  newId,
  recipientDocument,
  recipientDocumentText,
  recipientHomeAddress,
  TEST_GROUP,
  TEST_USER,
} from "../../../../../test/fixtures";
import { TIMELINE_ROUTES } from "../timeline/timelineWorld";
import * as search from "./route";

// The search page on the test device: the header's magnifier on every
// group screen, the field
// focused, sections in order (providers, medications, entries) with a polite
// count, each result opening what it is (Back, or closing a sheet, coming
// back to the same results), "See all N in timeline", "Show all", past
// providers and stopped medications marked, no matches, another group, a
// viewer; highlights and snippets; recent searches and the tips line; and
// the care period choice. The device is offline throughout, so every test
// here is also "search works offline". The ranking and the sections are
// searchResults.test.ts's, the marks and snippets searchHighlight.test.ts's,
// the recent list recentSearches.test.ts's.

const G = TEST_GROUP.id;
const searchUrl = (query = "") => `/app/groups/${G}/search${query}`;

/** Stands in for a provider's or medication's page: says which, and has Back. */
function PageProbe({ what }: { what: string }) {
  const params = useParams();
  const navigate = useNavigate();
  return (
    <main>
      <h1>
        {what} page {params.providerId ?? params.medicationId}
      </h1>
      <button type="button" onClick={() => void navigate(-1)}>
        Go back
      </button>
    </main>
  );
}
const ProviderProbe = () => <PageProbe what="Contact" />;
const MedicationProbe = () => <PageProbe what="Medication" />;

const ROUTES: DeviceRoute[] = [
  { path: "/app/groups/:groupId/search", module: search },
  ...TIMELINE_ROUTES,
  { path: "/app/groups/:groupId/contacts/:providerId", module: { default: ProviderProbe } },
  { path: "/app/groups/:groupId/medications/:medicationId", module: { default: MedicationProbe } },
];

// --- The world: fictional rows this file controls ----------------------------

const SAM = fx.person({ name: "Sam Okafor", role: "caretaker" });
const lark = fx.provider({ name: "Dr. Mira Lark" });
const pastProvider = fx.provider({ name: "Dr. Ivo Brandt", status: "past" });
const notedProvider = fx.provider({ name: "Dr. Kim Ochoa" });
const lisinopril = fx.medication({ name: "Lisinopril" });
const metformin = fx.medication({ name: "Metformin", strength: "500 mg" });
const oxybutynin = fx.medication({ name: "Oxybutynin", status: "discontinued" });
const notedMedication = fx.medication({ name: "Vitamin D", strength: "1000 IU" });
const visit = fx.event({ title: "Cardiology checkup", occurredAt: hoursAgo(5), text: "Bring the list." });
const knee = fx.symptom({ name: "Knee pain", occurredAt: hoursAgo(3), createdBy: SAM.id });
const LONG =
  "A long quiet morning with tea and the radio. ".repeat(4) + "Then the plumber came by to fix the step.";
const deepNote = fx.note({ occurredAt: hoursAgo(2), text: LONG });
const doses = [1, 2, 3].map((d) => fx.dose({ medicationId: lisinopril.id, occurredAt: hoursAgo(24 * d) }));
/** Eight entries with "garden" in their text: more than a section shows. */
const gardens = Array.from({ length: 8 }, (_, i) =>
  fx.note({ occurredAt: hoursAgo(30 + i), text: `Sat in the garden, day ${i}` }),
);

const OTHER = { group: newId(), recipient: newId() };
const otherGroup = [
  fx.group({ id: OTHER.group, name: "Okafor Family" }),
  fx.recipient({ id: OTHER.recipient, groupId: OTHER.group, name: "Lou Okafor", preferredName: null }),
  fx.member({ userId: TEST_USER.id, groupId: OTHER.group, role: "owner" }),
  fx.medication({ groupId: OTHER.group, recipientId: OTHER.recipient, name: "Tamsulosin" }),
];

const world = (): Fixture[] => [
  SAM,
  lark,
  pastProvider,
  notedProvider,
  fx.document({
    ownerId: notedProvider.id,
    subject: "provider",
    text: "Parking is behind the building. Ask for plumber parking at the desk.",
  }),
  lisinopril,
  metformin,
  oxybutynin,
  notedMedication,
  fx.document({
    ownerId: notedMedication.id,
    subject: "medication",
    text: "Take with the plumber's tea in the morning, never on an empty stomach.",
  }),
  visit,
  fx.link(visit.id, lark.id),
  knee,
  deepNote,
  ...doses,
  ...gardens,
  ...otherGroup,
];

const open = (query = "", options: Partial<DeviceOptions> = {}) =>
  renderWithDevice({ route: ROUTES, url: searchUrl(query), fixtures: world(), search: true, ...options });

// --- DOM helpers (search.mjs's selectors) ------------------------------------

const field = () => document.querySelector<HTMLInputElement>("[data-search-page] [data-search-field]")!;
const statusLine = () => document.querySelector<HTMLElement>("[data-search-status]");
const sections = () =>
  [...document.querySelectorAll<HTMLElement>("[data-search-page] section[data-section]")].map(
    (s) => s.dataset.section,
  );
const resultIds = (type: string) =>
  [...document.querySelectorAll<HTMLElement>(`[data-result="${type}"]`)].map((li) => li.dataset.resultId);
const total = (type: string) =>
  Number(document.querySelector(`section[data-section="${type}"] h2 span:last-child`)?.textContent);
const result = (type: string, id: string) =>
  document.querySelector<HTMLElement>(`[data-result="${type}"][data-result-id="${id}"]`);
/** A result's first link: the one its row opens. */
const resultLink = (type: string, id: string) =>
  getByCss(`[data-result="${type}"][data-result-id="${id}"] a`).first();
const recent = () =>
  [...document.querySelectorAll<HTMLElement>("[data-recent-search]")].map((a) => a.dataset.recentSearch);
const tips = () => !!document.querySelector("[data-search-tips]");
const stored = () =>
  JSON.parse(localStorage.getItem(`caretook:recentSearches:${TEST_USER.id}`) ?? "[]") as string[];

/** The results are for `text`, and the index is ready. */
const showing = async (text: string) => {
  await expect
    .poll(() => statusLine()?.dataset.for === text && !statusLine()!.textContent.startsWith("Preparing"))
    .toBe(true);
};
/** Type into the page's field (replacing what's there) and wait for its results. */
const searchFor = async (text: string) => {
  await userEvent.fill(field(), text);
  await showing(text);
};

// --- The page ----------------------------------------------------------------

// The typing pause (SearchField's DEBOUNCE_MS), shortened: these tests wait it out and say nothing of its length.
beforeEach(() => shortHold(200));

describe("the header's magnifier", () => {
  test("it opens the search page with the field focused, one ring round its box", async () => {
    const device = await renderWithDevice({
      route: ROUTES,
      url: `/app/groups/${G}/timeline`,
      fixtures: world(),
      search: true,
      frame: true,
    });
    await userEvent.click(device.screen.getByRole("link", { name: "Search this care group" }));
    await expect.poll(() => device.location()).toBe(searchUrl());
    await expect.poll(() => document.activeElement === field()).toBe(true);
    const { rings, oneRing } = boxedFocus(field());
    expect(rings).toEqual(oneRing);
  });

  test("at 420 it shows on group screens, on the settings pages too, and never elsewhere outside a group", async () => {
    const width = 420;
    const paths = ["timeline", "settings"];
    for (const path of paths) {
      const device = await renderWithDevice({
        element: <main>screen</main>,
        url: `/app/groups/${G}/${path}`,
        frame: true,
        width,
      });
      const link = device.screen.getByRole("link", { name: "Search this care group" });
      await expect.element(link, { message: path }).toBeVisible();
      expect(link.element().getAttribute("href")).toBe(searchUrl());
      await device.screen.unmount();
    }
    // The settings pages keep the remembered group's: the one just opened.
    const settings = await renderWithDevice({
      element: <main>settings</main>,
      url: "/app/settings",
      frame: true,
      width,
    });
    const link = settings.screen.getByRole("link", { name: "Search this care group" });
    await expect.element(link, { message: "settings" }).toBeVisible();
    expect(link.element().getAttribute("href")).toBe(searchUrl());
    expect(document.querySelector("header")?.getBoundingClientRect().height).toBeLessThanOrEqual(64);
    await settings.screen.unmount();
    for (const url of [appUrls.home(), appUrls.newGroup()]) {
      const device = await renderWithDevice({
        route: { path: url, module: { default: () => <main>outside</main> } },
        url,
        frame: true,
        width,
      });
      await expect.element(device.screen.getByRole("button", { name: /Account menu for/ })).toBeVisible();
      await expect.element(device.screen.getByText("outside", { exact: true })).toBeVisible();
      expect(document.querySelector('header [data-region="search"]'), url).toBeNull();
      await device.screen.unmount();
    }
  });
});

describe("results", () => {
  test("one h1; highlights and snippets; medications before entries with a polite count, opening a page and Back to the same results; providers first, past and stopped marked; a writer's symptom sheet; a broad search and Show all; nothing matched; an event opens its page", async () => {
    const device = await open();
    await found(() => document.querySelector("main h1"));
    expect(document.querySelectorAll("h1")).toHaveLength(1);

    // Highlights and snippets: an entry's match is marked, a note matched deep in its text gets a snippet,
    // a provider and a medication matched only in their notes show a line from them.
    await searchFor("plumber");
    await expect.poll(sections).toEqual(["provider", "medication", "entry"]);
    const note = result("entry", deepNote.id)!;
    const snippet = note.querySelector("[data-snippet]")!;
    expect(snippet.querySelector("mark")?.textContent).toBe("plumber");
    expect(snippet.textContent.startsWith("…")).toBe(true);
    const noted = result("provider", notedProvider.id)!.querySelector("[data-snippet]")!;
    expect(noted.querySelector("mark")?.textContent).toBe("plumber");
    expect(noted.textContent).toContain("Ask for");
    expect(result("medication", notedMedication.id)?.querySelector("[data-snippet] mark")).not.toBeNull();

    // Medications before entries, a polite count; a medication opens its page, and Back comes back.
    await searchFor("lisinopril");
    expect(sections()).toEqual(["medication", "entry"]);
    expect(resultIds("medication")).toEqual([lisinopril.id]);
    await expect.poll(() => statusLine()?.getAttribute("role")).toBe("status");
    await expect.poll(() => statusLine()?.textContent).toContain(countText("medication", 1));
    expect(device.location()).toBe(searchUrl("?q=lisinopril"));
    const before = resultIds("entry");
    await userEvent.click(resultLink("medication", lisinopril.id));
    await expect.poll(() => device.location()).toBe(`/app/groups/${G}/medications/${lisinopril.id}`);
    await userEvent.click(device.screen.getByRole("button", { name: "Go back" }));
    await showing("lisinopril");
    expect(field().value).toBe("lisinopril");
    expect(resultIds("medication")).toEqual([lisinopril.id]);
    expect(resultIds("entry")).toEqual(before);

    // Providers first; a past provider is marked Past and opens its page; a stopped medication is marked.
    await searchFor('"ivo brandt"');
    expect(sections()[0]).toBe("provider");
    const past = result("provider", pastProvider.id)!;
    expect(past.hasAttribute("data-past")).toBe(true);
    expect(past.querySelector("[data-marker]")).not.toBeNull();
    await searchFor("oxybutynin");
    const stopped = result("medication", oxybutynin.id)!;
    expect(stopped.hasAttribute("data-stopped")).toBe(true);
    expect(stopped.querySelector("[data-marker]")?.textContent).toBe(STATUS_LABELS.discontinued);

    // A strength searched with its unit and a plain space is marked in the name, which keeps them together.
    await searchFor('"500 mg"');
    const strength = result("medication", metformin.id)!.querySelector("[data-medication-name] mark");
    expect(strength?.textContent).toBe("500\u00a0mg");

    // A writer's symptom opens its edit sheet, and closing it comes back.
    await searchFor("knee");
    const row = result("entry", knee.id)!;
    expect(row.dataset.opens).toBe("sheet");
    await userEvent.click(resultLink("entry", knee.id));
    await expect.poll(() => device.location()).toMatch(new RegExp(`/timeline/${knee.id}/edit`));
    await expect.element(device.screen.getByRole("dialog")).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => device.location()).toBe(searchUrl("?q=knee"));
    await showing("knee");
    expect(field().value).toBe("knee");

    // A broad search shows five entries and how many more; "Show all" shows the rest; nothing matched says so.
    await searchFor("garden");
    expect(resultIds("entry").length).toBe(5);
    expect(total("entry")).toBe(8);
    await userEvent.click(await found(() => document.querySelector('[data-show-all="entry"]')));
    await expect.poll(() => device.location()).toBe(searchUrl("?q=garden&all=entry"));
    await expect.poll(() => resultIds("entry").length).toBe(8);
    await searchFor("zzqx");
    expect(sections()).toEqual([]);
    await expect.poll(() => statusLine()?.textContent).toBe(resultCountText([], "zzqx"));

    // An event opens its page.
    await searchFor("cardiology");
    const event = result("entry", visit.id)!;
    expect(event.dataset.opens).toBe("page");
    await userEvent.click(resultLink("entry", visit.id));
    await expect.poll(() => device.location()).toBe(`/app/groups/${G}/entries/${visit.id}`);
  });

  test("another group finds none of this group's medications or doses, but its own", async () => {
    await open("", { url: `/app/groups/${OTHER.group}/search?q=lisinopril` });
    await showing("lisinopril");
    expect(sections()).toEqual([]);
    await searchFor("tamsulosin");
    expect(resultIds("medication").length).toBe(1);
  });

  test("a viewer finds the symptom, which opens nothing, and medications", async () => {
    await open("?q=knee", { role: "viewer" });
    await showing("knee");
    expect(result("entry", knee.id)?.dataset.opens).toBe("none");
    await expect.element(resultLink("entry", knee.id)).not.toBeInTheDocument();
    await searchFor("lisinopril");
    expect(resultIds("medication")).toEqual([lisinopril.id]);
  });
});

describe("the care recipient's home", () => {
  const homeRow = () =>
    document.querySelector<HTMLElement>('section[data-section="provider"] [data-home-row]');
  const withAddress = () => [...world(), recipientHomeAddress({ street: "1428 Elm Street" })];
  const PROFILE = `/app/groups/${G}/profile`;
  const PROFILE_ROUTE: DeviceRoute = {
    path: "/app/groups/:groupId/profile",
    module: { default: () => <main /> },
  };

  test("a caretaker finds it at the head of the providers, counted, and it opens the profile's Location", async () => {
    const device = await open("?q=home", {
      role: "caretaker",
      fixtures: withAddress(),
      route: [...ROUTES, PROFILE_ROUTE],
    });
    await found(homeRow);
    expect(total("provider")).toBe(1);
    await expect.poll(() => statusLine()?.textContent).toContain(countText("provider", 1));
    await searchFor("elm street");
    await userEvent.click(await found(() => homeRow()?.querySelector<HTMLElement>("a[data-provider-name]")));
    await expect.poll(() => device.location()).toMatch(new RegExp(`^${PROFILE}(#location)?$`));
  });

  test("an easy helper finds it by name and reads its address in a sheet, with directions", async () => {
    const device = await open("?q=home", { role: "easy_helper", fixtures: withAddress() });
    const row = await found(homeRow);
    expect(row.querySelector("a[data-provider-name]")).toBeNull();
    await userEvent.click(await found(() => row.querySelector<HTMLElement>("button[data-opens-sheet]")));
    const sheet = await found(() => document.querySelector<HTMLElement>('[data-easy-sheet="home"]'));
    expect(sheet.textContent).toContain("1428 Elm Street");
    const links = [...sheet.querySelectorAll<HTMLAnchorElement>("a")];
    expect(links.map((a) => a.dataset.action)).toEqual(["map"]);
    expect(device.location()).toBe(searchUrl("?q=home"));
  });

  test("without a street there is none", async () => {
    await open("?q=home");
    await showing("home");
    expect(homeRow()).toBeNull();
  });
});

describe("the text read from an entry's file", () => {
  test("an entry found only by it shows the words around the match", async () => {
    const file = recipientDocument({ kind: "entry", entryId: visit.id, name: "Visit report" });
    const text = `${"Rest at home and drink water. ".repeat(8)}Try marigold tea.`;
    await open("?q=marigold", {
      fixtures: [...world(), file, recipientDocumentText({ id: file.row.id, text })],
    });
    const snippet = await found(() => result("entry", visit.id)?.querySelector('[data-snippet="file"]'));
    expect(snippet.querySelector("mark")?.textContent).toBe("marigold");
    await searchFor("checkup");
    await found(() => result("entry", visit.id)?.querySelector("mark"));
    expect(result("entry", visit.id)?.querySelector('[data-snippet="file"]')).toBeNull();
  });
});

describe("the group's members", () => {
  const JORDAN = { id: newId(), membership: newId() };
  const saved = fx.provider({
    name: "Dr. J. Ellis",
    phones: [{ label: "Office", number: "(555) 010-9900" }],
    memberUserId: JORDAN.id,
  });
  const withJordan = () => [
    ...world(),
    fx.user({ id: JORDAN.id, name: "Jordan Ellis" }),
    fx.member({ id: JORDAN.membership, userId: JORDAN.id, relationship: "Niece" }),
    saved,
    fx.document({ ownerId: saved.id, subject: "provider", text: "Rings twice at the side gate." }),
  ];
  const rows = () => [
    ...document.querySelectorAll<HTMLElement>('section[data-section="provider"] li[data-result-id]'),
  ];
  const rowIds = () => rows().map((row) => row.dataset.resultId);

  test("a caretaker finds one by name, by the name they were saved under and by the notes about them, once and counted, without the number only the saved contact has; the row opens their page", async () => {
    await open("?q=ellis", { fixtures: withJordan() });
    await expect.poll(rowIds).toEqual([JORDAN.id]);
    expect(total("provider")).toBe(1);
    await expect.poll(() => statusLine()?.textContent).toContain(countText("provider", 1));
    expect(rows()[0]?.textContent).toContain("Dr. J. Ellis");
    expect(rows()[0]?.textContent).not.toContain("010-9900");
    expect(rows()[0]?.querySelector("[data-provider-name]")?.getAttribute("href")).toBe(
      appUrls.memberPage(G, JORDAN.id),
    );
    await searchFor("side gate");
    await expect.poll(rowIds).toEqual([JORDAN.id]);
    expect(rows()[0]?.querySelector("[data-snippet]")?.textContent).toContain("side gate");
  });

  test("an easy viewer reads one in a sheet: who they are, and only what the group sees", async () => {
    const share = contactShare({
      memberId: JORDAN.membership,
      userId: JORDAN.id,
      phones: [{ label: "Mobile", number: "(555) 010-3000" }],
    });
    const device = await open("?q=jordan", { role: "easy_viewer", fixtures: [...withJordan(), share] });
    await expect.poll(rowIds).toEqual([JORDAN.id]);
    await userEvent.click(
      await found(() => rows()[0]?.querySelector<HTMLElement>("button[data-opens-sheet]")),
    );
    const sheet = await found(() => document.querySelector<HTMLElement>('[data-easy-sheet="member"]'));
    expect(sheet.textContent).toContain("Caretaker · Niece");
    expect([...sheet.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toContain("tel:5550103000");
    expect(device.location()).toBe(searchUrl("?q=jordan"));
  });
});

describe("recent searches", () => {
  test("the empty page has the tips line; a search is saved when the field is left or a result opened, not while typing; newest first, and one tap runs one", async () => {
    const device = await open();
    expect(tips()).toBe(true);
    expect(recent()).toEqual([]);

    await searchFor("lisinopril");
    expect({ tips: tips(), recent: recent(), stored: stored() }).toEqual({
      tips: false,
      recent: [],
      stored: [],
    });
    field().blur();
    expect(stored()).toEqual(["lisinopril"]);

    // Opening a result saves its search too (the field may not have been left).
    field().focus();
    await searchFor("metformin");
    await userEvent.click(resultLink("medication", metformin.id));
    await expect.poll(() => device.location()).toBe(`/app/groups/${G}/medications/${metformin.id}`);
    await userEvent.click(device.screen.getByRole("button", { name: "Go back" }));
    await showing("metformin");
    await searchFor("");
    await expect.poll(recent).toEqual(["metformin", "lisinopril"]);
    expect(tips()).toBe(true);

    await userEvent.click(await found(() => document.querySelector('[data-recent-search="lisinopril"]')));
    await showing("lisinopril");
    expect(field().value).toBe("lisinopril");
    expect(resultIds("medication")).toEqual([lisinopril.id]);
    expect(stored()).toEqual(["lisinopril", "metformin"]);
  });
});

describe("within a care period", () => {
  const place = fx.provider({ name: "Oak Hills Rehab", type: "practice", specialty: null });
  const dayMs = 86_400_000;
  const rehabStart = Date.now() - 20 * dayMs;
  const homeStart = Date.now() - 10 * dayMs;
  const hospital = fx.period({ type: "hospital", startedAt: at(new Date(Date.now() - 30 * dayMs)) });
  const rehab = fx.period({ type: "rehab", startedAt: at(new Date(rehabStart)), placeProviderId: place.id });
  const home = fx.period({ type: "home", startedAt: at(new Date(homeStart)) });
  const tagged = {
    before: fx.symptom({ name: "Ankle before", occurredAt: at(new Date(rehabStart - 2 * 60_000)) }),
    inrehab: fx.symptom({ name: "Ankle inrehab", occurredAt: at(new Date(rehabStart + 2 * dayMs)) }),
    edge: fx.symptom({ name: "Ankle edge", occurredAt: at(new Date(homeStart)) }),
    now: fx.symptom({ name: "Ankle now", occurredAt: at(new Date(Date.now() - 3 * 60_000)) }),
    visit: fx.event({ title: "Ankle visit", occurredAt: at(new Date(Date.now() + 2 * dayMs)) }),
  };
  const periods = [place, hospital, rehab, home, ...Object.values(tagged)];
  const sheet = () => page.getByRole("dialog", { name: "Filter search" });
  const filterButton = () => document.querySelector<HTMLElement>("[data-filter-button]");
  const openSheet = async () => {
    await userEvent.click(await found(filterButton));
    await expect.element(sheet()).toBeVisible();
  };
  const option = (id: string) => sheet().element().querySelector<HTMLElement>(`[data-filter-option="${id}"]`);
  /** Taps a period in the filter sheet (a second tap turns it off), then closes the sheet. */
  const choose = async (id: string) => {
    await openSheet();
    await userEvent.click(await found(() => option(id)));
    await userEvent.keyboard("{Escape}");
    await expect.element(sheet()).not.toBeInTheDocument();
  };
  const sorted = (ids: (string | undefined)[]) => [...ids].sort().join(",");

  test("the Filter button is there once there's text, and typing keeps the field; the filter sheet has the periods newest first; one narrows to the matches within its dates, kept in the URL and through a reload; the current one's run up to now", async () => {
    const device = await open("", { fixtures: [world(), periods] });
    const box = await found(() => field());
    expect(filterButton()).toBeNull();
    await userEvent.type(box, "ankle");
    await showing("ankle");
    const button = (await found(filterButton)).getBoundingClientRect();
    // The field is as tall as the button, and level with it, its text not shrunk.
    const outer = box.closest(".input")!.getBoundingClientRect();
    expect([outer.height, outer.top]).toEqual([button.height, button.top]);
    expect(getComputedStyle(box).fontSize).toBe(plainInputFontSize());
    expect(field()).toBe(box);
    expect(document.activeElement).toBe(box);
    expect(box.value).toBe("ankle");
    expect(resultIds("entry").length).toBe(5);
    await openSheet();
    const options = [...sheet().element().querySelectorAll<HTMLElement>("[data-filter-option]")];
    expect(options.map((o) => o.dataset.filterOption)).toEqual([home.id, rehab.id, hospital.id]);
    expect(option(rehab.id)?.textContent).toMatch(/^Rehab at Oak Hills Rehab · \w{3} \d+ – \w{3} \d+$/);
    await userEvent.keyboard("{Escape}");
    await expect.element(sheet()).not.toBeInTheDocument();

    await choose(rehab.id);
    await expect.poll(() => sorted(resultIds("entry"))).toBe(tagged.inrehab.id);
    expect(device.location()).toBe(searchUrl(`?q=ankle&period=${rehab.id}`));
    expect(document.querySelector("[data-see-timeline]")?.getAttribute("href")).toContain(
      `period=${rehab.id}`,
    );
    await device.screen.unmount();

    await open(`?q=ankle&period=${rehab.id}`, { fixtures: [world(), periods] });
    await expect.poll(() => sorted(resultIds("entry"))).toBe(tagged.inrehab.id);
    const chip = () => document.querySelector<HTMLElement>("[data-active-filter]");
    expect(chip()?.dataset.activeFilter).toBe(`period:${rehab.id}`);
    expect(document.querySelector("[data-search-period-help]")).not.toBeNull();
    await choose(home.id);
    await expect.poll(() => sorted(resultIds("entry"))).toBe(sorted([tagged.edge.id, tagged.now.id]));
    await userEvent.click(await found(chip));
    await expect.poll(() => resultIds("entry").length).toBe(5);
  });
});
