import type { FileText } from "@caretook/data/domain";
import type { PdfRange } from "~/lib/native/textCapture";
import type { PaperToSort } from "~/lib/paperwork/paperSorted";
import type { PaperReaders } from "~/lib/paperwork/sortPaper";
import type { WebPdf } from "~/lib/scan/webPdf";
import type { GroupRole } from "../../../test/fixtures";

import { afterEach, beforeAll, beforeEach, describe, expect, onTestFinished, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { closeTopLayer } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { clearFlagOverrides, setFlagOverride } from "~/lib/app-shell/flags";
import { clearRecentActions } from "~/lib/app-shell/recentActions";
import { open as openSealed } from "~/lib/documents/documentFile";
import { forgetDeviceFiles, TEXT_AAD, waiting, waitingFileKey } from "~/lib/documents/deviceFiles";
import { PAPER_KINDS } from "~/lib/paperwork/paperKinds";
import { GROUP_TEXT_LIMIT } from "@caretook/data/domain";
import { scan } from "@caretook/data/i18n";
import { handReading } from "~/lib/documents/readingHandover";
import { paperSorted } from "~/lib/paperwork/paperSorted";
import { pagesLeft, readPaper } from "~/lib/paperwork/readPaper";
import * as entryRoute from "~/routes/app/groups/entry/route";
import { drawnJpeg } from "~/routes/app/groups/profile/documentsWorld";
import { blankPart, postedDay, typeDay } from "../../../test/dayField";
import { renderWithDevice } from "../../../test/device";
import { fx, tag, TEST_GROUP, recipientDocument, recipientDocumentText } from "../../../test/fixtures";
import { found, waitUntil } from "../../../test/found";
import { getByCss } from "../../../test/locators";
import { madeUpPaperPdf } from "../../../test/madeUpPaperPdf";
import { madeUpPdf } from "../../../test/madeUpPdf";

// The app's SQLite: the browser's, which has the same class.
vi.mock("@powersync/capacitor", async () => ({
  PowerSyncDatabase: (await import("@powersync/web")).PowerSyncDatabase,
}));
vi.mock("capacitor-secure-storage-plugin", () => import("../../../test/emptyKeychain"));

/**
 * How a file's other pages are read: at once, or `held` until let go or stopped, as a slow reader's page in hand is;
 * `until`: up to that page; `blank`: they have no words, and are not opened.
 */
const further = vi.hoisted(() => ({
  held: null as Promise<void> | null,
  until: null as number | null,
  blank: false,
  fails: false,
  /** What the group has can't be read for the check. */
  readsFail: false,
  /** A medicine the paper's readers give no more, though its line is printed. */
  lost: null as string | null,
}));
vi.mock("~/lib/scan/webPdf", async (original) => {
  type Read = (file: Blob, stop?: AbortSignal, on?: () => void, range?: PdfRange) => Promise<WebPdf>;
  const real = await original<{ readWebPdf: Read }>();
  const readWebPdf: Read = async (file, stop, on, range) => {
    if (!range) return real.readWebPdf(file, stop, on);
    if (further.fails) return { failed: "unreadable" };
    if (further.blank) {
      const pages = { pages: 103, pagesRead: range.to - range.from };
      return { text: { lines: [], barcodes: [], ...pages }, pictures: [] };
    }
    const stopped = new Promise<void>((done) =>
      range.enough?.addEventListener("abort", () => done(), { once: true }),
    );
    const read = await real.readWebPdf(file, stop, on, {
      ...range,
      enough: undefined,
      to: further.until ?? range.to,
    });
    if (further.held) await Promise.race([further.held, stopped]);
    return read;
  };
  return { ...real, readWebPdf };
});
vi.mock("~/lib/paperwork/paperFinds.sync", async (original) => {
  const real = await original<{ paperGroup: (...args: unknown[]) => Promise<unknown> }>();
  const paperGroup = (...args: unknown[]) =>
    further.readsFail ? Promise.reject(new Error("The database is closed")) : real.paperGroup(...args);
  return { ...real, paperGroup };
});
// A long paper is sorted here, not in its worker (that is sortPaper's own test): unbuilt, a worker loads every module
// anew for each paper, which on a busy machine outlasts any wait.
vi.mock("~/lib/paperwork/sortPaper", () => ({
  sortPaper: (still: PaperToSort["still"], { paperOf }: PaperReaders) =>
    Promise.resolve(
      paperSorted(still, (text) => {
        const read = paperOf(text);
        return { ...read, rows: read.rows.filter(({ reading }) => reading.values.name !== further.lost) };
      }),
    ),
}));

// The check of a paper, opened from a new paper's page by the file chosen there: what opens ticked, what a stop
// or a change waits for, a time the paper leaves out, the hospital's tag, and what each Save writes. What a
// paper reads as is the rules' own tests' (packages/data/src/domain/scan), and what a save and its Undo write to
// the last row is savePaper's. The paper and everybody on it are made up.

const LISINOPRIL = fx.medication({ name: "Lisinopril", strength: "10 mg" });
const FUROSEMIDE = fx.medication({ name: "Furosemide", strength: "20 mg" });

const LARK = fx.provider({ name: "Mira Lark, MD" });

const open = async (
  role: GroupRole = "owner",
  more: readonly ReturnType<typeof fx.medication>[] = [],
  /** The moment the paper is being added on, as a past day's "+" gives it. */
  at?: string,
  contacts: readonly ReturnType<typeof fx.provider>[] = [],
  events: readonly ReturnType<typeof fx.event>[] = [],
) =>
  renderWithDevice({
    route: [{ path: "/app/groups/:groupId/entries/:entryId", module: entryRoute }],
    url: `${appUrls.newEntry(TEST_GROUP.id, "paperwork")}${at ? `&at=${at}` : ""}`,
    role,
    connected: false,
    fixtures: [[LISINOPRIL, FUROSEMIDE, ...more, ...contacts, ...events]],
  });
type Device = Awaited<ReturnType<typeof open>>;

const pick = async (how: "pdf" | "photos", files: File[], within: ParentNode = document) => {
  const field = await found(() => within.querySelector<HTMLInputElement>(`[data-paper-input="${how}"]`));
  const chosen = new DataTransfer();
  for (const file of files) chosen.items.add(file);
  field.files = chosen.files;
  field.dispatchEvent(new Event("change", { bubbles: true }));
};
const pdf = (pages?: readonly number[]) =>
  new File([madeUpPaperPdf("DischargeTable", pages)], "discharge.pdf", { type: "application/pdf" });
/** A paper of these printed lines alone. */
const typed = (name: string, lines: readonly string[]) =>
  new File([madeUpPdf([lines.map((text, i) => ({ x: 40, top: 40 + i * 30, text }))])], name, {
    type: "application/pdf",
  });
/** A paper of one table: its head, then its rows. */
const table = (name: string, rows: readonly (readonly string[])[]) =>
  new File(
    [
      madeUpPdf([
        [
          { x: 40, top: 40, text: "Medications given during your stay" },
          ...rows.flatMap((cells, down) =>
            cells.map((text, across) => ({ x: 40 + across * 190, top: 80 + down * 30, text })),
          ),
        ],
      ]),
    ],
    name,
    { type: "application/pdf" },
  );
/** A paper that prints no day at all, with one medicine given twice at a time alone. */
const noDay = () =>
  typed("undated.pdf", [
    "Discharge Instructions",
    "Medications",
    "Metoprolol 25 mg tablet - 1 tablet twice a day",
    "Medications given during your stay",
    "ketorolac 30 mg IV 9:15 PM, 11:15 PM",
  ]);
const review = () => document.querySelector<HTMLElement>("[data-scan-review]");
/** A row by its name: of a kind under its heading, or the one that is asked about or was checked, under none. */
const row = async (name: string, group?: string) =>
  found(() => {
    const all = [...document.querySelectorAll<HTMLElement>("[data-scan-row]")].filter(
      (one) => one.querySelector('[data-scan-value="name"]')?.textContent === name,
    );
    const under = (one: HTMLElement) => one.closest<HTMLElement>("[data-scan-group]")?.dataset.scanGroup;
    return all.find((one) => !group || under(one) === group) ?? all.find((one) => !under(one));
  });
/** The card once it asks about this one: those before it are left out. */
const card = async (name: string) => {
  for (;;) {
    const now = await found(() => document.querySelector<HTMLElement>("[data-scan-now]"));
    if (now.textContent.includes(name)) return now;
    const done = document.querySelectorAll("[data-scan-answered-thing]").length;
    const out = await found(() => now.querySelector<HTMLElement>("[data-scan-leave-out]"));
    await userEvent.click(page.elementLocator(out));
    await expect
      .poll(() => document.querySelectorAll("[data-scan-answered-thing]").length)
      .toBeGreaterThan(done);
  }
};
/** The yes on its card. */
const yes = async (name: string) => {
  const own = await card(name);
  await userEvent.click(
    page.elementLocator(await found(() => own.querySelector<HTMLElement>("[data-scan-yes]"))),
  );
};
const ticked = async (name: string, group?: string) => (await row(name, group)).dataset.scanRow === "ticked";
const {
  stay: { heading: STAY },
  condition: { heading: CONDITION },
  home: { heading: HOME },
  visit: { heading: NEXT },
  given: { heading: GIVEN },
  contact: { heading: CONTACT },
} = PAPER_KINDS;
const tick = async (name: string, group: string) =>
  userEvent.click(page.elementLocator(await row(name, group)).getByRole("checkbox"));
const saveButton = () => found(() => document.querySelector<HTMLButtonElement>("[data-scan-save]"));
const save = async () => {
  await userEvent.click(page.elementLocator(await saveButton()));
  await waitUntil(() => !review(), "the check closed");
};

/** The question a row asks of one of its values, and a tap on one of its answers. */
const asked = (key: string) =>
  document.querySelector<HTMLElement>(`[data-scan-part="to-check"] [data-scan-ask$="-${key}"]`);
const answer = async (key: string, value: string) =>
  userEvent.click(
    page.elementLocator(
      await found(() => asked(key)?.querySelector<HTMLElement>(`[data-scan-answer="${value}"]`)),
    ),
  );
/** A tap on "Fix it" under what a row shows. */
const fix = async (name: string) => {
  const own = await row(name, GIVEN);
  const button = page.elementLocator(own).getByRole("button", { name: /Fix it/ });
  await userEvent.click(button);
};
/** A tap on a row's name, which opens any row. */
const openByName = async (name: string) =>
  userEvent.click(
    page.elementLocator(
      await found(() =>
        [...document.querySelectorAll<HTMLElement>('[data-scan-value="name"]')].find(
          (one) => one.textContent === name,
        ),
      ),
    ),
  );
/** A tap on "Yes" under a row's directions. */
const sayRight = async (name: string) => {
  const own = await row(name, HOME);
  await userEvent.click(
    page.elementLocator(
      await found(() =>
        own.querySelector<HTMLElement>('[data-scan-ask$="-directions"] [data-scan-answer="yes"]'),
      ),
    ),
  );
};

const medications = (device: Device) =>
  device.query<{ id: string; name: string; strength: string | null; status: string }>(
    "SELECT id, name, json_extract(ingredients, '$.lines[0].strength') AS strength, status FROM medication WHERE deleted_at IS NULL ORDER BY name, status",
  );
const doses = (device: Device) =>
  device.query<{ details: string; note: string | null }>(
    `SELECT details, json_extract(details, '$.note') AS note FROM timeline_entry
     WHERE kind = 'dose' AND deleted_at IS NULL`,
  );
const papers = (device: Device) =>
  device.query<{ id: string; title: string | null; details: string | null }>(
    "SELECT id, title, details FROM timeline_entry WHERE kind = 'paperwork' AND deleted_at IS NULL",
  );

// The PDF reader, loaded ahead: a slow machine takes most of the first test's wait for its rows to load it.
beforeAll(async () => void (await import("~/lib/scan/webPdf")));
beforeEach(async () => {
  Object.assign(further, { held: null, until: null, blank: false, fails: false, lost: null });
  setFlagOverride("paperwork", true);
  await forgetDeviceFiles();
});
afterEach(async () => {
  clearFlagOverrides();
  clearRecentActions();
  await forgetDeviceFiles();
});

describe("a paper's check", () => {
  test("new medicines and whole doses open ticked; a stop and a change are asked about; with nothing ticked the paper alone is saved, as titled", async () => {
    const device = await open();
    await pick("pdf", [pdf()]);
    expect(await ticked("Metoprolol", HOME)).toBe(true);
    expect(await ticked("Ceftriaxone", GIVEN)).toBe(true);
    expect(await ticked("Ondansetron", GIVEN)).toBe(true);
    // Two of the group's own, the strength in doubt, and the three contacts the paper names.
    expect(document.querySelector<HTMLElement>("[data-scan-need-look]")?.dataset.scanNeedLook).toBe("6");
    // What wasn't read surely is asked over its printed line: a strength, by the list's own rules.
    await card("Acetaminophen");
    expect(asked("strength")).not.toBeNull();
    // A dose with only its day printed is no question: the row says that it isn't logged, over the words.
    expect(asked("first")).toBeNull();
    const heparin = await row("Heparin", GIVEN);
    expect(heparin.dataset.scanRow).toBe("ticked");
    expect(heparin.textContent).toContain("Doses not logged: no time was read");
    expect(heparin.querySelector("[data-scan-strip]")?.textContent).toContain("eparin");
    // What the paper itself is saved with stands under what is asked and the rows.
    const about = document.querySelector("[data-scan-about]")!;
    expect(heparin.compareDocumentPosition(about) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // What the stop and the change would do is said on the card, with the paper's own words at rest.
    const change = (await card("Furosemide")).querySelector("[data-scan-act=change] [data-scan-note]");
    expect(change?.textContent).toContain("40 mg");
    expect(change?.textContent).toContain("20 mg");
    const stop = await card("Lisinopril");
    expect(stop.querySelector("[data-scan-act=stop] [data-scan-note]")?.textContent).toContain("Dec 21");
    expect(stop.querySelector("[data-scan-strip]")?.textContent).toContain(
      "STOP taking until your follow-up visit",
    );
    // The stop is said on its own row, not once more over them all.
    expect(document.querySelector("[data-scan-held]")).toBeNull();
    // The metoprolol given last goes on at home.
    expect((await row("Metoprolol", GIVEN)).querySelector("[data-paper-last-dose]")).not.toBeNull();
    expect((await row("Ceftriaxone", GIVEN)).querySelector("[data-paper-last-dose]")).toBeNull();
    // The paper's own day, and nothing written yet.
    expect(postedDay("paper-day")).toBe("2026-12-21");
    expect(await papers(device)).toEqual([]);

    // What was read clearly stands first, each under its kind, and so do the lines left out.
    const groups = [...document.querySelectorAll<HTMLElement>("[data-scan-group]")].map((group) => [
      group.closest<HTMLElement>('[data-scan-part="to-check"], [data-scan-part="others"]')?.dataset.scanPart,
      group.dataset.scanGroup,
    ]);
    expect(groups).toEqual([
      [undefined, STAY],
      [undefined, CONDITION],
      [undefined, HOME],
      [undefined, NEXT],
      [undefined, GIVEN],
      // A visit already past.
      ["others", NEXT],
      // A contact the paper names twice.
      ["others", CONTACT],
    ]);
    expect(document.querySelector<HTMLDetailsElement>('[data-scan-part="others"]')?.open).toBe(false);
    // A stop is never among those lines.
    expect(document.querySelector('[data-scan-part="others"]')?.textContent).not.toContain("Lisinopril");
    // The hospital's tag is one checkbox, ticked, the last line under its rows.
    const tags = [...document.querySelectorAll<HTMLInputElement>("[data-paper-tag]")];
    expect(tags.map(({ type, checked }) => [type, checked])).toEqual([["checkbox", true]]);
    const given = document.querySelector(`[data-scan-group="${GIVEN}"]`);
    expect(given?.lastElementChild?.querySelector("[data-paper-tag]")).toBe(tags[0]);
    for (const box of document.querySelectorAll<HTMLInputElement>("[data-scan-row=ticked] [type=checkbox]"))
      box.click();
    await waitUntil(() => !document.querySelector("[data-scan-row=ticked]"), "every row unticked");
    // Things are still to check, and the paper alone is saved.
    expect(document.querySelector("[data-scan-need-look]")).not.toBeNull();
    const check = page.elementLocator(await found(review));
    await userEvent.fill(check.getByRole("textbox", { name: "Title" }), "Home from Cedar Hill");
    await userEvent.fill(check.getByRole("textbox", { name: "Summary" }), "Call the clinic for a fever.");
    await save();
    expect(await papers(device)).toMatchObject([
      { title: "Home from Cedar Hill", details: JSON.stringify({ summary: "Call the clinic for a fever." }) },
    ]);
    expect((await medications(device)).map(({ name }) => name)).toEqual(["Furosemide", "Lisinopril"]);
    expect(await doses(device)).toEqual([]);
  });

  test("a hospital dose of a medicine for home whose card nobody answered says what Save does with it now", async () => {
    await open();
    await pick("pdf", [
      typed("both.pdf", [
        "Discharge Instructions",
        "Discharge Date: 12/21/2026",
        "Medications to take at home",
        "Metoprolol 25 mg tablet - 1 tablet twice a day",
        "Medications given during your stay",
        "metoprolol 25 mg oral 12/20/2026 9:00 AM",
      ]),
    ]);
    const given = () => row("Metoprolol", GIVEN);
    const last = async () => !!(await given()).querySelector("[data-paper-last-dose]");
    expect((await given()).dataset.scanRow).toBe("ticked");
    expect(await last()).toBe(false);
    await card("Metoprolol");
    await sayRight("Metoprolol");
    await expect.poll(last).toBe(true);
  });

  test("the contacts it names stand with the rest, the group's own marked; one Save adds and links them", async () => {
    const device = await open("owner", [], undefined, [LARK]);
    await pick("pdf", [
      typed("visit.pdf", [
        "After Visit Summary",
        "Medications",
        "Metoprolol 25 mg tablet - 1 tablet twice a day",
        "Your care team",
        "Mira Lark, MD",
        "Cardiology",
        "(555) 555-0142",
        "Ola Fenn, NP",
        "Family Medicine",
        "(555) 555-0143",
      ]),
    ]);
    // The one the group has is folded away with nothing new; its tick still links it.
    const here = await found(() => document.querySelector<HTMLDetailsElement>("[data-scan-here]"));
    expect(here.open).toBe(false);
    await userEvent.click(page.elementLocator(await found(() => here.querySelector("summary"))));
    const theirs = await row("Mira Lark, MD");
    expect(here.contains(theirs)).toBe(true);
    expect(theirs.textContent).toContain("Already here");
    await userEvent.click(page.elementLocator(theirs).getByRole("checkbox"));
    if (!(await ticked("Ola Fenn, NP"))) await yes("Ola Fenn, NP");
    await save();
    const providers = await device.query<{ name: string }>(
      "SELECT name FROM provider WHERE deleted_at IS NULL ORDER BY name",
    );
    expect(providers.map(({ name }) => name)).toEqual(["Mira Lark, MD", "Ola Fenn, NP"]);
    expect(await device.query("SELECT id FROM timeline_entry_provider")).toHaveLength(2);
    // A contact is no medicine: none was made of one.
    expect((await medications(device)).map(({ name }) => name)).not.toContain("Ola Fenn, NP");
  });

  const wholeStay = () =>
    typed("stay.pdf", [
      "Discharge Instructions",
      "Admitted: 12/18/2026 3:40 PM",
      "Discharged: 12/21/2026 11:15 AM",
      "Diagnoses",
      "1. Kidney infection (pyelonephritis)",
      "2. Possible gout",
      "Medications",
      "Metoprolol 25 mg tablet - 1 tablet twice a day",
      "Follow-up appointments",
      "Dr. Ada Sample, 07/05/2027 10:30 AM",
      "See Cardiology in 1 to 2 weeks. Call (555) 010-0142 to schedule.",
      "Wound check 12/22/2026 9:00 AM",
    ]);

  test("its stay, condition and visits stand by kind, a past visit apart; one Save adds them and Undo takes them back", async () => {
    const device = await open();
    await pick("pdf", [wholeStay()]);
    const count = async (table: string, more = "") =>
      (await device.query(`SELECT id FROM ${table} WHERE deleted_at IS NULL ${more}`)).length;
    const tables = async () => [
      await count("care_period"),
      await count("recipient_condition"),
      await count("todo"),
      await count("timeline_entry", "AND kind = 'event'"),
    ];
    const before = await tables();
    await row("Hospital", STAY);
    // No day is printed: it says when in the paper's words, last of the visits, and waits for a tick.
    const dayless = await row("Cardiology", NEXT);
    expect(dayless.dataset.scanRow).toBe("unticked");
    expect(dayless.querySelector("[data-scan-rest]")?.textContent).toContain("in 1 to 2 weeks");
    const order = [...document.querySelectorAll<HTMLElement>("[data-scan-group]")]
      .filter((one) => !one.closest('[data-scan-part="to-check"], [data-scan-part="others"]'))
      .map((one) => one.dataset.scanGroup);
    expect(order).toEqual([STAY, CONDITION, NEXT]);
    // The one medicine is asked its directions, after the contact, which the helper leaves out.
    await card("Metoprolol");
    await sayRight("Metoprolol");
    // A kind of one row has no heading; what comes next has two and more.
    expect(document.querySelector(`[data-scan-group="${STAY}"] h4`)).toBeNull();
    expect(document.querySelector(`[data-scan-group="${NEXT}"] h4`)).not.toBeNull();
    // Only possible: never a row. Past: seen, not ticked, and asked nothing.
    expect(review()?.textContent).not.toContain("gout");
    const past = await row("Wound check", NEXT);
    expect(past.closest('[data-scan-part="others"]')).not.toBeNull();
    expect(past.dataset.scanRow).toBe("unticked");
    // Where they are after the stay is said with it.
    expect((await row("Hospital", STAY)).querySelector("[data-scan-note]")?.textContent).toContain("Home");
    await save();
    await expect.poll(async () => (await papers(device)).length).toBe(1);
    expect(await tables()).toEqual([before[0]! + 2, before[1]! + 1, before[2]!, before[3]! + 1]);
    expect(await device.query("SELECT id FROM timeline_entry_event")).toHaveLength(1);
    await userEvent.click(page.getByRole("button", { name: "Undo" }));
    await expect.poll(tables).toEqual(before);
  });

  test("a visit with no day, once ticked, opens at Save on its empty day, which says so, and is saved with the one given", async () => {
    const device = await open();
    await pick("pdf", [
      typed("visit.pdf", [
        "Discharge Instructions",
        "Discharged: 12/21/2026",
        "Follow-up appointments",
        "See Cardiology in 1 to 2 weeks.",
        "Return to clinic in 3 months.",
      ]),
    ]);
    await row("Cardiology", NEXT);
    // One with no name either is still a visit, and neither is a question.
    expect((await row("Follow-up visit", NEXT)).textContent).toContain("in 3 months");
    expect(document.querySelector("[data-scan-need-look]")).toBeNull();
    await tick("Cardiology", NEXT);
    await userEvent.click(page.elementLocator(await saveButton()));
    const dayBox = () =>
      found(() => document.querySelector<HTMLInputElement>('[data-scan-open] [data-scan-box="when"]'));
    let box = await dayBox();
    expect(box.value).toBe("");
    const line = () => box.closest("[data-scan-row-field]")?.textContent;
    expect(line()).toContain("It says: in 1 to 2 weeks");
    await expect.poll(line).toContain("Pick the day first");
    expect(await papers(device)).toHaveLength(0);
    // With no day to give, Done leaves it out in one step, its words back.
    await userEvent.click(getByCss("[data-scan-done]"));
    expect(await ticked("Cardiology", NEXT)).toBe(false);
    expect((await row("Cardiology", NEXT)).textContent).toContain("in 1 to 2 weeks");
    await tick("Cardiology", NEXT);
    await userEvent.click(page.elementLocator(await saveButton()));
    box = await dayBox();
    await userEvent.fill(page.elementLocator(box), "2027-01-12");
    await expect.poll(line).not.toContain("Pick the day first");
    await save();
    await expect.poll(async () => (await papers(device)).length).toBe(1);
    expect(
      await device.query(
        "SELECT title, all_day FROM timeline_entry WHERE kind = 'event' AND title = 'Cardiology'",
      ),
    ).toEqual([{ title: "Cardiology", all_day: 1 }]);
  });

  test("two ticked visits with no day are both marked at Save, and the second stays so once the first has its day", async () => {
    const device = await open();
    await pick("pdf", [
      typed("visit.pdf", [
        "Discharge Instructions",
        "Discharged: 12/21/2026",
        "Follow-up appointments",
        "See Cardiology in 1 to 2 weeks.",
        "See Podiatry in 3 weeks.",
      ]),
    ]);
    await tick("Cardiology", NEXT);
    await tick("Podiatry", NEXT);
    await userEvent.click(page.elementLocator(await saveButton()));
    const box = await found(() =>
      document.querySelector<HTMLInputElement>('[data-scan-open] [data-scan-box="when"]'),
    );
    expect(box.closest("[data-scan-open]")?.textContent).toContain("in 1 to 2 weeks");
    const second = async () => (await row("Podiatry", NEXT)).textContent;
    await expect.poll(second).toContain("Pick the day first");
    await userEvent.fill(page.elementLocator(box), "2027-01-04");
    await userEvent.click(getByCss("[data-scan-done]"));
    expect((await row("Cardiology", NEXT)).textContent).not.toContain("Pick the day first");
    expect(await second()).toContain("Pick the day first");
    expect(await papers(device)).toHaveLength(0);
  });

  test("a medicine on hold says so on the one the group has, and a save changes nothing of it", async () => {
    const device = await open();
    await pick("pdf", [
      typed("hold.pdf", [
        "After Visit Summary",
        "Medications",
        "HOLD furosemide 20 mg tablet once a day",
        "Lisinopril 10 mg tablet once a day",
      ]),
    ]);
    const held = await row("Furosemide");
    expect(held.dataset.scanRow).toBe("unticked");
    expect(held.textContent).toContain("On hold");
    expect(held.textContent).toContain("The paper says to hold it for now");
    // Its card says what its yes does: it is linked, and nothing is added.
    const act = held.closest<HTMLElement>("[data-scan-act]");
    expect(act?.textContent).toContain("Link this to the paper?");
    expect(act?.textContent).toContain("Yours stays as it is");
    expect(act?.querySelector("[data-scan-yes]")?.textContent).toBe("Yes, link it");
    // It is in sight, never folded away with the one the paper says nothing new of.
    expect(held.closest("details:not([open])")).toBeNull();
    expect((await row("Lisinopril")).closest("[data-scan-here]")).not.toBeNull();
    await save();
    await expect.poll(async () => (await papers(device)).length).toBe(1);
    expect(await device.query("SELECT status FROM medication WHERE name = 'Furosemide'")).toEqual([
      { status: "current" },
    ]);
  });

  test("a stay of one day alone asks when it ended, and is saved with its end", async () => {
    const device = await open();
    await pick("pdf", [
      typed("stay.pdf", ["Discharge Instructions", "Admitted: 12/18/2026", "Discharged: 12/18/2026"]),
    ]);
    // The day the paper prints, or another moment typed.
    await answer("to", "2026-12-18");
    await save();
    await expect
      .poll(() =>
        device.query(
          "SELECT type, date_only AS day FROM care_period WHERE deleted_at IS NULL ORDER BY started_at",
        ),
      )
      .toEqual([
        { type: "hospital", day: 1 },
        { type: "home", day: 1 },
      ]);
  });

  test("a visit's day in doubt is asked over its line, and its answer ticks it", async () => {
    const device = await open();
    await pick("pdf", [
      typed("visit.pdf", [
        "After Visit Summary",
        "Date of visit: 06/01/2027",
        "Follow-up",
        "Dr. Ada Sample on July 6 at 10:30 AM",
      ]),
    ]);
    await answer("when", "2027-07-06T10:30");
    await save();
    const [visit] = await device.query<{ at: string }>(
      "SELECT occurred_at AS at FROM timeline_entry WHERE kind = 'event' AND deleted_at IS NULL",
    );
    expect(visit?.at).toContain("2027-07-06");
  });

  const visitPaper = () =>
    typed("visit.pdf", [
      "After Visit Summary",
      "Date of visit: 12/21/2026",
      "Metoprolol 25 mg tablet - 1 tablet twice a day",
      "Attending: Mira Lark, MD",
    ]);
  const VISIT = fx.event({ title: "Heart check", occurredAt: "2026-12-21T16:00:00.000Z" });
  /** Its contact makes it a visit: an event says of itself nothing that would. */
  const SEEN = [VISIT, fx.link(VISIT.id, LARK.id)];
  const WALK = fx.event({ title: "Walking group", occurredAt: "2026-12-21T16:30:00.000Z" });
  const line = (kind: string) => document.querySelector<HTMLElement>(`[data-paper-link="${kind}"]`);
  const chip = (kind: string) => found(() => line(kind)?.querySelector<HTMLButtonElement>("[aria-pressed]"));
  const linked = async (device: Device) => ({
    about: (
      await device.query<{ id: string }>(
        "SELECT provider_id AS id FROM timeline_entry_provider WHERE entry_id <> ?",
        [VISIT.id],
      )
    ).map(({ id }) => id),
    visit: (await device.query<{ id: string }>("SELECT event_id AS id FROM timeline_entry_event")).map(
      ({ id }) => id,
    ),
  });

  test("whom it is about and its visit are suggested, and linked only by their tap", async () => {
    const device = await open("owner", [], undefined, [LARK], SEEN);
    await pick("pdf", [visitPaper()]);
    // Offered, each is a question with a Yes; taken, its name stands on the chip.
    await chip("event");
    expect(line("about")?.textContent).toBe("About Mira Lark, MD?YesChange");
    expect(line("event")?.textContent).toMatch(/^From Heart check, .+\?YesChange$/);
    for (const kind of ["about", "event"]) {
      expect((await chip(kind)).ariaPressed).toBe("false");
      await userEvent.click(await chip(kind));
      await expect.poll(async () => (await chip(kind)).ariaPressed).toBe("true");
    }
    expect(line("about")?.textContent).toBe("AboutMira Lark, MDChange");
    expect(line("event")?.textContent).toMatch(/^EventHeart check, .+Change$/);
    // A tap on a taken one leaves it, and it is a question again.
    await userEvent.click(await chip("about"));
    await expect.poll(() => line("about")?.textContent).toBe("About Mira Lark, MD?YesChange");
    await userEvent.click(await chip("about"));
    await save();
    await expect.poll(() => linked(device)).toEqual({ about: [LARK.id], visit: [VISIT.id] });
  });

  test("an event with no contact is never suggested: the visit's line asks for one, picked by hand", async () => {
    const device = await open("owner", [], undefined, [LARK], [WALK]);
    await pick("pdf", [visitPaper()]);
    const add = await found(() => line("event")?.querySelector<HTMLElement>("[data-paper-link-change]"));
    expect(line("event")?.querySelector("[aria-pressed]")).toBeNull();
    expect(line("event")?.textContent).toBe("EventChoose an event");
    await userEvent.click(add);
    await userEvent.click(page.getByRole("option", { name: /Walking group/ }));
    await expect.poll(async () => (await chip("event")).ariaPressed).toBe("true");
    await save();
    await expect.poll(async () => (await linked(device)).visit).toEqual([WALK.id]);
  });

  test("left alone, neither is linked", async () => {
    const device = await open("owner", [], undefined, [LARK], SEEN);
    await pick("pdf", [visitPaper()]);
    await chip("event");
    await save();
    await expect.poll(async () => (await papers(device)).length).toBe(1);
    expect(await linked(device)).toEqual({ about: [], visit: [] });
  });

  test("a half-typed day stops Save; given whole, Save writes the ticked rows and the paper and goes to its page, and its Undo takes all back", async () => {
    const device = await open();
    await pick("pdf", [pdf()]);
    await yes("Lisinopril");
    await blankPart("paper-day", "day");
    await userEvent.click(page.elementLocator(await saveButton()));
    await expect.element(page.getByText("Pick the day first")).toBeVisible();
    expect(await papers(device)).toEqual([]);
    await typeDay("paper-day", "2026-12-20");
    // Then Save writes the ticked rows and the paper, and goes to its page; nothing unticked is changed.
    await save();
    await expect.poll(async () => (await papers(device)).length).toBe(1);
    const [paper] = await papers(device);
    await expect.poll(() => device.location()).toBe(appUrls.entry(TEST_GROUP.id, paper!.id));
    const now = await medications(device);
    // On the paper's page each one it added for home has its schedule to set, and no other has.
    await expect
      .poll(() =>
        [...document.querySelectorAll<HTMLElement>("[data-entry-medication] [data-schedule-strip]")].map(
          (one) => now.find(({ id }) => id === one.dataset.scheduleStrip)?.name,
        ),
      )
      .toEqual(["Atorvastatin", "Metoprolol"]);
    const of = (name: string) =>
      now.filter((one) => one.name === name).map(({ strength, status }) => [strength, status]);
    expect(of("Lisinopril")).toEqual([["10 mg", "discontinued"]]);
    expect(of("Furosemide")).toEqual([["20 mg", "current"]]);
    expect(of("Metoprolol")).toEqual([["25 mg", "current"]]);
    expect(of("Ceftriaxone")).toEqual([["1 g", "discontinued"]]);
    // Kept, with no dose at a time nobody read.
    expect(of("Heparin")).toEqual([["5,000 units", "discontinued"]]);
    // Two of ceftriaxone, one of ondansetron, two of metoprolol: each printed, none between them made up.
    const logged = await doses(device);
    expect(logged).toHaveLength(5);
    expect(logged.filter(({ note }) => note === "Last dose before home")).toHaveLength(1);
    expect(await device.query("SELECT id FROM tag WHERE name = 'In hospital'")).toHaveLength(1);
    await userEvent.click(page.getByRole("button", { name: "Undo" }));
    await expect
      .poll(async () => (await medications(device)).map(({ name }) => name))
      .toEqual(["Furosemide", "Lisinopril"]);
    expect((await medications(device))[1]?.status).toBe("current");
    expect(await doses(device)).toEqual([]);
  });

  test("a missing time is typed and its doses are logged; with the tag unticked nothing is tagged", async () => {
    const device = await open();
    await pick("pdf", [pdf()]);
    // "Fix it" opens the row's own boxes of a day and a time, never a box of words.
    await fix("Heparin");
    // The day that was read is said under its box, which holds none without a time.
    for (const [box, day] of [
      ["first", "Dec 18"],
      ["last", "Dec 20"],
    ] as const) {
      const said = await found(() =>
        document.querySelector(`[data-scan-row-field="${box}"] [data-scan-under]`),
      );
      expect(said.textContent).toContain(day);
    }
    for (const [box, at] of [
      ["first", "2026-12-18T22:00"],
      ["last", "2026-12-20T14:00"],
    ] as const)
      await userEvent.fill(
        page.elementLocator(await found(() => document.querySelector(`[data-scan-box="${box}"]`))),
        at,
      );
    await userEvent.click(
      page.elementLocator(await found(() => document.querySelector("[data-scan-open] [data-scan-done]"))),
    );
    await expect.poll(() => ticked("Heparin")).toBe(true);
    await userEvent.click(page.elementLocator(await found(() => document.querySelector("[data-paper-tag]"))));
    await save();
    expect(await doses(device)).toHaveLength(7);
    expect(await device.query("SELECT id FROM tag")).toEqual([]);
  });

  test("one dose given once is said once, with no count; one given every so often keeps both", async () => {
    await open();
    await pick("pdf", [
      table("slip.pdf", [
        ["Medication", "Given", "Frequency"],
        ["Ondansetron 4 mg IV", "12/19/2026 8:00 AM", "once"],
        ["Ceftriaxone 1 g IV", "12/19/2026 9:00 AM", "every 24 hours"],
      ]),
    ]);
    const under = async (name: string) =>
      (await row(name, GIVEN)).querySelector("[data-scan-rest]")?.textContent ?? "";
    const once = await under("Ondansetron");
    expect(once.match(/once/gi)).toHaveLength(1);
    expect(once).not.toMatch(/dose/i);
    expect(await under("Ceftriaxone")).toMatch(/1 dose.*every 24 hours/);
  });

  /** A paper whose heparin prints its last dose before its first: both are whole, and both in doubt. */
  const turned = () =>
    table("slip.pdf", [
      ["Medication", "First given", "Last given"],
      ["Heparin 5,000 units SC", "12/20/2026 2:00 PM", "12/18/2026 10:00 PM"],
      ["Ondansetron 4 mg IV", "12/19/2026 8:00 AM", "12/19/2026 6:00 PM"],
    ]);

  test("a dose's time in doubt is asked over its line; left open, it is counted and nothing of it is saved", async () => {
    const device = await open();
    await pick("pdf", [turned()]);
    const first = await found(() => asked("first"));
    expect(first.querySelector("[data-scan-strip]")?.textContent).toContain("Heparin");
    expect(first.querySelector('[data-scan-answer="2026-12-20T14:00"]')).not.toBeNull();
    expect(document.querySelector<HTMLElement>("[data-scan-need-look]")?.dataset.scanNeedLook).toBe("1");
    await save();
    expect(await doses(device)).toHaveLength(2);
    expect((await medications(device)).map(({ name }) => name)).not.toContain("Heparin");
  });

  test("Other on a dose's time opens the row's own boxes, and the time given there is saved", async () => {
    const device = await open();
    await pick("pdf", [turned()]);
    await answer("first", "opens");
    const box = await found(() => document.querySelector<HTMLInputElement>('[data-scan-box="first"]'));
    expect(box.type).toBe("datetime-local");
    expect(box.value).toContain("2026-12-20T14:00");
    await userEvent.fill(page.elementLocator(box), "2026-12-17T14:00");
    await userEvent.click(
      page.elementLocator(await found(() => document.querySelector("[data-scan-open] [data-scan-done]"))),
    );
    await expect.poll(() => ticked("Heparin")).toBe(true);
    await save();
    expect(await doses(device)).toHaveLength(4);
  });

  test("a paper that prints no day opens on the day it was added on, and its times are logged once their days are given", async () => {
    const device = await open("owner", [], "2026-12-14T18:00:00.000Z");
    await pick("pdf", [noDay()]);
    const given = await row("Ketorolac");
    expect(postedDay("paper-day")).toBe("2026-12-14");
    const box = async () =>
      page.elementLocator(await found(() => document.querySelector('[data-scan-box="times"]')));
    const done = async () =>
      userEvent.click(
        page.elementLocator(await found(() => document.querySelector("[data-scan-open] [data-scan-done]"))),
      );
    // The day the paper was added on is the entry's alone: a dose never takes it.
    expect(given.textContent).not.toContain("Dec 14");
    expect(given.textContent).toContain("Doses not logged: the day is missing");
    // Looked at and left without its days, it still logs nothing, and says so.
    await fix("Ketorolac");
    await done();
    await expect.poll(async () => (await row("Ketorolac")).textContent).toContain("Doses not logged");
    await fix("Ketorolac");
    // The box holds the times as the row says them, and takes whole moments as a person or a paper writes them.
    const plain = (text: string | null | undefined) => (text ?? "").replace(/\s/g, " ");
    expect(plain(document.querySelector<HTMLTextAreaElement>('[data-scan-box="times"]')?.value)).toBe(
      "9:15 PM, 11:15 PM",
    );
    await userEvent.fill(await box(), `Dec 13, 2026 9:15 PM, 12/13/2026 11:15 PM`);
    await done();
    await expect.poll(() => ticked("Ketorolac")).toBe(true);
    // Another year than this one is said.
    expect((await row("Ketorolac")).textContent).toContain("Dec 13, 2026");
    await save();
    expect(await doses(device)).toHaveLength(2);
  });

  test("one day set over the times goes to those with none, clears again, and logs them", async () => {
    const device = await open("owner", [], "2026-12-14T18:00:00.000Z");
    await pick("pdf", [noDay()]);
    await fix("Ketorolac");
    await found(() => document.querySelector("[data-dose-day]"));
    const field = getByCss("[data-dose-day]");
    const times = () =>
      document.querySelector<HTMLTextAreaElement>('[data-scan-box="times"]')?.value.replace(/\s/g, " ");
    const missing = () => document.querySelector('[data-scan-row-field="times"] [data-scan-under]');
    // Neither today's date nor the paper's stands in it.
    expect(postedDay("dose-day")).toBe("");
    const day = async (month: string, date: string) => {
      await userEvent.click(field.getByRole("spinbutton", { name: /month/i }));
      await userEvent.keyboard(`${month}${date}2026`);
    };
    await day("12", "13");
    await expect.poll(times).toBe("Dec 13, 2026 9:15 PM, Dec 13, 2026 11:15 PM");
    expect(missing()).toBeNull();
    await userEvent.click(field.getByRole("button", { name: "Clear date" }));
    await expect.poll(times).toBe("9:15 PM, 11:15 PM");
    expect(missing()).not.toBeNull();
    // The phone's Back closes Day's own calendar, and the row keeps what it holds.
    await userEvent.click(field.getByRole("button", { name: /Pick a date/ }));
    await expect.poll(() => document.querySelector("[data-dose-day] [role=grid]")).not.toBeNull();
    expect(closeTopLayer()).toBe(true);
    await expect.poll(() => document.querySelector("[data-dose-day] [role=grid]")).toBeNull();
    expect(times()).toBe("9:15 PM, 11:15 PM");
    // Escape puts the row back, and leaves the check open.
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => document.querySelector("[data-dose-day]")).toBeNull();
    expect(review()).not.toBeNull();
    await fix("Ketorolac");
    // Half typed, Done says so and the row stays open.
    await userEvent.click(field.getByRole("spinbutton", { name: /month/i }));
    await userEvent.keyboard("12");
    await userEvent.click(getByCss("[data-scan-open] [data-scan-done]"));
    await expect.element(field.getByText("Finish the date, or clear it.")).toBeVisible();
    await day("12", "12");
    await expect.poll(times).toBe("Dec 12, 2026 9:15 PM, Dec 12, 2026 11:15 PM");
    await userEvent.click(
      page.elementLocator(await found(() => document.querySelector("[data-scan-open] [data-scan-done]"))),
    );
    await expect.poll(() => ticked("Ketorolac")).toBe(true);
    await save();
    expect(await doses(device)).toHaveLength(2);
  });

  test("a day set beside a half-typed time waits for it, and the row stays open until both are whole", async () => {
    await open("owner", [], "2026-12-14T18:00:00.000Z");
    await pick("pdf", [noDay()]);
    await fix("Ketorolac");
    await found(() => document.querySelector("[data-dose-day]"));
    const box = getByCss('[data-scan-open] [data-scan-box="times"]');
    const times = () => (box.element() as HTMLTextAreaElement).value.replace(/\s/g, " ");
    const done = getByCss("[data-scan-open] [data-scan-done]");
    // Half a day: another row's tap doesn't close this one.
    await userEvent.click(getByCss("[data-dose-day]").getByRole("spinbutton", { name: /month/i }));
    await userEvent.keyboard("12");
    await openByName("Metoprolol");
    await expect
      .element(getByCss("[data-dose-day]").getByText("Finish the date, or clear it."))
      .toBeVisible();
    await userEvent.fill(box, "9:15 PM, 11:1");
    await typeDay("dose-day", "2026-12-13");
    // Nor does another row's answer, which would keep the times without the day.
    await userEvent.click(
      getByCss("[data-scan-now] [data-scan-leave-out], [data-scan-now] [data-scan-answer]").first(),
    );
    await expect.element(box).toHaveFocus();
    expect(document.querySelector('[data-scan-row-field="times"] [data-scan-under]')).not.toBeNull();
    await userEvent.click(done);
    // Neither is lost: the day stands in Day, the times as typed.
    await expect.element(box).toHaveFocus();
    expect(postedDay("dose-day")).toBe("2026-12-13");
    expect(times()).toBe("9:15 PM, 11:1");
    await userEvent.fill(box, "9:15 PM, 11:15 PM");
    await userEvent.click(getByCss('[data-scan-open] [data-scan-box="name"]'));
    await expect.poll(times).toBe("Dec 13, 2026 9:15 PM, Dec 13, 2026 11:15 PM");
    // Done straight from the box gives the day too.
    await userEvent.fill(box, "9:15 PM, 11:1");
    await typeDay("dose-day", "2026-12-12");
    await userEvent.fill(box, "9:15 PM, 11:15 PM");
    await userEvent.click(done);
    await expect.poll(() => ticked("Ketorolac")).toBe(true);
    expect((await row("Ketorolac")).textContent).toContain("Dec 12, 2026");
  });

  test("a time that may be either day's keeps the row open until each has its own", async () => {
    await open("owner", [], "2026-12-14T18:00:00.000Z");
    await pick("pdf", [noDay()]);
    await fix("Ketorolac");
    const box = getByCss('[data-scan-open] [data-scan-box="times"]');
    const done = getByCss("[data-scan-open] [data-scan-done]");
    await userEvent.fill(box, "21:15 Dec 14, 2026 22:15");
    await userEvent.click(done);
    await expect.element(box).toHaveFocus();
    expect((box.element() as HTMLTextAreaElement).value).toBe("21:15 Dec 14, 2026 22:15");
    expect(document.querySelector('[data-scan-row-field="times"] [data-scan-under]')).not.toBeNull();
    await userEvent.fill(box, "21:15 Dec 14, 2026, 22:15 Dec 13, 2026");
    await userEvent.click(done);
    await expect.poll(() => ticked("Ketorolac")).toBe(true);
    expect((await row("Ketorolac")).textContent).toContain("Dec 13, 2026");
  });

  test("Cancel asks first while a time may be either day's, and staying finds it as typed", async () => {
    await open("owner", [], "2026-12-14T18:00:00.000Z");
    await pick("pdf", [noDay()]);
    await fix("Ketorolac");
    const box = getByCss('[data-scan-open] [data-scan-box="times"]');
    await userEvent.fill(box, "21:15 Dec 14, 2026 22:15");
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    await userEvent.click(button(scan.text.cancel));
    await expect.element(button(scan.text.review.leave)).toBeVisible();
    await userEvent.click(button(scan.text.review.stay));
    await expect.element(box).toHaveValue("21:15 Dec 14, 2026 22:15");
    await userEvent.click(button(scan.text.cancel));
    await userEvent.click(button(scan.text.review.leave));
    await expect.poll(() => document.querySelector("[data-scan-open]")).toBeNull();
  });

  test("a time that loses its day gets the Day box once its box is left, and is told where to add it until then", async () => {
    await open("owner", [], "2026-12-14T18:00:00.000Z");
    await pick("pdf", [noDay()]);
    await fix("Ketorolac");
    const box = getByCss('[data-scan-open] [data-scan-box="times"]');
    await userEvent.fill(box, "Dec 13, 2026 9:15 PM");
    await userEvent.click(getByCss("[data-scan-open] [data-scan-done]"));
    await expect.poll(() => ticked("Ketorolac")).toBe(true);
    await openByName("Ketorolac");
    await userEvent.fill(box, "9:15 PM");
    const said = () => document.querySelector('[data-scan-row-field="times"] [data-scan-under]')?.textContent;
    const typing = said();
    expect(typing).toBeTruthy();
    expect(document.querySelector("[data-dose-day]")).toBeNull();
    await userEvent.click(getByCss('[data-scan-open] [data-scan-box="name"]'));
    await expect.poll(() => document.querySelector("[data-dose-day]")).not.toBeNull();
    expect(said()).not.toBe(typing);
  });

  test("two medicines of one name: the row waits until the person says which it means", async () => {
    const aspirin = (directions: string) =>
      fx.medication({ name: "Acetaminophen", strength: "325 mg", directions });
    const [day, night] = [aspirin("1 in the morning"), aspirin("1 at night")];
    const device = await open("caretaker", [day, night]);
    await pick("pdf", [pdf()]);
    await card("Acetaminophen");
    const which = await found(() => asked("which"));
    expect(
      [...which.querySelectorAll<HTMLElement>("[data-scan-answer]")]
        .map((one) => one.dataset.scanAnswer)
        .sort(),
    ).toEqual([day.id, "new", night.id].sort());
    await answer("which", night.id);
    await answer("strength", "500 mg");
    // It says what it would change in that one now, and waits for the yes.
    await expect
      .poll(async () => (await row("Acetaminophen")).querySelector("[data-scan-note]")?.textContent)
      .toContain("500 mg");
    expect(await ticked("Acetaminophen")).toBe(false);
    await yes("Acetaminophen");
    await expect.poll(() => ticked("Acetaminophen")).toBe(true);
    await save();
    const now = await medications(device);
    expect(now.find(({ id }) => id === night.id)?.strength).toBe("500 mg");
    expect(now.find(({ id }) => id === day.id)?.strength).toBe("325 mg");
  });

  test("a pick that makes the row a change never ticks it: the row says what it would change, and Save leaves it", async () => {
    const pill = (directions: string) =>
      fx.medication({ name: "Acetaminophen", strength: "325 mg", directions });
    const [day, night] = [pill("1 in the morning"), pill("1 at night")];
    const device = await open("caretaker", [day, night]);
    await pick("pdf", [pdf()]);
    await card("Acetaminophen");
    await answer("which", night.id);
    await answer("strength", "500 mg");
    await expect.poll(() => asked("strength")).toBeNull();
    const picked = await row("Acetaminophen");
    expect(picked.dataset.scanRow).toBe("unticked");
    expect(picked.querySelector("[data-scan-note]")?.textContent).toContain("500 mg");
    await save();
    expect((await medications(device)).find(({ id }) => id === night.id)?.strength).toBe("325 mg");
  });

  test("a name typed into one the group has closes unticked, with old and new said", async () => {
    await open();
    await pick("pdf", [pdf()]);
    const at = page.elementLocator(await row("Metoprolol", HOME));
    await userEvent.click(at.getByRole("button", { name: /Metoprolol/ }).first());
    const name = await found(() => document.querySelector<HTMLInputElement>('[data-scan-box="name"]'));
    await userEvent.fill(page.elementLocator(name), "Lisinopril");
    await userEvent.click(
      page.elementLocator(await found(() => document.querySelector("[data-scan-open] [data-scan-done]"))),
    );
    const typedIn = await found(() =>
      [...document.querySelectorAll<HTMLElement>("[data-scan-row]")].find((one) =>
        one.querySelector('[data-scan-change="strength"]')?.textContent?.includes("25 mg"),
      ),
    );
    expect(typedIn.dataset.scanRow).toBe("unticked");
    expect(typedIn.querySelector("[data-scan-note]")?.textContent).toContain("10 mg");
    // Seen, its own tick is the person's.
    await userEvent.click(page.elementLocator(typedIn).getByRole("checkbox"));
    await expect.poll(() => typedIn.dataset.scanRow).toBe("ticked");
  });

  test("a second strength of a medicine the group has says it is one beside it, as it is saved", async () => {
    const five = fx.medication({ name: "Metoprolol", strength: "50 mg" });
    const device = await open("caretaker", [five]);
    await pick("pdf", [
      typed("two.pdf", [
        "Discharge Instructions",
        "Discharge Date: 12/21/2026",
        "Medications to take at home",
        "Metoprolol 50 mg tablet - 1 tablet in the morning",
        "Metoprolol 25 mg tablet - 1 tablet at bedtime",
      ]),
    ]);
    // Whether it is taken beside the other is asked, with that said.
    const second = await found(() => asked("row"));
    expect(second.querySelector("[data-scan-note]")?.textContent).toContain("You also have");
    expect(second.querySelector("[data-scan-change]")).toBeNull();
    await answer("row", "yes");
    await save();
    const now = (await medications(device)).filter(({ name }) => name === "Metoprolol");
    expect(now.map(({ strength }) => strength).sort()).toEqual(["25 mg", "50 mg"]);
  });

  test("of two names the group has twice, hospital doses go on the picked one alone, and one that is none of the two is added beside them; a Spanish phone's hospital tag is used", async () => {
    const twice = (name: string, strength: string) =>
      ["1 in the morning", "1 at night"].map((directions) => fx.medication({ name, strength, directions }));
    const zofran = twice("Ondansetron", "8 mg");
    const [day = "", night = ""] = zofran.map(({ id }) => id);
    const device = await open("owner", [
      ...zofran,
      ...twice("Acetaminophen", "325 mg"),
      tag("En el hospital"),
    ]);
    await pick("pdf", [pdf()]);
    const of = (name: string, value: string) =>
      found(() =>
        [...document.querySelectorAll<HTMLElement>('[data-scan-part="to-check"] [data-scan-ask$="-which"]')]
          .find((one) => one.textContent.includes(name))
          ?.querySelector<HTMLElement>(`[data-scan-answer="${value}"]`),
      );
    await card("Acetaminophen");
    await userEvent.click(page.elementLocator(await of("Acetaminophen", "new")));
    await answer("strength", "500 mg");
    await expect.poll(() => ticked("Acetaminophen")).toBe(true);
    await sayRight("Acetaminophen");
    await card("Ondansetron");
    await userEvent.click(page.elementLocator(await of("Ondansetron", night)));
    await expect.poll(() => ticked("Ondansetron")).toBe(true);
    await save();
    const now = await medications(device);
    expect(now.filter(({ name }) => name === "Ondansetron")).toHaveLength(2);
    const added = now.filter(({ name }) => name === "Acetaminophen");
    expect(added.map(({ strength }) => strength).sort()).toEqual(["325 mg", "325 mg", "500 mg"]);
    const logged = await doses(device);
    expect(logged).toHaveLength(5);
    expect(logged.filter(({ details }) => details.includes(night))).toHaveLength(1);
    expect(logged.some(({ details }) => details.includes(day))).toBe(false);
    expect(await device.query("SELECT name FROM tag")).toEqual([{ name: "En el hospital" }]);
  });

  test("a new medicine the group got while the check stood open is no second one: Save writes nothing and says it", async () => {
    const other = fx.medication({ name: "Blue tablet", strength: "50 mg" });
    const device = await open("owner", [other]);
    await pick("pdf", [pdf()]);
    expect(await ticked("Metoprolol", HOME)).toBe(true);
    await device.db.powersync.execute("UPDATE medication SET name = 'Metoprolol' WHERE id = ?", [other.id]);
    await userEvent.click(page.elementLocator(await saveButton()));
    await waitUntil(
      () => !!review()?.textContent?.includes("This changed. Look at it again."),
      "the row that changed",
    );
    expect(await ticked("Metoprolol", HOME)).toBe(false);
    expect((await row("Metoprolol", HOME)).querySelector("[data-scan-note]")?.textContent).toContain("50 mg");
    expect(await papers(device)).toEqual([]);
    expect(await medications(device)).toHaveLength(3);
  });

  test("a row that may only be linked says what differs and that yours stays, and Save changes nothing", async () => {
    const device = await open("owner", [
      fx.medication({ name: "Metformin", strength: "1000 mg", directions: "1 tablet daily" }),
    ]);
    await pick("pdf", [
      typed("breakfast.pdf", [
        "Discharge Instructions",
        "Medications to take at home",
        "Metformin 1000 mg tablet - 1 tablet twice a day per zorble plan",
      ]),
    ]);
    const said = (await row("Metformin", HOME)).querySelector("[data-scan-note]")?.textContent;
    expect(said).toContain("yours is 1 tablet daily");
    expect(said).toContain("Yours stays as it is");
    expect((await row("Metformin", HOME)).textContent?.split("Already here")).toHaveLength(2);
    if (!(await ticked("Metformin", HOME))) await yes("Metformin");
    await save();
    expect(
      await device.query<{ directions: string }>(
        "SELECT directions FROM medication WHERE name = 'Metformin'",
      ),
    ).toEqual([{ directions: "1 tablet daily" }]);
  });

  test("a hospital medicine with no whole time counts as added once its row for home is unticked", async () => {
    const device = await open();
    await pick("pdf", [
      typed("nausea.pdf", [
        "Discharge Instructions",
        "Medications to take at home",
        "Ondansetron 4 mg tablet - 1 tablet every 8 hours as needed for nausea",
        "Medications given during your stay",
        "Ondansetron 4 mg IV last given 12/19/2026",
      ]),
    ]);
    // Its row for home is asked about whole, and left out.
    await userEvent.click(
      page.elementLocator(await found(() => asked("row")?.querySelector("[data-scan-leave-out]"))),
    );
    // Its last day alone was printed: no dose is logged at a time nobody read, and the medicine is kept.
    expect((await row("Ondansetron", GIVEN)).textContent).toContain("Doses not logged: no time was read");
    expect((await saveButton()).textContent).toBe("Save and add 1");
    expect((await row("Ondansetron", GIVEN)).textContent).toContain("Saved as stopped.");
    await save();
    expect((await medications(device)).filter(({ name }) => name === "Ondansetron")).toMatchObject([
      { status: "discontinued" },
    ]);
  });

  test("a medicine every so many hours says its first dose with the time it is saved with, and one with no times says so", async () => {
    const device = await open();
    await pick("pdf", [
      typed("hours.pdf", [
        "Discharge Instructions",
        "Medications to take at home",
        "Ondansetron 4 mg tablet - 1 tablet every 8 hours",
        "Metformin 500 mg tablet - 1 tablet weekly",
      ]),
    ]);
    // On the row at rest, for it opens ticked.
    expect(await ticked("Ondansetron", HOME)).toBe(true);
    expect((await row("Ondansetron", HOME)).textContent).toMatch(/First dose due now, \d+:\d\d [AP]M/);
    await userEvent.click(
      page.elementLocator(await found(() => document.querySelector("[data-scan-say-all]"))),
    );
    const plain = (await row("Metformin", HOME)).querySelector("[data-scan-value='name']")!;
    await userEvent.click(page.elementLocator(plain));
    const opened = await found(() => document.querySelector("[data-scan-open]"));
    expect(opened.textContent).toContain("No dose times read");
    await userEvent.click(
      page.elementLocator(await found(() => document.querySelector("[data-scan-open] [data-scan-done]"))),
    );
    // Read once, to the minute, when the check opened: never the moment of the save.
    await save();
    const [saved] = await device.query<{ startsAt: string }>(
      "SELECT json_extract(schedule, '$.startsAt') AS startsAt FROM medication WHERE name = 'Ondansetron'",
    );
    expect(saved?.startsAt).toMatch(/:00\.000Z$/);
  });

  test("a new medicine's directions, and a change's, are saved only once said right", async () => {
    const device = await open("owner", [
      fx.medication({ name: "Metformin", strength: "500 mg", directions: "1 tablet daily" }),
    ]);
    await pick("pdf", [
      typed("said.pdf", [
        "Discharge Instructions",
        "Medications to take at home",
        "Metoprolol 25 mg tablet - 1 tablet in the morning",
        "Metformin 1000 mg tablet - 1 tablet twice a day",
        // With two new ones, both stand read clearly: saved, and their directions only once said right.
        "Atorvastatin 40 mg tablet - 1 tablet daily",
      ]),
    ]);
    // The change is said yes to, and its directions, asked next, are left open: it keeps the group's own.
    await yes("Metformin");
    await expect.poll(() => ticked("Metformin")).toBe(true);
    await save();
    const said = () =>
      device.query(
        "SELECT name, json_extract(ingredients, '$.lines[0].strength') AS strength, directions FROM medication WHERE deleted_at IS NULL AND name LIKE 'Met%' ORDER BY name",
      );
    expect(await said()).toEqual([
      { name: "Metformin", strength: "1000 mg", directions: "1 tablet daily" },
      { name: "Metoprolol", strength: "25 mg", directions: null },
    ]);
  });

  test("a change of nothing but directions is ticked by the yes to them", async () => {
    const device = await open("owner", [
      fx.medication({ name: "Metformin", strength: "500 mg", directions: "1 tablet daily" }),
    ]);
    await pick("pdf", [
      typed("said.pdf", [
        "Discharge Instructions",
        "Medications to take at home",
        "Metformin 500 mg tablet - 1 tablet twice a day",
        "Atorvastatin 40 mg tablet - 1 tablet daily",
        "Amlodipine 10 mg tablet - 1 tablet daily",
      ]),
    ]);
    expect(await ticked("Metformin", HOME)).toBe(false);
    await sayRight("Metformin");
    await expect.poll(() => ticked("Metformin", HOME)).toBe(true);
    expect((await row("Metformin")).closest("[data-scan-part=checked]")).not.toBeNull();
    await save();
    expect(await device.query("SELECT directions FROM medication WHERE name = 'Metformin'")).toEqual([
      { directions: "1 tablet twice a day" },
    ]);
  });

  test("a stop of another strength than the group's says both, a combination's in its name's order however its lines were typed", async () => {
    const lines = [
      { name: "acetaminophen", strength: "325 mg" },
      { name: "hydrocodone", strength: "5 mg" },
    ];
    await open("owner", [fx.medication({ name: "Hydrocodone-acetaminophen", ingredients: { lines } })]);
    await pick("pdf", [
      typed("stop.pdf", [
        "Discharge Instructions",
        "Discharge Date: 12/21/2026",
        "Stop taking these medications",
        "Lisinopril 20 mg tablet - 1 tablet daily",
        "Hydrocodone-acetaminophen 325-5 mg tablet - 1 tablet daily",
      ]),
    ]);
    const note = async (name: string) => (await card(name)).querySelector("[data-scan-note]")?.textContent;
    expect(await note("Lisinopril")).toContain("The paper says 20 mg, yours is 10 mg");
    expect((await card("Lisinopril")).querySelector("[data-scan-act=stop] [data-scan-yes]")).not.toBeNull();
    expect(await note("Hydrocodone-acetaminophen")).toContain("325-5 mg");
    expect(await note("Hydrocodone-acetaminophen")).toContain(" 5-325 mg");
    // Said yes to, "Change" asks it again as it was, and nothing is stopped meanwhile.
    await yes("Hydrocodone-acetaminophen");
    await expect.poll(async () => (await saveButton()).textContent).toContain("stop 1");
    const checked = () => document.querySelector("[data-scan-part=checked]");
    await userEvent.click(
      page.elementLocator(await found(() => checked()?.querySelector<HTMLElement>("[data-scan-reopen]"))),
    );
    await found(() => checked()?.querySelector("[data-scan-act=stop] [data-scan-yes]"));
    expect((await saveButton()).textContent).not.toContain("stop 1");
  });

  test("a page added in the check is read with the rest; taken out, it is undone with Undo, and what was ticked and unticked stays", async () => {
    await open();
    await pick("pdf", [pdf([0])]);
    await yes("Lisinopril");
    expect(document.querySelector(`[data-scan-group="${GIVEN}"]`)).toBeNull();
    await pick("pdf", [pdf([1, 2])], await found(review));
    await tick("Ceftriaxone", GIVEN);
    expect(await ticked("Lisinopril", HOME)).toBe(true);
    expect(await ticked("Ceftriaxone", GIVEN)).toBe(false);
    const chips = () => [...document.querySelectorAll<HTMLElement>("[data-paper-files] li button")];
    await userEvent.click(page.elementLocator(await found(() => chips().at(-1))));
    await waitUntil(() => !document.querySelector(`[data-scan-group="${GIVEN}"]`), "the file's rows gone");
    expect(await ticked("Lisinopril", HOME)).toBe(true);
    // Its Undo stands in the check: a toast would lie under it.
    await userEvent.click(
      page.elementLocator(await found(() => document.querySelector("[data-paper-file-undo]"))),
    );
    expect(await ticked("Ceftriaxone", GIVEN)).toBe(false);
    expect(await ticked("Ondansetron", GIVEN)).toBe(true);
    expect(await ticked("Lisinopril", HOME)).toBe(true);
  });

  test("files that can't be read again after a change say so, and Try again reads them", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await open();
    await pick("pdf", [pdf([0])]);
    await yes("Lisinopril");
    further.readsFail = true;
    onTestFinished(() => void (further.readsFail = false));
    await pick("pdf", [pdf([1, 2])], await found(review));
    const again = await found(() => document.querySelector<HTMLElement>("[data-paper-again]"));
    expect(await ticked("Lisinopril", HOME)).toBe(true);
    expect(document.querySelector(`[data-scan-group="${GIVEN}"]`)).toBeNull();
    further.readsFail = false;
    await userEvent.click(page.elementLocator(again));
    await row("Ceftriaxone", GIVEN);
    expect(document.querySelector("[data-paper-again]")).toBeNull();
  });

  test("a file taken out whose re-read fails saves none of its rows: Save waits for a reading, or for the file back", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const device = await open();
    await pick("pdf", [pdf([0])]);
    await yes("Lisinopril");
    await pick("pdf", [pdf([1, 2])], await found(review));
    await tick("Ceftriaxone", GIVEN);
    const stored = async () => [await medications(device), await doses(device), await papers(device)];
    const before = await stored();
    further.readsFail = true;
    onTestFinished(() => void (further.readsFail = false));
    const chips = () => [...document.querySelectorAll<HTMLElement>("[data-paper-files] li button")];
    await userEvent.click(page.elementLocator(await found(() => chips().at(-1))));
    await found(() => document.querySelector<HTMLElement>("[data-paper-again]"));
    await userEvent.click(page.elementLocator(await saveButton()));
    await found(() => review()?.querySelector('[role="alert"]:not(:empty)'));
    expect(await stored()).toEqual(before);
    further.readsFail = false;
    await userEvent.click(
      page.elementLocator(await found(() => document.querySelector<HTMLElement>("[data-paper-again]"))),
    );
    await waitUntil(() => !document.querySelector(`[data-scan-group="${GIVEN}"]`), "the file's rows gone");
  });

  test("what is typed in a question's Other box outlives a page added in the check", async () => {
    const group = ["1 in the morning", "1 at night"].map((directions) =>
      fx.medication({ name: "Acetaminophen", strength: "325 mg", directions }),
    );
    await open("caretaker", group);
    await pick("pdf", [pdf()]);
    await card("Acetaminophen");
    await answer("which", group[0]!.id);
    await userEvent.click(
      page.elementLocator(await found(() => asked("strength")?.querySelector("[data-scan-other]"))),
    );
    const other = () => asked("strength")?.querySelector<HTMLInputElement>("[data-scan-other-box]");
    await userEvent.fill(page.elementLocator(await found(other)), "65");
    await pick("pdf", [typed("more.pdf", ["Diagnoses", "1. Kidney stones"])], await found(review));
    await expect.poll(() => review()?.textContent).toContain("Kidney stones");
    await card("Acetaminophen");
    await expect.poll(() => other()?.value).toBe("65");
  });

  test("what is typed in a row open to fix outlives a page added in the check", async () => {
    await open();
    await pick("pdf", [turned()]);
    await answer("first", "opens");
    const name = await found(() => document.querySelector<HTMLInputElement>('[data-scan-box="name"]'));
    await userEvent.fill(page.elementLocator(name), "Enoxaparin");
    await pick("pdf", [pdf([0])], await found(review));
    await expect.poll(() => review()?.textContent).toContain("Low blood pressure");
    await card("Enoxaparin");
  });

  test("an Easy helper's paper is saved as it is: nothing is drafted", async () => {
    const device = await open("easy_helper");
    await pick("pdf", [pdf()]);
    await expect.poll(() => papers(device)).toHaveLength(1);
    expect(review()).toBeNull();
    expect(await medications(device)).toHaveLength(2);
  });

  /** The files kept for a paper, by the entry they are for. */
  const kept = async () => (await waiting(null)).map((one) => one.target);

  test("the page left as Save is pressed keeps the file once, on one paper", async () => {
    const device = await open();
    await pick("pdf", [pdf()]);
    await row("Metoprolol", HOME);
    const press = await saveButton();
    press.click();
    await device.screen.unmount();
    await expect.poll(async () => (await medications(device)).map((one) => one.name)).toContain("Metoprolol");
    await expect.poll(kept).toHaveLength(1);
    const all = await papers(device);
    expect(all).toHaveLength(1);
    expect(await kept()).toMatchObject([{ entryId: all[0]!.id }]);
  });

  test("a Save refused once the page is left still keeps the file", async () => {
    const device = await open();
    await pick("pdf", [pdf()]);
    await row("Metoprolol", HOME);
    // What its ticked row would do has changed since it was read.
    await device.db.powersync.execute("UPDATE medication SET name = 'Metoprolol' WHERE id = ?", [
      LISINOPRIL.id,
    ]);
    const press = await saveButton();
    press.click();
    await device.screen.unmount();
    await expect.poll(kept).toHaveLength(1);
    expect(await papers(device)).toHaveLength(1);
    expect(await medications(device)).toHaveLength(2);
  });

  /** A new paper with its title typed first, which stores it. */
  const titled = async () => {
    const device = await open();
    const field = await found(() =>
      document.querySelector<HTMLTextAreaElement>('[data-region="title"] textarea'),
    );
    await userEvent.fill(page.elementLocator(field), "From St. Nowhere");
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => papers(device)).toMatchObject([{ title: "From St. Nowhere" }]);
    return { device, id: (await papers(device))[0]!.id };
  };

  test("the page left while its file is read keeps the file on the paper", async () => {
    const { device, id } = await titled();
    await pick("pdf", [pdf()]);
    await found(() => document.querySelector("[data-paper-reading]"));
    await device.screen.unmount();
    await expect.poll(kept).toMatchObject([{ entryId: id }]);
    expect(await medications(device)).toHaveLength(2);
  });

  test("a title typed before the file: Save writes on that one paper, and a file picked after its Undo is kept there too when the page is left with its check open", async () => {
    const { device, id } = await titled();
    await pick("pdf", [pdf()]);
    expect(await ticked("Metoprolol", HOME)).toBe(true);
    await save();
    // One paper, under the title typed, with what its file says.
    expect(await papers(device)).toMatchObject([{ id, title: "From St. Nowhere" }]);
    await expect.poll(async () => (await medications(device)).map((one) => one.name)).toContain("Metoprolol");
    // With a file on it, the page shows its Files band.
    await found(() => document.querySelector('[data-region="files"] [data-waiting-document]'));
    expect(document.querySelector("[data-paper-input]")).toBeNull();
    await userEvent.click(page.getByRole("button", { name: "Undo", exact: true }));
    await expect.poll(kept).toEqual([]);
    await pick("pdf", [pdf([0])]);
    await found(review);
    await device.screen.unmount();
    await expect.poll(kept).toMatchObject([{ entryId: id }]);
    expect(await medications(device)).toHaveLength(2);
  });

  test("in an app that can't read them, a photo is kept with the PDF without being read, and the check says so; left with Cancel, the paper keeps both files and nothing else is written", async () => {
    vi.stubEnv("BUILD_TARGET", "native");
    onTestFinished(() => void vi.unstubAllEnvs());
    const device = await open();
    await pick("photos", [new File([await drawnJpeg(320, 200)], "page.jpg", { type: "image/jpeg" }), pdf()]);
    await row("Metoprolol", HOME);
    expect(document.querySelector("[data-paper-status]")?.textContent).toBe(
      scan.text.paper.photosUnreadKept_one.replace("{{count}}", "1"),
    );
    await userEvent.click(page.elementLocator(await found(review)).getByRole("button", { name: "Cancel" }));
    await expect.poll(() => papers(device)).toHaveLength(1);
    await waitUntil(
      () => document.querySelectorAll('[data-region="files"] [data-waiting-document]').length === 2,
      "the paper's files",
    );
    expect(await medications(device)).toHaveLength(2);
  });
});

