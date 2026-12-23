import { waitUntil, found } from "../../../../../test/found";
import { describe, expect, test } from "vitest";
import { bandNames, bandsAlternate } from "../../../../../test/bands";
import { renderWithDevice } from "../../../../../test/device";
import {
  fx,
  at,
  condition,
  conditionManager,
  entryTodo,
  providerPlace,
  todo,
} from "../../../../../test/fixtures";
import {
  CORNERSTONE,
  directory,
  PROVIDER_ROUTES,
  providerUrl,
  ALVAREZ,
  GROUP,
  MARIA,
  MERCY,
  PATEL,
  entryUrl,
} from "../providers/providerWorld";
import { userEvent, page } from "vitest/browser";
import { addDays } from "@caretook/data/domain";
import { conditionStatus } from "@caretook/data/labels/conditions";
import { getByCss } from "../../../../../test/locators";
import * as profile from "../profile/route";
import * as viewCondition from "../profile/conditions/view/route";
import { formatTime } from "~/lib/core/format";
import { liveDotLabel } from "~/lib/live-notes/liveText";
import { removeEntry } from "~/lib/timeline/timeline.sync";

describe("provider bands", () => {
  // The provider page in bands: the header band, then each
  // part as a named band in today's order; a viewer sees the same parts as
  // before (no visit prep, no Add todo) and no others, and a part with nothing
  // to show (no conditions here) leaves no band.

  const onPage = () => !!document.querySelector("main .ProseMirror") && !!document.querySelector("main h1");
  const ZINC = fx.medication({ name: "Zinc", strength: "50 mg", pharmacyId: CORNERSTONE.id });
  const open = (role: "caretaker" | "viewer", theme?: "light" | "dark") =>
    renderWithDevice({
      route: PROVIDER_ROUTES,
      url: providerUrl(CORNERSTONE.id),
      fixtures: [directory(), ZINC],
      role,
      theme,
    });

  describe("the provider page's bands", () => {
    test("a writer's bands in order; no conditions, no band", async () => {
      await open("caretaker");
      await waitUntil(() => onPage() && bandNames().includes("Medications"), "the page");
      expect(bandNames()).toEqual([
        "(header)",
        "Details",
        "People here",
        "Visits",
        "Notes",
        "Todos",
        "Linked entries",
        "Medications",
      ]);
      expect(document.querySelector("main [data-band] [data-todo-quick-add]")).toBeTruthy();
      expect(bandsAlternate()).toBe(true);
    });

    test.each(["light", "dark"] as const)(
      "a viewer sees the same parts, without visit prep or Add todo, still alternating (%s)",
      async (theme) => {
        await open("viewer", theme);
        await waitUntil(() => onPage() && bandNames().includes("Medications"), "the page");
        expect(bandNames()).toEqual(["(header)", "Details", "Notes", "Linked entries", "Medications"]);
        expect(bandsAlternate()).toBe(true);
      },
    );
  });
});

