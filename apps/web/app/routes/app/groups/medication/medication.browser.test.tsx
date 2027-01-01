import { describe, expect, onTestFinished, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { found, waitUntil } from "../../../../../test/found";
import { getByCss } from "../../../../../test/locators";
import { renderWithDevice } from "../../../../../test/device";
import {
  at,
  fx,
  medicationPass,
  newId,
  pgJson,
  recipientHome,
  TEST_USER,
} from "../../../../../test/fixtures";
import { medicationEntriesQuery } from "~/lib/medications/medications.sync";
import { MEDICATION_TYPE_LABELS } from "@caretook/data/domain";
import { medicationPrint } from "@caretook/data/i18n";
import {
  medicationForm as FORM_LABELS,
  medicationStatus as STATUS_LABELS,
  stopReason as STOP_REASON_LABELS,
} from "@caretook/data/labels/medications";
import { changeText, refillBeforeText, scheduleText } from "@caretook/data/schema";
import { appUrls } from "~/lib/app-shell/appUrls";
import { getSync } from "~/lib/sync";
import * as medicationPage from "./route";
import * as provider from "../provider/route";
import {
  ACETAMINOPHEN,
  daysAgo,
  dialogButton,
  DOSES_SQL,
  type DoseRow,
  ELM,
  GROUP,
  LARK,
  LATANOPROST,
  LISINOPRIL,
  LIST,
  MEDICATION_ROUTES,
  medicationUrl,
  medPage,
  menuItem,
  METFORMIN,
  NOTES,
  OPEN_DIALOG,
  OXYBUTYNIN,
  pageAction,
  plain,
  RECIPIENT,
  world,
} from "../medications/medicationWorld";

// A medication's page (medications.mjs's page, notes, offline, viewer and
// 404 steps): the details (its type, or "not set") with the schedule's zone note when the recipient
// lives elsewhere, the prescriber and pharmacy as links to their pages with
// contact actions, refills, the history newest first, a stopped medication's
// how and why, the notes (writable for a writer, made on the first
// keystroke; read-only for a viewer with no actions), someone else's delete while a
// writer has it open (no actions left), and the 404s with no names. The device is offline throughout, so the page here is the offline
// one too. Two browsers writing one document together is live-notes.mjs's; a
// medication or its document reaching another device is roundtrip.mjs's
// sync matrix (6b).

const ROUTES = [
  ...MEDICATION_ROUTES,
  { path: "/app/groups/:groupId/contacts/:providerId", module: provider },
];
const open = (url: string, options: Partial<Parameters<typeof renderWithDevice>[0]> = {}) =>
  renderWithDevice({ route: ROUTES, url, fixtures: world(), ...options });
/** The page is up: its title, notes editor and history (whichever medication the URL names). */
const onPage = () =>
  !!document.querySelector<HTMLElement>("main .ProseMirror") &&
  !!document.querySelector<HTMLElement>("main h1")?.textContent &&
  !!document.querySelector<HTMLElement>("main [data-medication-history]");
const NOT_FOUND = () => page.getByRole("heading", { name: "Not found" });
/** The world with its recipient living in `timeZone`; the schedule's zone note compares it with the device's. */
const recipientIn = (timeZone: string) => [
  world(),
  { ...RECIPIENT, row: { ...RECIPIENT.row, time_zone: timeZone } },
];
const SPRINGFIELD = () =>
  recipientHome({ groupId: GROUP, recipientId: RECIPIENT.id, city: "Springfield", state: "IL" });
const DEVICE_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
/** What the history says for a change of `medicationId`'s (`changeText`). */
const said = (medicationId: string, details: Omit<Parameters<typeof changeText>[0], "medicationId">) =>
  changeText({ medicationId, ...details });

describe("the page", () => {
  test("Lisinopril's details, its prescriber and pharmacy as links with contact actions, and its doses and changes newest first; without notes it opens with an empty editor and no document, and the first keystroke makes it (subject medication)", async () => {
    const device = await open(medicationUrl(LISINOPRIL.id), { fixtures: recipientIn(DEVICE_ZONE) });
    await waitUntil(onPage, "the page");
    await waitUntil(() => medPage().editable === "true", "an editable editor");
    expect(medPage().notes).toBe("");
    expect(await device.query("SELECT id FROM note_document WHERE id = ?", [LISINOPRIL.id])).toEqual([]);
    await userEvent.click(await found(NOTES));
    await userEvent.keyboard("Crush into yogurt");
    await expect
      .poll(() =>
        device.query("SELECT subject, medication_id, entry_id FROM note_document WHERE id = ?", [
          LISINOPRIL.id,
        ]),
      )
      .toEqual([{ subject: "medication", medication_id: LISINOPRIL.id, entry_id: null }]);
    const state = medPage();
    expect(state).toMatchObject({
      h1: "Lisinopril 10 mg",
      badge: null,
      details: `${FORM_LABELS.tablet} · 1 tablet`,
    });
    expect(state.rows.schedule).toBe("Morning");
    expect(state.rows.type).toBe(MEDICATION_TYPE_LABELS.prescription);
    // The row has its label.
    expect(document.querySelector<HTMLElement>('main [data-detail="type"] dt')?.textContent).toBeTruthy();
    expect(state.rows.reason).toBe("Blood pressure");
    expect(state.rows.directions).toMatch(/^Once every morning/);
    expect(state.rows.started).toBeTruthy();
    expect(state.providers).toEqual([
      ["prescriber", "Dr. Mira Lark", `/app/groups/${GROUP}/contacts/${LARK.id}`, true],
      ["pharmacy", "Elm Street Pharmacy", `/app/groups/${GROUP}/contacts/${ELM.id}`, true],
    ]);
    const q = medicationEntriesQuery(LISINOPRIL.id);
    const ids = (await device.query<{ id: string }>(q.sql, q.params)).map((r) => r.id);
    expect(state.history.map((h) => h.id)).toEqual(ids);
    expect(state.history.filter((h) => h.kind === "medicationChange").map((h) => h.text)).toEqual([
      "Changed strength 5 mg → 10 mg",
      said(LISINOPRIL.id, { change: "started" }),
    ]);
    expect(state.history.at(-1)?.text).toBe(said(LISINOPRIL.id, { change: "started" }));
    expect(state.history.filter((h) => h.kind === "dose").map((h) => h.text)).toEqual([
      "Given 1 tablet",
      "Given 1 tablet",
    ]);

    // The prescriber's name opens their page.
    await userEvent.click(getByCss('main li[data-medication-provider="prescriber"] a[data-provider-name]'));
    await expect.poll(device.location).toBe(`/app/groups/${GROUP}/contacts/${LARK.id}`);
  });

  test("the history keeps each refill, with the fill before it under it", async () => {
    const fill = (filledOn: string, refillsLeft: number) => ({
      lastFilledOn: filledOn,
      quantity: "60 tablets",
      refillsLeft,
      rxNumber: "RX 4410-2291",
    });
    const fills = [fill("2026-10-20", 3), fill("2026-11-20", 2), fill("2026-12-20", 1)];
    const refills = [1, 2].map((n) => ({
      medicationId: METFORMIN.id,
      change: "refilled" as const,
      before: fills[n - 1],
      after: fills[n],
    }));
    const at18 = (day: string) => `${day}T18:00:00.000Z`;
    await open(medicationUrl(METFORMIN.id), {
      fixtures: [
        world(),
        ...refills.map((details) =>
          fx.medicationChange({
            medicationId: METFORMIN.id,
            occurredAt: at18(details.after!.lastFilledOn),
            details: JSON.stringify(details),
          }),
        ),
      ],
    });
    await waitUntil(onPage, "the page");
    const lines = [
      ...document.querySelectorAll<HTMLElement>(
        'main [data-medication-history] li[data-kind="medicationChange"]',
      ),
    ].map((li) => li.textContent ?? "");
    for (const details of refills) {
      const saved = at18(details.after!.lastFilledOn);
      const line = lines.find((text) => text.includes(changeText(details, [], undefined, saved)));
      expect(line).toContain(refillBeforeText(details, undefined, saved));
    }
  });

  test("with no schedule a writer sets it where it would be, and the strip stays under its words; a viewer reads that it is unknown", async () => {
    const unset = fx.medication({ name: "Examplol", schedule: { type: "unknown" } });
    const unknown = scheduleText({ type: "unknown" });
    const strip = () => document.querySelector('[data-detail="schedule"] [data-schedule-strip]');
    const viewer = await open(medicationUrl(unset.id), { fixtures: [world(), unset], role: "viewer" });
    await waitUntil(onPage, "the page");
    expect(medPage().rows.schedule).toBe(unknown);
    expect(strip()).toBeNull();
    await viewer.screen.unmount();

    await open(medicationUrl(unset.id), { fixtures: [world(), unset] });
    await waitUntil(() => !!strip(), "the strip");
    expect(medPage().rows.schedule).not.toContain(unknown);
    await userEvent.click(getByCss('[data-schedule-strip] [data-pill="evening"]'));
    await expect.poll(() => medPage().rows.schedule).toMatch(/^Evening/);
    expect(strip()).not.toBeNull();
  });

  test("with the recipient in another zone, the schedule says whose times they are", async () => {
    // Chicago is neither zone the tests run in, so it is always another zone.
    const unset = fx.medication({ name: "Examplol", schedule: { type: "unknown" } });
    const comfort = medicationPass({
      name: "Comfort",
      timing: pgJson({ type: "asNeeded", maxPerDay: 4, minMinutes: 240 }),
    });
    const inComfort = fx.medication({
      name: "Placebol",
      schedule: { type: "scheduled", slots: [{ passId: comfort.id }] },
    });
    const fixtures = [recipientIn("America/Chicago"), SPRINGFIELD(), unset, comfort, inComfort];
    const timed = await open(medicationUrl(LISINOPRIL.id), { fixtures });
    await waitUntil(onPage, "the page");
    expect(medPage().rows.schedule).toContain("Times are in Springfield, IL time");
    await timed.screen.unmount();

    // One that names no time has none to place (B-5310).
    for (const { id } of [ACETAMINOPHEN, unset, inComfort]) {
      const untimed = await open(medicationUrl(id), { fixtures, role: "viewer" });
      await waitUntil(onPage, "the page");
      expect(medPage().rows.schedule).not.toContain("Times are in");
      await untimed.screen.unmount();
    }
  });

  test("a discontinued medication says so, with the reason and the note, its stop first in the history", async () => {
    await open(medicationUrl(OXYBUTYNIN.id));
    await waitUntil(onPage, "the page");
    const state = medPage();
    expect(state.badge).toBe(STATUS_LABELS.discontinued);
    // Added before types.
    expect(state.rows.type).toBe(medicationPrint.text.page.details.typeNotSet);
    expect(state.stopped).toMatch(
      new RegExp(
        `^${STATUS_LABELS.discontinued} \\w{3} \\d{1,2}, \\d{4} · ${STOP_REASON_LABELS.sideEffects}`,
      ),
    );
    expect(state.stopped).toContain("Dry mouth");
    expect(state.history[0]?.text).toBe(
      said(OXYBUTYNIN.id, { change: "stopped", stopStatus: "discontinued", stopReason: "sideEffects" }),
    );
  });

  test("the Reason and the refill quantity keep a number with its unit (B-2928); refills show on the page, the refill wrote no change entry, and only the pharmacy is listed", async () => {
    const reason = "Keep glucose under 180 mg/dL";
    await open(medicationUrl(LATANOPROST.id), {
      fixtures: [world(), { ...LATANOPROST, row: { ...LATANOPROST.row, reason } }],
    });
    await waitUntil(
      () => onPage() && !!document.querySelector<HTMLElement>("main li[data-medication-provider]"),
      "the page",
    );
    const shown = (id: string) => document.querySelector(`main [data-detail="${id}"] dd`)?.textContent;
    expect(shown("reason")).toBe("Keep glucose under 180\u00a0mg/dL");
    expect(shown("quantity")).toBe("1 bottle (2.5\u00a0mL)");
    const state = medPage();
    expect(state.rows.quantity).toBe("1 bottle (2.5 mL)");
    expect(state.rows["refills-left"]).toBe("3");
    expect(state.rows["rx-number"]).toBe("RX 0104-2277");
    expect(state.rows["last-filled"]).toBeTruthy();
    expect(state.history.filter((h) => h.kind === "medicationChange").map((h) => h.text)).toEqual([
      said(LATANOPROST.id, { change: "started" }),
    ]);
    expect(state.providers.map((p) => p[0])).toEqual(["pharmacy"]);
  });
});

describe("the ingredients", () => {
  const within = () =>
    [...document.querySelectorAll<HTMLElement>("main [data-ingredient]")].map((li) => plain(li));
  const openWith = async (medication: ReturnType<typeof fx.medication>) => {
    await open(medicationUrl(medication.id), { fixtures: [world(), medication] });
    await waitUntil(onPage, "the page");
  };

  test("a multivitamin's first six, then all twenty in place, under a title that doesn't list them", async () => {
    const lines = Array.from({ length: 20 }, (_, i) => ({ name: `vitamin ${i + 1}`, strength: "2 mg" }));
    await openWith(fx.medication({ name: "Daily Multi", ingredients: { per: "2 gummies", lines } }));
    expect(plain(document.querySelector("main h1"))).toBe("Daily Multi");
    expect(within()).toEqual([1, 2, 3, 4, 5, 6].map((n) => `Vitamin ${n} 2 mg`));
    expect(plain(document.querySelector("main [data-ingredients-per]"))).toBe("Amounts per 2 gummies");
    await userEvent.click(page.getByRole("button", { name: "Show all 20" }));
    await expect.poll(() => within().length).toBe(20);
    expect(document.querySelector("main [data-show-ingredients]")).toBeNull();
  });

  test("a combination's two, its strength still in the title", async () => {
    await openWith(
      fx.medication({
        name: "Hydrocodone-acetaminophen",
        ingredients: {
          lines: [
            { name: "hydrocodone", strength: "5 mg" },
            { name: "acetaminophen", strength: "325 mg" },
          ],
        },
      }),
    );
    expect(plain(document.querySelector("main h1"))).toBe("Hydrocodone-acetaminophen 5-325 mg");
    expect(within()).toEqual(["Hydrocodone 5 mg", "Acetaminophen 325 mg"]);
  });

  test("no section for a plain medication: its title says it", async () => {
    await openWith(fx.medication({ name: "Losartan", strength: "25 mg" }));
    expect(plain(document.querySelector("main h1"))).toBe("Losartan 25 mg");
    expect(document.querySelector("main [data-ingredient-list]")).toBeNull();
  });

  /** The other medicines named, by where each link goes. */
  const alsoIn = () =>
    [...document.querySelectorAll<HTMLElement>("main [data-also-in-medication] a")].map((a) =>
      a.getAttribute("href"),
    );
  const COLD = fx.medication({
    name: "Daytime Cold",
    ingredients: { lines: [{ name: "guaifenesin" }, { name: "acetaminophen", strength: "325 mg" }] },
  });
  const STOPPED = fx.medication({ name: "Tylenol", status: "completed" });
  // As a picked suggestion is saved, and a liquid's strength is.
  const LIQUID = fx.medication({
    name: "Acetaminophen (Tylenol)",
    ingredients: { per: "5 mL", lines: [{ strength: "160 mg" }] },
  });

  test("the other current medicines that hold one of them, each a link: under the ingredients, and in a plain one's header; a stopped one names none and is never named", async () => {
    const device = await open(medicationUrl(COLD.id), { fixtures: [world(), COLD, STOPPED, LIQUID] });
    await waitUntil(onPage, "the page");
    await expect.poll(alsoIn).toEqual([ACETAMINOPHEN, LIQUID].map((m) => medicationUrl(m.id)));
    expect(plain(document.querySelector(`main [data-also-in-medication="${LIQUID.id}"]`))).toContain(
      "160 mg/5 mL",
    );
    // What they share, and not what only this one holds.
    expect(document.querySelector("main [data-also-in]")?.textContent).toMatch(/: Acetaminophen$/);
    expect(document.querySelector("main [data-also-in]")?.textContent).not.toContain("Guaifenesin");
    expect(document.querySelector("main header [data-also-in]")).toBeNull();
    await userEvent.click(getByCss(`main [data-also-in-medication="${ACETAMINOPHEN.id}"] a`));
    await expect.poll(device.location).toBe(medicationUrl(ACETAMINOPHEN.id));
    await expect.poll(alsoIn).toEqual([LIQUID, COLD].map((m) => medicationUrl(m.id)));
    expect(document.querySelector("main header [data-also-in]")).toBeTruthy();
  });

  test("a stopped medicine's page names no other", async () => {
    await open(medicationUrl(STOPPED.id), { fixtures: [world(), COLD, STOPPED] });
    await waitUntil(onPage, "the page");
    expect(alsoIn()).toEqual([]);
  });
});

describe("Log", () => {
  const LOG = () =>
    document.querySelector<HTMLElement>(
      'main header [data-region="actions"] :is([data-log-dose], [data-log-as-needed])',
    );
  const ONCE = fx.medication({ name: "Ondansetron", schedule: { type: "asNeeded", maxPerDay: 1 } });

  // Past its maximum it asks first: medicationCard.browser.test.tsx.
  test("a one-tap log offers Undo as a toast, as Schedule does, which takes back that dose", async () => {
    const device = await open(medicationUrl(ONCE.id), { fixtures: [world(), ONCE] });
    const doses = async () =>
      (await device.query<DoseRow>(DOSES_SQL)).filter((d) => d.medicationId === ONCE.id).length;
    await userEvent.click(await found(LOG));
    const toast = page.getByRole("alertdialog", { name: "Ondansetron logged" });
    await expect.element(toast).toBeVisible();
    await expect.poll(doses).toBe(1);
    await userEvent.click(toast.getByRole("button", { name: "Undo" }));
    await expect.poll(doses).toBe(0);
    await expect.element(toast).not.toBeInTheDocument();
    await waitUntil(
      () => !medPage().history.some((h) => h.kind === "dose"),
      "the dose gone from the history",
    );
  });

  test("a scheduled one opens the Dose sheet on it, and closing it comes back to the page; a dose saved in that sheet offers Undo on the page, which takes back that dose", async () => {
    const device = await open(medicationUrl(LISINOPRIL.id));
    await userEvent.click(await found(LOG));
    await expect.element(page.getByRole("dialog", { name: "Log a dose" })).toBeVisible();
    expect(device.location()).toBe(appUrls.medicationListDose(GROUP, LISINOPRIL.id));
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => device.location()).toBe(medicationUrl(LISINOPRIL.id));
    await waitUntil(onPage, "the page again");

    const doses = async () =>
      (await device.query<DoseRow>(DOSES_SQL)).filter((d) => d.medicationId === LISINOPRIL.id).length;
    const before = await doses();
    await userEvent.click(await found(LOG));
    const sheet = page.getByRole("dialog", { name: "Log a dose" });
    await userEvent.click(sheet.getByRole("button", { name: "Log dose" }));
    await expect.poll(() => device.location()).toBe(medicationUrl(LISINOPRIL.id));
    const toast = page.getByRole("alertdialog", { name: "Lisinopril logged" });
    await expect.element(toast).toBeVisible();
    expect(await doses()).toBe(before + 1);
    await userEvent.click(toast.getByRole("button", { name: "Undo" }));
    await expect.poll(doses).toBe(before);
  });

  test.each([
    ["a viewer", LISINOPRIL, "viewer"],
    ["a stopped medication", OXYBUTYNIN, "caretaker"],
  ] as const)("%s has none", async (_, medication, role) => {
    const device = await open(medicationUrl(medication.id), { role });
    await waitUntil(onPage, "the page");
    await device.settle();
    expect(LOG()).toBeNull();
  });
});