describe("a long paper's other pages", () => {
  const METOPROLOL = "Metoprolol 25 mg tablet - 1 tablet twice a day";
  /** So many pages: medicines for home on the first, and one more on the 25th, which prints the first's again. */
  const long = (pages = 34) =>
    new File(
      [
        madeUpPdf(
          Array.from({ length: pages }, (_, i) =>
            (i === 0
              ? [
                  "Discharge Instructions",
                  "Medications to take at home",
                  METOPROLOL,
                  "Atorvastatin 40 mg tablet - 1 tablet daily",
                ]
              : i === 24
                ? ["Medications to take at home", METOPROLOL, "Amlodipine 5 mg tablet - 1 tablet daily"]
                : [`A made-up page of advice, number ${i + 1}.`]
            ).map((text, down) => ({ x: 40, top: 40 + down * 30, text })),
          ),
        ),
      ],
      "packet.pdf",
      { type: "application/pdf" },
    );
  const pages = () => document.querySelector<HTMLElement>("[data-paper-pages]");
  const at = () => pages()?.dataset.paperPages;
  const button = (name: "read-on" | "stop") => document.querySelector<HTMLElement>(`[data-paper-${name}]`);
  const press = async (name: "read-on" | "stop") =>
    userEvent.click(page.elementLocator(await found(() => button(name))));
  const line = () => document.querySelector("[data-paper-pages-line]")?.textContent;
  const hold = () => {
    let release = () => {};
    further.held = new Promise((done) => (release = done));
    return () => release();
  };
  const names = () =>
    [...document.querySelectorAll(`[data-scan-group="${HOME}"] [data-scan-value="name"]`)].map(
      (one) => one.textContent,
    );
  /** The words that wait to be stored with each file. */
  const texts = async () =>
    Promise.all(
      (await waiting(null)).map(async (one) => {
        const words = await openSealed(await waitingFileKey(one), one.text!, TEXT_AAD(one.id));
        return JSON.parse(new TextDecoder().decode(words)) as FileText;
      }),
    );

  test("read on from the check, they join it as its last rows; what was ticked before and meanwhile stays, and only the first pages' words are stored", async () => {
    await open();
    await pick("pdf", [long()]);
    expect(await ticked("Metoprolol", HOME)).toBe(true);
    expect(line()).toContain("20 of 34");
    await tick("Metoprolol", HOME);
    const release = hold();
    await press("read-on");
    await expect.poll(at).toBe("reading");
    // The bar starts at what was read before.
    await expect.poll(() => pages()!.querySelector("progress")!.value).toBeGreaterThanOrEqual(20);
    await tick("Atorvastatin", HOME);
    // Nothing is saved while pages are on their way: they may add rows nobody has seen.
    await userEvent.click(page.elementLocator(await saveButton()));
    await expect.poll(() => review()?.textContent).toContain("tap Stop");
    expect(await waiting(null)).toEqual([]);
    release();
    await row("Amlodipine", HOME);
    expect(names()).toEqual(["Metoprolol", "Atorvastatin", "Amlodipine"]);
    expect(await ticked("Metoprolol", HOME)).toBe(false);
    expect(await ticked("Atorvastatin", HOME)).toBe(false);
    expect(await ticked("Amlodipine", HOME)).toBe(true);
    expect(line()).toContain("1 more found");
    expect(button("read-on")).toBeNull();
    await save();
    await expect.poll(texts).toMatchObject([{ pages: 34, pagesRead: 20 }]);
    expect(JSON.stringify(await texts())).not.toContain("Amlodipine");
  });

  test("a worked row no reading gives any more stays as a file is added, and as that one is taken out", async () => {
    await open();
    await pick("pdf", [long()]);
    await tick("Atorvastatin", HOME);
    further.lost = "Atorvastatin";
    await press("read-on");
    await row("Amlodipine", HOME);
    expect(await ticked("Atorvastatin", HOME)).toBe(false);
    await pick("pdf", [typed("more.pdf", ["Diagnoses", "1. Kidney stones"])], await found(review));
    await expect.poll(() => review()?.textContent).toContain("Kidney stones");
    expect(names()).toContain("Atorvastatin");
    expect(await ticked("Atorvastatin", HOME)).toBe(false);
    await userEvent.click(
      page.elementLocator(await found(review)).getByRole("button", { name: /^Remove more\.pdf/ }),
    );
    await expect.poll(() => review()?.textContent).not.toContain("Kidney stones");
    expect(names()).toContain("Atorvastatin");
  });

  test("Stop keeps what was read, and the button reads on from there", async () => {
    await open();
    await pick("pdf", [long()]);
    hold();
    further.until = 27;
    await press("read-on");
    await press("stop");
    await row("Amlodipine", HOME);
    expect(line()).toContain("27 of 34");
    expect(button("read-on")?.textContent).toContain("7");
    Object.assign(further, { held: null, until: null });
    await press("read-on");
    await waitUntil(() => at() === "read" && !button("read-on"), "all pages read");
    // Those found before keep their places.
    expect(names()).toEqual(["Metoprolol", "Atorvastatin", "Amlodipine"]);
  });

  test("a word half typed stays, and the rows come once its field is left", async () => {
    await open();
    await pick("pdf", [long()]);
    await row("Metoprolol", HOME);
    const release = hold();
    await press("read-on");
    const field = () => document.querySelector<HTMLTextAreaElement>('[name="paper-summary"]')!;
    const summary = field();
    await userEvent.click(page.elementLocator(summary));
    await userEvent.keyboard("Rest and wa");
    release();
    await expect.poll(at).toBe("sorting");
    await userEvent.keyboard("lk");
    expect(document.activeElement).toBe(summary);
    expect(names()).not.toContain("Amlodipine");
    summary.blur();
    await row("Amlodipine", HOME);
    expect(field().value).toBe("Rest and walk");
  });

  test("pages that can't be read say so and change nothing", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await open();
    await pick("pdf", [long()]);
    await tick("Metoprolol", HOME);
    further.fails = true;
    await press("read-on");
    await expect.poll(() => pages()?.textContent).toContain("Try again");
    expect(await ticked("Metoprolol", HOME)).toBe(false);
    expect(button("read-on")?.textContent).toContain("14");
  });

  test("the check left while they are read ends the reading, and gives none of it", async () => {
    await open();
    const file = long();
    await pick("pdf", [file]);
    await row("Metoprolol", HOME);
    hold();
    await press("read-on");
    await expect.poll(at).toBe("reading");
    await userEvent.click(page.elementLocator(await found(review)).getByRole("button", { name: "Cancel" }));
    await waitUntil(() => !review(), "the check closed");
    await expect.poll(() => pagesLeft([file]).left).toBe(14);
    expect(await readPaper([file], false)).toMatchObject({ still: { text: { pagesRead: 20 } } });
  });

  test("a file past the hundredth page is read to there and no further", async () => {
    await open();
    await pick("pdf", [long(103)]);
    await row("Metoprolol", HOME);
    expect(button("read-on")?.textContent).toContain("80");
    further.blank = true;
    await press("read-on");
    await expect.poll(line).toContain("100 of 103");
    expect(line()).toContain("the most it reads");
    expect(button("read-on")).toBeNull();
  });

  test("a file read whole has no line and no button", async () => {
    await open();
    await pick("pdf", [long(3)]);
    await row("Metoprolol", HOME);
    expect(pages()).toBeNull();
  });
});