describe("the people at a place", () => {
  const LARKSPUR = fx.provider({
    type: "practice",
    name: "Larkspur Clinic",
    phones: [{ label: "Front desk", number: "(555) 010-9100" }],
  });
  // By name alone the past one would come first, and by Primary the last one.
  const PAST = fx.provider({ name: "Dr. Ada Birch", placeIds: [LARKSPUR.id], status: "past" });
  const CURRENT = fx.provider({ name: "Dr. Noor Vance", placeIds: [LARKSPUR.id] });
  const PRIMARY = fx.provider({ name: "Dr. Una Wells", placeIds: [LARKSPUR.id], isPrimary: 1 });

  const REGION = () => document.querySelector<HTMLElement>("main [data-people-here]");
  const listed = () =>
    [...(REGION()?.querySelectorAll<HTMLAnchorElement>("a[data-provider-name]") ?? [])].map((a) => [
      a.textContent.trim(),
      a.getAttribute("href"),
    ]);
  const names = () => listed().map(([name]) => name);
  const open = (id: string, role: "caretaker" | "viewer" = "caretaker") =>
    renderWithDevice({
      route: PROVIDER_ROUTES,
      url: providerUrl(id),
      fixtures: [LARKSPUR, PAST, CURRENT, PRIMARY, MARIA, MERCY, providerPlace(MARIA.id, MERCY.id)],
      role,
    });
  const placesOf = async (device: Awaited<ReturnType<typeof open>>, id: string) =>
    (
      await device.query<{ place_id: string }>("SELECT place_id FROM provider_place WHERE provider_id = ?", [
        id,
      ])
    )
      .map((r) => r.place_id)
      .sort();
  const undo = () => userEvent.click(page.getByRole("button", { name: "Undo" }));
  const search = async (text: string) => {
    await userEvent.click(await found(() => REGION()?.querySelector<HTMLElement>("[data-add-person-here]")));
    await userEvent.fill(await found(() => REGION()?.querySelector<HTMLInputElement>("input")), text);
  };

  test("lists who works there, right after Details, A to Z with past ones last, each linking to its page; one added on another device appears", async () => {
    const device = await open(LARKSPUR.id);
    await waitUntil(() => listed().length === 3, "the people here");
    expect(listed()).toEqual([
      ["Dr. Noor Vance", providerUrl(CURRENT.id)],
      ["Dr. Una Wells", providerUrl(PRIMARY.id)],
      ["Dr. Ada Birch", providerUrl(PAST.id)],
    ]);
    expect(bandNames().slice(0, 3)).toEqual(["(header)", "Details", "People here"]);
    expect(bandsAlternate()).toBe(true);

    await device.sync(fx.provider({ name: "Dr. Iris Moss", placeIds: [LARKSPUR.id] }));
    await device.settle();
    await expect.poll(names).toEqual(["Dr. Iris Moss", "Dr. Noor Vance", "Dr. Una Wells", "Dr. Ada Birch"]);
  });

  test("Add puts someone saved here too, keeping where else they work; Undo takes only this place back", async () => {
    const device = await open(LARKSPUR.id);
    await waitUntil(() => listed().length === 3, "the people here");
    await search("maria");
    await userEvent.click(page.getByRole("option", { name: /Maria Reyes/ }));
    await expect.poll(names).toContain("Maria Reyes");
    expect(await placesOf(device, MARIA.id)).toEqual([LARKSPUR.id, MERCY.id].sort());
    await undo();
    await expect.poll(names).not.toContain("Maria Reyes");
    expect(await placesOf(device, MARIA.id)).toEqual([MERCY.id]);
  });

  test("a typed name is saved as a new person here, in one go; Undo deletes them", async () => {
    const device = await open(LARKSPUR.id);
    await waitUntil(() => listed().length === 3, "the people here");
    await search("Rosa Lind");
    await userEvent.click(page.getByRole("option", { name: /Rosa Lind/ }));
    await expect.poll(names).toContain("Rosa Lind");
    const saved = () =>
      device.query<{ id: string; type: string }>(
        "SELECT id, type FROM provider WHERE name = 'Rosa Lind' AND deleted_at IS NULL",
      );
    const [rosa] = await saved();
    expect(rosa?.type).toBe("person");
    expect(await placesOf(device, rosa?.id ?? "")).toEqual([LARKSPUR.id]);
    await undo();
    await expect.poll(names).not.toContain("Rosa Lind");
    await expect.poll(saved).toEqual([]);
  });

  test("an empty place shows a writer only Add, and a viewer nothing; a person has no such section", async () => {
    const EMPTY = fx.provider({ type: "place", name: "Senior center" });
    const at = async (id: string, role: "caretaker" | "viewer") => {
      const device = await renderWithDevice({
        route: PROVIDER_ROUTES,
        url: providerUrl(id),
        fixtures: [EMPTY, MARIA],
        role,
      });
      await waitUntil(() => !!document.querySelector("main [data-linked-entries]"), "the page");
      await device.settle();
      const region = REGION();
      const shown = region && [!!region.querySelector("[data-add-person-here]"), listed().length];
      await device.screen.unmount();
      return shown;
    };
    expect(await at(EMPTY.id, "caretaker")).toEqual([true, 0]);
    expect(await at(EMPTY.id, "viewer")).toBeNull();
    expect(await at(MARIA.id, "caretaker")).toBeNull();
  });
});