describe("the notes", () => {
  test("a viewer reads the notes read-only, with no Edit, status or Delete actions", async () => {
    await open(medicationUrl(METFORMIN.id), { role: "viewer" });
    await waitUntil(() => !!NOTES()?.textContent?.includes("applesauce"), "the notes");
    expect(medPage()).toMatchObject({ editable: "false", readonly: "true", actions: false });
    expect(document.querySelector('main button[aria-label="Actions for Metformin 500 mg"]')).toBeNull();
    expect(menuItem("Delete")).toBeUndefined();
  });
});

/** The deleted notice's way out, where focus goes once what had it is gone. */
const NOTICE_LINK = () => document.querySelector<HTMLElement>('main [role="alert"] a');
const focusIsOnNotice = () =>
  expect.poll(() => !!NOTICE_LINK() && document.activeElement === NOTICE_LINK()).toBe(true);
/** Once the page is still and a restore of focus has had its frames (React Aria's one, the sheet's two). */
const focusSettles = async (device: { settle: () => Promise<unknown> }) => {
  await device.settle();
  for (let i = 0; i < 10; i++) await new Promise(requestAnimationFrame);
};
/** Whether focus was ever on the deleted notice, from here on. */
const watchNotice = () => {
  let was = false;
  const look = (e: FocusEvent) => (was ||= !!(e.target as Element).closest('main [role="alert"]'));
  document.addEventListener("focusin", look);
  onTestFinished(() => document.removeEventListener("focusin", look));
  return () => was;
};