describe("a paper's check while the group's search is full", () => {
  const full = fx.paperwork({ title: "Long papers" });
  const file = recipientDocument({ kind: "entry", entryId: full.id });
  const FULL = [full, file, recipientDocumentText({ id: file.id, text: "a".repeat(GROUP_TEXT_LIMIT) })];
  const line = () => document.querySelector("[data-search-full-line]");
  const start = (url: string, more: readonly unknown[] = []) =>
    renderWithDevice({
      route: [{ path: "/app/groups/:groupId/entries/:entryId", module: entryRoute }],
      url,
      connected: false,
      fixtures: [FULL, more] as never,
    });

  test("says the file's words won't be searchable", async () => {
    await start(appUrls.newEntry(TEST_GROUP.id, "paperwork"));
    await pick("pdf", [pdf()]);
    await found(line);
  });

  test.each([
    ["one with no text gets the line", false],
    ["one that has its text gets none", true],
  ])("a stored file read again: %s", async (_what, has) => {
    const entry = fx.paperwork({ title: "Visit report" });
    const stored = recipientDocument({ kind: "entry", entryId: entry.id });
    handReading(entry.id, stored.id, pdf());
    await start(appUrls.entry(TEST_GROUP.id, entry.id), [
      entry,
      stored,
      ...(has ? [recipientDocumentText({ id: stored.id })] : []),
    ]);
    await row("Metoprolol", HOME);
    if (has) expect(line()).toBeNull();
    else await found(line);
  });
});