describe("what someone is assigned", () => {
  // The test clock's day.
  const today = "2027-06-09";
  const LATER = todo({ title: "Water the plants", contactId: MARIA.id, dueOn: addDays(today, 3) });
  const SOON = todo({ title: "Pick up the prescription", contactId: MARIA.id, dueOn: today });
  const DONE = todo({ title: "Sort the mail", contactId: MARIA.id, doneAt: at() });
  const ABOUT = todo({ title: "Call about her hours", providerId: MARIA.id });
  const OTHERS = todo({ title: "Book the ride", contactId: PATEL.id });
  const REGION = () => document.querySelector<HTMLElement>("main [data-assigned-todos]");
  const open = async (id: string) => {
    const device = await renderWithDevice({
      route: PROVIDER_ROUTES,
      url: providerUrl(id),
      fixtures: [MARIA, PATEL, ALVAREZ, CORNERSTONE, LATER, SOON, DONE, ABOUT, OTHERS],
    });
    await waitUntil(() => !!document.querySelector("main [data-linked-entries]"), "the page");
    await device.settle();
    return device;
  };

  test("lists only their own open todos, soonest first, by their first name; none, or a place, has no section", async () => {
    let device = await open(MARIA.id);
    const region = await found(REGION);
    expect(region.querySelector("h2")?.textContent).toBe("Assigned to Maria");
    const text = region.textContent;
    expect(text.indexOf("Pick up the prescription")).toBeGreaterThan(-1);
    expect(text.indexOf("Water the plants")).toBeGreaterThan(text.indexOf("Pick up the prescription"));
    for (const other of ["Sort the mail", "Call about her hours", "Book the ride"])
      expect(text).not.toContain(other);
    await device.screen.unmount();
    for (const id of [ALVAREZ.id, CORNERSTONE.id]) {
      device = await open(id);
      expect(REGION()).toBeNull();
      await device.screen.unmount();
    }
  });
});

describe("provider conditions", () => {
  // The provider page's Conditions region: what the
  // provider diagnosed or manages, active first, saying which; a deleted
  // condition left out; each opening its sheet over the profile; no region for
  // a provider with none, and the region going once their last one is gone.

  const P = "/app/groups/:groupId/profile";
  const ROUTES = [
    ...PROVIDER_ROUTES,
    { path: P, module: profile, children: [{ path: `${P}/conditions/:conditionId`, module: viewCondition }] },
  ];

  const HBP = condition({ name: "High blood pressure", sinceYear: 2012, diagnosedById: ALVAREZ.id });
  const AFIB = condition({ name: "Atrial fibrillation", sinceYear: 2019, diagnosedById: PATEL.id });
  const PNEUMONIA = condition({
    name: "Pneumonia",
    status: "resolved",
    sinceYear: 2025,
    diagnosedById: ALVAREZ.id,
  });
  const GOUT = condition({ name: "Gout", deletedAt: at() });
  const WORLD = [
    directory(),
    fx.recipient(),
    HBP,
    AFIB,
    PNEUMONIA,
    GOUT,
    conditionManager(HBP.id, ALVAREZ.id),
    conditionManager(AFIB.id, ALVAREZ.id),
    conditionManager(GOUT.id, ALVAREZ.id),
  ];

  const open = (id: string, fixtures = WORLD) =>
    renderWithDevice({ route: ROUTES, url: providerUrl(id), fixtures });

  const region = () =>
    [...document.querySelectorAll<HTMLElement>("main [data-provider-conditions] a[data-condition-id]")].map(
      (a) =>
        [a.querySelector("[data-condition-name]"), a.querySelector("[data-condition-role]")]
          .map((el) => el?.textContent?.trim())
          .join(" · "),
    );
  const ready = () =>
    !!document.querySelector<HTMLElement>("main [data-provider-conditions] a[data-condition-id]");

  describe("the provider page's conditions", () => {
    test("lists what they diagnosed or manage, active first, saying which; a deleted one is left out; each opens its sheet over the profile", async () => {
      const device = await open(ALVAREZ.id);
      await waitUntil(ready, "the region");
      expect(region()).toEqual([
        "Atrial fibrillation · Manages",
        "High blood pressure · Diagnosed and Manages",
        "Pneumonia · Diagnosed",
      ]);
      expect(
        document.querySelector<HTMLElement>(
          `main [data-provider-conditions] a[data-condition-id="${PNEUMONIA.id}"]`,
        )?.textContent,
      ).toContain(conditionStatus.resolved);
      await userEvent.click(getByCss(`main [data-provider-conditions] a[data-condition-id="${HBP.id}"]`));
      await expect.poll(device.location).toBe(`/app/groups/${GROUP}/profile/conditions/${HBP.id}`);
    });

    test("a provider with none has no region; it goes once their last condition is deleted", async () => {
      await open(MARIA.id);
      await waitUntil(() => !!document.querySelector<HTMLElement>("main [data-linked-entries]"), "the page");
      expect(document.querySelector<HTMLElement>("main [data-provider-conditions]")).toBeNull();

      const device = await open(PATEL.id);
      await waitUntil(ready, "the region");
      await device.sync(
        condition({ id: AFIB.id, name: "Atrial fibrillation", diagnosedById: PATEL.id, deletedAt: at() }),
      );
      await device.settle();
      expect(document.querySelector<HTMLElement>("main [data-provider-conditions]")).toBeNull();
    });
  });
});