describe("deleted by someone else", () => {
  const TITLE = "Lisinopril 10 mg";
  /** Someone else's delete of it, arriving as a sync would bring it. */
  const deletedByAnother = { ...LISINOPRIL, row: { ...LISINOPRIL.row, deleted_at: at(daysAgo(0, 11)) } };
  const menu = () => document.querySelector<HTMLElement>(`main button[aria-label="Actions for ${TITLE}"]`);
  const backLink = () => page.getByRole("link", { name: "Back to medications" });
  const openAsWriter = async () => {
    const device = await open(medicationUrl(LISINOPRIL.id), { role: "caretaker" });
    await waitUntil(onPage, "the page");
    expect(medPage().actions).toBe(true);
    expect(menu()).not.toBeNull();
    return device;
  };
  /** The page stays and says so, with nothing to act on it with and nothing left over it. */
  const saysDeleted = async (device: Awaited<ReturnType<typeof open>>) => {
    await device.settle();
    await expect.element(page.getByText("This medication was deleted.")).toBeVisible();
    await waitUntil(() => !OPEN_DIALOG() && !menuItem("Delete"), "any dialog or menu to close");
    expect(device.location()).toBe(medicationUrl(LISINOPRIL.id));
    expect(medPage()).toMatchObject({ h1: TITLE, actions: false });
    expect(menu()).toBeNull();
    expect(await device.queued()).toEqual([]);
    await userEvent.click(backLink());
    await expect.poll(device.location).toBe(LIST);
  };

  /** From the list, undeleted as a sync would bring it, and its page again. */
  const bringBack = async (device: Awaited<ReturnType<typeof open>>) => {
    await device.sync([LISINOPRIL]);
    await userEvent.click(
      await found(() =>
        document.querySelector<HTMLElement>(`main a[href="${medicationUrl(LISINOPRIL.id)}"]`),
      ),
    );
    await waitUntil(() => onPage() && medPage().actions, "the page");
  };

  test("between the loader's read and the first paint: the same", async () => {
    const loads = medicationPage.clientLoader;
    const device = await open(medicationUrl(LISINOPRIL.id), {
      role: "caretaker",
      route: ROUTES.map((r) =>
        r.module !== medicationPage
          ? r
          : {
              ...r,
              module: {
                ...medicationPage,
                clientLoader: async (args: Parameters<typeof loads>[0]) => {
                  const loaded = await loads(args);
                  await getSync().powersync.execute("UPDATE medication SET deleted_at = ? WHERE id = ?", [
                    at(daysAgo(0, 11)),
                    LISINOPRIL.id,
                  ]);
                  // As a sync would: nothing of this device's to upload.
                  await getSync().powersync.execute("DELETE FROM ps_crud");
                  return loaded;
                },
              },
            },
      ),
    });
    // Nothing had focus, so nothing lost it.
    await expect.element(page.getByText("This medication was deleted.")).toBeVisible();
    await focusSettles(device);
    expect(document.activeElement).toBe(document.body);
    await saysDeleted(device);
  });

  test("with the ⋯ menu open: it closes; the Discontinue… dialog closes the same; with the Delete dialog open it closes and focus goes to the notice's link", async () => {
    const device = await openAsWriter();
    await userEvent.click(await found(menu));
    await found(() => menuItem("Delete"));
    await device.sync([deletedByAnother]);
    await saysDeleted(device);

    // Discontinue… is a form.
    await bringBack(device);
    await pageAction(TITLE, "Discontinue…");
    await waitUntil(() => dialogButton("Cancel"), "the dialog");
    await device.sync([deletedByAnother]);
    await saysDeleted(device);

    // Focus in any of the page's dialogs or its menu moves the same way: Delete's dialog stands for them.
    await bringBack(device);
    await pageAction(TITLE, "Delete");
    await waitUntil(() => dialogButton("Cancel"), "the dialog");
    await waitUntil(() => OPEN_DIALOG()?.contains(document.activeElement), "focus in the dialog");
    await device.sync([deletedByAnother]);
    await focusIsOnNotice();
    await focusSettles(device);
    await focusIsOnNotice();
    await saysDeleted(device);
  });

  test("with a control that stays focused (Back): focus stays on it", async () => {
    const device = await openAsWriter();
    (await found(menu)).focus();
    const stays = await found(() => document.querySelector<HTMLElement>("main a"));
    stays.focus();
    await device.sync([deletedByAnother]);
    await expect.element(page.getByText("This medication was deleted.")).toBeVisible();
    await focusSettles(device);
    expect(document.activeElement).toBe(stays);
  });

  // The actions are gone by the time each of these answers arrives.
  const heldAnswer = async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    let answered = () => {};
    const done = new Promise<void>((resolve) => (answered = resolve));
    const errors = vi.spyOn(console, "error");
    onTestFinished(() => errors.mockRestore());
    const thrown: unknown[] = [];
    const caught = (e: ErrorEvent | PromiseRejectionEvent) => thrown.push(e);
    window.addEventListener("error", caught);
    window.addEventListener("unhandledrejection", caught);
    onTestFinished(() => {
      window.removeEventListener("error", caught);
      window.removeEventListener("unhandledrejection", caught);
    });
    const acts = medicationPage.clientAction;
    const device = await open(medicationUrl(LISINOPRIL.id), {
      role: "caretaker",
      route: ROUTES.map((r) =>
        r.module !== medicationPage
          ? r
          : {
              ...r,
              module: {
                ...medicationPage,
                clientAction: async (args: Parameters<typeof acts>[0]) => {
                  const result = await acts(args);
                  await gate;
                  answered();
                  return result;
                },
              },
            },
      ),
    });
    await waitUntil(onPage, "the page");
    return {
      device,
      /** Let the answer through; nothing may be thrown or logged by it. */
      answer: async () => {
        release();
        await done;
        await device.settle();
        expect(thrown).toEqual([]);
        expect(errors).not.toHaveBeenCalled();
      },
    };
  };

  test("while Mark completed waits for its answer: the dialog closes, the page stays, and the answer does nothing", async () => {
    const { device, answer } = await heldAnswer();
    await pageAction(TITLE, "Mark completed");
    await userEvent.click(await found(() => dialogButton("Mark completed")));
    await device.sync([deletedByAnother]);
    await waitUntil(() => !medPage().actions && !OPEN_DIALOG(), "the actions and dialog to go");
    await answer();
    await expect.element(page.getByText("This medication was deleted.")).toBeVisible();
    expect(device.location()).toBe(medicationUrl(LISINOPRIL.id));
    expect(medPage().actions).toBe(false);
  });

  test("a delete made here, the row first: the page leaves for the list, and the answer after does nothing", async () => {
    const { device, answer } = await heldAnswer();
    const noticed = watchNotice();
    await pageAction(TITLE, "Delete");
    await userEvent.click(await found(() => dialogButton("Delete")));
    await expect.poll(device.location).toBe(LIST);
    await answer();
    expect(noticed()).toBe(false);
    expect(device.location()).toBe(LIST);
    expect(OPEN_DIALOG()).toBeNull();
  });
});