describe("provider linked entries", () => {
  // A provider's linked entries are the timeline's rows (B-937): the same
  // markup (`TimelineEntryRow`: its open link, cancelled badge, live dot and
  // open-todo mark), with the day over the time since they aren't grouped by
  // day, no filter links (they'd point at the timeline's), and a ⋯ menu with
  // Print and Copy link only.

  const LARK = fx.provider({ name: "Dr. Mira Lark" });
  const SAM = fx.person({ name: "Sam Okafor", role: "caretaker" });
  const minutesAgo = (m: number) => at(new Date(Date.now() - m * 60_000));

  // The test clock's day is Wednesday 2027-06-09 (Los Angeles).
  const NOTE_AT = "2027-06-08T17:30:00.000Z";
  const EVENT_AT = "2027-05-20T16:00:00.000Z";
  const CANCELLED_AT = "2027-04-02T18:15:00.000Z";
  const NOTE = fx.note({ occurredAt: at(new Date(NOTE_AT)), createdBy: SAM.id });
  // Sam is writing in the note's document now: the live dot.
  const NOTE_DOC = fx.document({
    ownerId: NOTE.id,
    text: "Asked about the new inhaler",
    editedBy: SAM.id,
    editedAt: minutesAgo(1),
  });
  const EVENT = fx.event({ occurredAt: at(new Date(EVENT_AT)), title: "Follow-up visit" });
  const CANCELLED = fx.event({
    occurredAt: at(new Date(CANCELLED_AT)),
    title: "Allergy test",
    cancelledAt: minutesAgo(60 * 24 * 80),
  });
  const REFERRAL = todo({ title: "Send the referral" });
  const fixtures = [
    LARK,
    SAM,
    NOTE,
    NOTE_DOC,
    EVENT,
    CANCELLED,
    REFERRAL,
    entryTodo(EVENT.id, REFERRAL.id),
    fx.link(NOTE.id, LARK.id),
    fx.link(EVENT.id, LARK.id),
    fx.link(CANCELLED.id, LARK.id),
  ];

  const open = (role: "caretaker" | "viewer" = "caretaker") =>
    renderWithDevice({ route: PROVIDER_ROUTES, url: providerUrl(LARK.id), role, fixtures });

  const rows = () => [...document.querySelectorAll<HTMLLIElement>("main [data-linked-entries] li")];
  const rowWith = (text: string) => rows().find((li) => li.textContent?.includes(text));
  const openOf = (li: Element | undefined) => li?.querySelector<HTMLAnchorElement>('a[aria-label^="Open "]');
  const linkNamed = (name: string) =>
    [...document.querySelectorAll<HTMLAnchorElement>("main a")].find((a) => a.textContent?.trim() === name) ??
    null;
  const backLink = () => linkNamed("Provider");
  const timeOf = (li: Element | undefined) => li?.querySelector<HTMLTimeElement>("time");

  describe("linked entries as timeline rows", () => {
    test("a note and an event: the row's open link, day and time, text, live dot, cancelled badge; no filter links; each opens its entry; Back lands on the provider; a deletion elsewhere sends its notice back to the provider", async () => {
      const device = await open();
      await waitUntil(() => rows().length === 3, "the linked entries");
      const note = rowWith("Asked about the new inhaler");
      const event = rowWith("Follow-up visit");
      // Newest first.
      expect(rows()[0]).toBe(note);
      expect(rows()[1]).toBe(event);

      // The day over the time: rows here aren't grouped by day.
      expect(note?.querySelector("[data-row-day]")?.textContent).toBe("Yesterday");
      expect(timeOf(note)?.textContent).toBe(`Yesterday${formatTime(NOTE_AT)}`);
      expect(timeOf(note)?.dateTime).toBe(NOTE_AT);
      expect(event?.querySelector("[data-row-day]")?.textContent).toBe("May 20");
      expect(timeOf(event)?.textContent).toBe(`May 20${formatTime(EVENT_AT)}`);

      // The timeline row's parts: the open-todo mark, the author (not a filter), no kind filter.
      expect(event?.querySelector("[data-open-todos]")?.textContent).toBe("1 todo");
      expect(note?.querySelector("[data-open-todos]")).toBeNull();
      for (const li of rows()) {
        expect(li.querySelector('a[aria-label^="Show only"]')).toBeNull();
        expect(li.querySelector("a[data-author]")).toBeNull();
        expect(li.querySelector("[data-entry-aside]")).not.toBeNull();
      }
      expect(note?.querySelector("[data-entry-aside]")?.textContent).not.toContain("Former member");

      // Someone writing in a linked note now: the live dot, named.
      expect(note?.querySelector<HTMLElement>("[data-live-dot]")?.textContent).toBe(
        liveDotLabel(["Sam Okafor"]),
      );
      expect(event?.querySelector("[data-live-dot]")).toBeNull();
      // A cancelled linked event: struck through, with the cancelled badge.
      const cancelled = rowWith("Allergy test");
      expect(cancelled?.hasAttribute("data-cancelled")).toBe(true);
      expect(cancelled?.querySelector("[data-cancelled-label]")).not.toBeNull();
      expect(event?.querySelector("[data-cancelled-label]")).toBeNull();

      // Opened from the note, Back reads Provider and lands on the provider.
      await userEvent.click(await found(() => openOf(rowWith("Asked about the new inhaler"))));
      await expect.poll(() => device.location()).toBe(entryUrl(NOTE.id));
      expect((await found(backLink)).getAttribute("href")).toBe(providerUrl(LARK.id));
      await userEvent.click(await found(backLink));
      await expect.poll(() => device.location()).toBe(providerUrl(LARK.id));

      // Deleted on another device while open, the event's notice goes back to the provider.
      await userEvent.click(await found(() => openOf(rowWith("Follow-up visit"))));
      await expect.poll(() => device.location()).toBe(entryUrl(EVENT.id));
      await found(backLink);
      expect((await removeEntry(device.db, EVENT.id)).ok).toBe(true);
      const notice = await found(() => linkNamed("Back to the provider"));
      expect(notice.getAttribute("href")).toBe(providerUrl(LARK.id));
    });

    test("a viewer's ⋯: Print and Copy link, no Delete", async () => {
      await open("viewer");
      await waitUntil(() => rows().length === 3, "the linked entries");
      const actions = rowWith("Follow-up visit")?.querySelector<HTMLButtonElement>(
        'button[aria-label^="Actions for"]',
      );
      await userEvent.click(await found(() => actions));
      await expect.element(page.getByRole("menuitem", { name: "Copy link" })).toBeVisible();
      const items = [...document.querySelectorAll("[role=menuitem]")].map((m) => m.textContent?.trim());
      expect(items).toContain("Print");
      expect(items).not.toContain("Delete");
    });
  });

  // A direct link to an entry has no provider to go back to.
  describe("back from a linked entry", () => {
    test("a direct link to the entry keeps the Timeline", async () => {
      await renderWithDevice({
        route: PROVIDER_ROUTES,
        url: entryUrl(EVENT.id),
        role: "caretaker",
        fixtures,
      });
      const timeline = await found(() => linkNamed("Timeline"));
      expect(timeline.getAttribute("href")).toBe(`/app/groups/${GROUP}/timeline`);
      expect(backLink()).toBeNull();
    });
  });
});