describe("deleting it here", () => {
  const TITLE = "Metformin 500 mg";
  const MEDICATION_ROW =
    "SELECT name, json_extract(ingredients, '$.lines[0].strength') AS strength, dose, directions, reason, schedule, prescriber_id, pharmacy_id, deleted_at FROM medication WHERE id = ?";
  const AS_IT_WAS = {
    name: "Metformin",
    strength: "500 mg",
    dose: "1 tablet",
    directions: "Twice a day with meals.",
    reason: "Type 2 diabetes",
    prescriber_id: LARK.id,
    pharmacy_id: ELM.id,
    deleted_at: null,
  };
  const DOSE_CHANGED = fx.medicationChange({
    medicationId: METFORMIN.id,
    occurredAt: at(daysAgo(3, 9)),
    details: JSON.stringify({
      medicationId: METFORMIN.id,
      change: "changed",
      fields: ["dose"],
      before: { dose: "2 tablets" },
      after: { dose: "1 tablet" },
    }),
  });
  const STARTED_ID = world().find(
    (f) =>
      f.table === "timeline_entry" &&
      typeof f.row.details === "string" &&
      f.row.details.includes(`"medicationId":"${METFORMIN.id}"`),
  )?.id;

  test("the seeded notes show in the editor, writable for a caretaker; confirming Delete leaves for the list with Undo; the row is scrubbed; Undo brings it back with its notes and history, the kept history in the PATCH; the ⋯ lists Edit, Manage tags and the status actions, each with an icon, and Edit opens the sheet", async () => {
    const device = await open(medicationUrl(METFORMIN.id), {
      role: "caretaker",
      fixtures: [world(), DOSE_CHANGED],
    });
    await waitUntil(() => onPage() && !!NOTES()?.textContent?.includes("applesauce"), "the page");
    expect(medPage().editable).toBe("true");
    expect(medPage().actions).toBe(true);
    // Edit is in the ⋯ menu, not a button beside it.
    expect(document.querySelector<HTMLElement>("main [data-edit-medication]")).toBeNull();
    const schedule = (
      await device.query<{ schedule: string }>("SELECT schedule FROM medication WHERE id = ?", [METFORMIN.id])
    )[0]?.schedule;
    await pageAction(TITLE, "Delete");
    await userEvent.click(await found(() => dialogButton("Delete")));
    await expect.poll(device.location).toBe(LIST);

    // Scrubbed here as the server scrubs it.
    const [scrubbed] = await device.query<Record<string, unknown>>(MEDICATION_ROW, [METFORMIN.id]);
    expect(scrubbed).toMatchObject({
      name: "",
      strength: null,
      dose: null,
      directions: null,
      reason: null,
      prescriber_id: null,
      pharmacy_id: null,
    });
    expect(JSON.parse(String(scrubbed?.schedule))).toEqual({ type: "asNeeded" });
    expect(scrubbed?.deleted_at).toBeTruthy();

    await userEvent.click(
      page.getByRole("alertdialog", { name: `Deleted: ${TITLE}` }).getByRole("button", { name: "Undo" }),
    );
    await expect
      .poll(() => device.query(MEDICATION_ROW, [METFORMIN.id]))
      .toEqual([{ ...AS_IT_WAS, schedule }]);

    // The restore uploads the row's content with the kept history (newest first), then its notes.
    const writes = await device.queued();
    expect(writes.map((w) => [w.op, w.type])).toEqual([
      ["PATCH", "medication"],
      ["PATCH", "medication"],
      ["PUT", "note_update"],
    ]);
    expect(writes[0]?.metadata).toBeUndefined();
    expect(writes[1]?.data).toMatchObject({
      deleted_at: null,
      name: "Metformin",
      dose: "1 tablet",
      schedule,
      prescriber_id: LARK.id,
    });
    const kept = JSON.parse(writes[1]?.metadata ?? "null") as { entries: { id: string; details: unknown }[] };
    expect(kept.entries.map((e) => e.id)).toEqual([DOSE_CHANGED.id, STARTED_ID]);
    expect(kept.entries[0]?.details).toEqual(JSON.parse(DOSE_CHANGED.row.details as string));
    expect(writes[2]?.data).toMatchObject({ document_id: METFORMIN.id });

    // Its page again: the notes and the history's wording.
    await userEvent.click(
      await found(() => document.querySelector<HTMLElement>(`main a[href="${medicationUrl(METFORMIN.id)}"]`)),
    );
    await waitUntil(() => onPage() && !!NOTES()?.textContent?.includes("applesauce"), "the page again");
    expect(medPage().h1).toBe(TITLE);
    expect(medPage().history.map((h) => h.text)).toEqual([
      said(METFORMIN.id, {
        change: "changed",
        fields: ["dose"],
        before: { dose: "2 tablets" },
        after: { dose: "1 tablet" },
      }),
      said(METFORMIN.id, { change: "started", after: { name: "Metformin" } }),
    ]);

    await userEvent.click(
      await found(() => document.querySelector<HTMLElement>('main button[aria-label^="Actions for"]')),
    );
    await found(() => menuItem("Edit"));
    const items = [...document.querySelectorAll<HTMLElement>("[role=menuitem]")];
    expect(items.map((m) => m.textContent?.trim())).toEqual([
      "Edit",
      "Manage tags",
      "Mark completed",
      "Discontinue…",
      "Delete",
    ]);
    expect(items.every((m) => m.querySelector("svg"))).toBe(true);
    await userEvent.click(await found(() => menuItem("Edit")));
    await expect.poll(device.location).toBe(`${LIST}/${METFORMIN.id}/edit`);
  });
});

describe("the 404s", () => {
  const OTHER = { group: newId(), recipient: newId() };
  const otherGroup = (member: boolean) => [
    fx.group({ id: OTHER.group, name: "Moreno Family 2" }),
    fx.recipient({
      id: OTHER.recipient,
      groupId: OTHER.group,
      name: "Lou Moreno",
      preferredName: "Grandpa Lou",
    }),
    member && fx.member({ userId: TEST_USER.id, groupId: OTHER.group, role: "owner" }),
  ];
  const TAMSULOSIN = fx.medication({
    name: "Tamsulosin",
    reason: "Prostate",
    groupId: OTHER.group,
    recipientId: OTHER.recipient,
  });
  const DELETED = fx.medication({ name: "Deletedmed", deletedAt: at(daysAgo(1)) });
  const fixtures = (member: boolean) => [world(), otherGroup(member), TAMSULOSIN, DELETED];

  test.each([
    ["a deleted medication", medicationUrl(DELETED.id), true],
    ["another group's medication under this group (the user is in both)", medicationUrl(TAMSULOSIN.id), true],
    ["a medication that isn't on the device", medicationUrl(newId()), true],
    ["a group the user isn't in", `/app/groups/${OTHER.group}/medications/${TAMSULOSIN.id}`, false],
  ])("%s is Not found, with no names", async (_, url, member) => {
    await open(url, { fixtures: fixtures(member) });
    await expect.element(NOT_FOUND()).toBeVisible();
    expect(document.querySelector<HTMLElement>("main")?.textContent).not.toMatch(
      /Tamsulosin|Prostate|Grandpa Lou|Deletedmed/,
    );
  });

  test("another group's medication opens under its own group", async () => {
    await open(`/app/groups/${OTHER.group}/medications/${TAMSULOSIN.id}`, { fixtures: fixtures(true) });
    await expect.element(page.getByRole("heading", { name: /^Tamsulosin/, level: 1 })).toBeVisible();
  });
});
