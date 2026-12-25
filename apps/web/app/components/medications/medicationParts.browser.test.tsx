import { clockText } from "@caretook/data/domain";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { userEvent, page } from "vitest/browser";
import { activeWords } from "~/lib/i18n/useWords";
import { renderWithDevice, renderInRouter } from "../../../test/device";
import { fx, TEST_TIME_ZONE, TEST_GROUP } from "../../../test/fixtures";
import { fixClock, found, waitUntil } from "../../../test/found";
import {
  CLOCK,
  clockAt,
  dialogButton,
  DOSES_SQL,
  MEDICATION_ROUTES,
  menuItem,
  OPEN_DIALOG,
  SCHEDULE,
  ACETAMINOPHEN,
  AMOXICILLIN,
  errorOf,
  field,
  submit,
  LISINOPRIL,
  MEDICATION_SQL,
  medicationUrl,
  world,
  FORM,
  GROUP,
} from "~/routes/app/groups/medications/medicationWorld";
import type { DoseRow } from "~/routes/app/groups/medications/medicationWorld";
import { applyLanguage } from "~/lib/i18n/language";
import { medicationUrls } from "~/lib/medications/urls";
import { DEFAULT_UNITS, MEDICATION_FORMS } from "@caretook/data/schema";
import { labelWords } from "@caretook/data/i18n";
import { medicationForm } from "@caretook/data/labels/medications";
import { QuickEntryBox } from "~/components/quick-entry";
import { savedText } from "~/components/quick-entry/quickEntryCards";
import { dismissToast, toast } from "~/components/ui";
import { clearRecentActions } from "~/lib/app-shell/recentActions";
import { endUndo, isOffered, offerUndo, UNDO_MS, undoSnapshot } from "~/lib/medications/passUndo";
import { offerUndoToast } from "./";
import type { AllergyState } from "~/lib/medications/allergies";
import type { ConditionState } from "~/lib/profiles/conditions";
import { render } from "vitest-browser-react";
import { PrintAllergies } from "./PrintAllergies";
import { PrintConditions } from "./PrintConditions";
import { textContrast } from "@caretook/ui/test";
import { MedicationIcon } from "./MedicationIcon";

describe("dose slot menu", () => {
  // A dose slot's ⋯ on Today: Skipped and Refused each carry an icon, and
  // choosing one still asks for a note and marks the slot.

  const SAM = fx.person({ name: "Sam Okafor", role: "caretaker" });
  const T1 = clockAt(-6);
  const DONEPEZIL = fx.medication({
    name: "Donepezil",
    strength: "5 mg",
    dose: "1 tablet",
    schedule: { type: "scheduled", slots: [{ time: T1 }] },
  });

  beforeEach(() => {
    fixClock(CLOCK);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  describe("a dose slot's ⋯ menu", () => {
    test("lists Skipped and Refused with icons, and Refused still marks the slot", async () => {
      const device = await renderWithDevice({
        route: MEDICATION_ROUTES,
        url: SCHEDULE,
        role: "caretaker",
        fixtures: [SAM, fx.recipient({ timeZone: TEST_TIME_ZONE }), DONEPEZIL],
      });
      const row = await found(() =>
        document.querySelector<HTMLElement>(`main [data-today] [data-slot="${DONEPEZIL.id}@${T1}"]`),
      );
      const shown = clockText(T1, activeWords());
      expect(shown).not.toBe(T1);
      expect(row.dataset.slot).toBe(`${DONEPEZIL.id}@${T1}`);
      expect(row.querySelector("[data-give]")?.getAttribute("aria-label")).toContain(shown);
      expect(row.querySelector('[aria-label^="More for"]')?.getAttribute("aria-label")).toContain(shown);
      await userEvent.click(await found(() => row.querySelector('[aria-label^="More for"]')));
      for (const name of ["Skipped…", "Refused…"]) {
        const item = await found(() => menuItem(name));
        expect(item.querySelector("svg"), name).not.toBeNull();
      }
      await userEvent.click(await found(() => menuItem("Refused…")));
      await userEvent.type(await found(() => OPEN_DIALOG()?.querySelector("textarea")), "Spat it out");
      await userEvent.click(await found(() => dialogButton("Mark refused")));
      await expect
        .poll(() => row.querySelector<HTMLElement>("[data-slot-state]")?.dataset.slotState)
        .toBe("refused");
      expect(await device.query<DoseRow>(DOSES_SQL)).toMatchObject([
        { medicationId: DONEPEZIL.id, status: "refused", note: "Spat it out" },
      ]);
    });
  });
});

describe("medication delete", () => {
  // A medication's Delete asks first, with a big warning: it comes off the list
  // and Today for everyone, its history's wording is erased for everyone (doses
  // stay), and Undo is this device's only, until a reload. A current one is
  // pointed to stopping it instead.

  const open = (id: string) =>
    renderWithDevice({
      route: MEDICATION_ROUTES,
      url: medicationUrl(id),
      fixtures: world(),
      role: "caretaker",
    });

  const ENGLISH = { actions: "Actions for", item: "Delete" };

  /** Open a medication page's Delete confirm from its ⋯ menu, ready to answer. */
  const openDelete = async (title: string, { actions, item } = ENGLISH) => {
    const menu = () =>
      document.querySelector<HTMLElement>(`main header button[aria-label="${actions} ${title}"]`);
    await userEvent.click(await found(menu, { message: "the page's ⋯" }));
    await userEvent.click(await found(() => menuItem(item), { message: `the menu item ${item}` }));
    await waitUntil(() => dialogButton(item)?.disabled === false, "the dialog");
    return found(() => OPEN_DIALOG());
  };

  const WARNING = () => OPEN_DIALOG()?.querySelector("[data-medication-delete-warning]");

  describe("a medication's Delete confirm", () => {
    test("a current one: the warning, and stopping it instead; Cancel deletes nothing", async () => {
      const device = await open(LISINOPRIL.id);
      const dialog = await openDelete("Lisinopril 10 mg");
      expect(dialog.textContent).toContain("comes off the medication list and Today for everyone");
      expect(dialog.textContent).toContain("mark it completed or discontinue it instead");
      expect(WARNING()?.textContent).toContain("Its history's wording is erased for everyone.");
      expect(WARNING()?.textContent).toContain("its doses stay");
      expect(WARNING()?.textContent).toContain("only on this device, and only until the app reloads");
      await userEvent.click(await found(() => dialogButton("Cancel")));
      await waitUntil(() => !OPEN_DIALOG(), "the dialog to close");
      await device.settle();
      const [row] = await device.query<{ deleted_at: string | null }>(MEDICATION_SQL, [LISINOPRIL.id]);
      expect(row).toMatchObject({ deleted_at: null });
    });

    test("a stopped one: the warning, without stopping it instead", async () => {
      await open(AMOXICILLIN.id);
      const dialog = await openDelete("Amoxicillin 500 mg");
      expect(dialog.textContent).toContain("comes off the medication list for everyone");
      expect(dialog.textContent).not.toContain("instead");
      expect(WARNING()?.textContent).toContain("Its history's wording is erased for everyone.");
    });
  });
});

describe("medication spanish", () => {
  // A medication's fixed words in Spanish (user story 19): its types, forms,
  // status and stop reasons, in the edit sheet. Its name and strength are the
  // caretaker's own and stay.

  const texts = (selector: string, from: () => ParentNode | null) =>
    [...(from()?.querySelectorAll(selector) ?? [])].map((el) => el.textContent?.trim());

  /** What each radio of a group says. */
  const choices = (from: () => ParentNode | null, name: string) =>
    [...(from()?.querySelectorAll<HTMLInputElement>(`input[name="${name}"]`) ?? [])].map((input) =>
      input.getAttribute("aria-label"),
    );

  beforeEach(async () => {
    await applyLanguage("es");
    await renderWithDevice({
      route: MEDICATION_ROUTES,
      url: medicationUrls.editMedication(GROUP, LISINOPRIL.id, "list"),
      fixtures: world(),
      role: "caretaker",
    });
    await found(() => FORM());
  });

  const openAction = async (name: string) => {
    await userEvent.click(page.getByRole("button", { name }).first());
    await waitUntil(() => !!OPEN_DIALOG(), "the dialog");
  };

  describe("a medication's fixed words, in Spanish", () => {
    test("its types and forms with its own name as written, its status and stop reasons, and completing never says discontinued", async () => {
      expect(choices(FORM, "type")).toEqual(["Con receta", "Sin receta", "Suplemento", "Otro"]);
      const forms = texts('select[name="form"] option', FORM);
      // Every form, under the choice of none.
      // The choice of none, then every form by the catalog's own word for it.
      expect(forms.slice(1)).toEqual(
        MEDICATION_FORMS.map((form) => labelWords({ medicationForm }, form, activeWords())),
      );
      expect(forms[0]).toBeTruthy();
      // In Spanish, each its own word: none falls back to English's.
      expect(new Set(forms).size).toBe(forms.length);
      expect(forms).not.toContain("Ointment");
      expect(FORM()?.querySelector<HTMLInputElement>('input[name="name"]')?.value).toBe("Lisinopril");

      expect(document.querySelector("[data-status-now]")?.textContent).toBe("Actual: se toma ahora");
      await openAction("Suspender…");
      expect(choices(OPEN_DIALOG, "stopReason")).toEqual([
        "Efectos secundarios",
        "No hace efecto",
        "Lo suspendió quien lo recetó",
        "Otro motivo",
      ]);
      await expect.element(page.getByRole("group", { name: /Se suspendió el/ })).toBeVisible();
      await userEvent.keyboard("{Escape}");
      await waitUntil(() => !OPEN_DIALOG(), "the dialog to close");

      await openAction("Marcar como completado");
      await expect.element(page.getByRole("group", { name: /Se terminó el/ })).toBeVisible();
      expect(OPEN_DIALOG()?.textContent).not.toMatch(/suspend/i);
    });
  });
});

describe("undo toast", () => {
  // A dose's Undo toast beside the offers made after it, shown as toasts or
  // lines: each keeps its own Undo, which takes back only its own rows.

  const MEDICATION = fx.medication({ name: "Donepezil" });
  const DOSE = fx.dose({ medicationId: MEDICATION.id });
  const LABEL = "Donepezil logged";

  type Device = Awaited<ReturnType<typeof renderWithDevice>>;

  const toasts = () => [...document.querySelectorAll<HTMLElement>("[data-undo-toast]")];
  const undoIn = (message: string) =>
    page.getByRole("alertdialog", { name: message }).getByRole("button", { name: "Undo" });
  const undoButton = () => undoIn(LABEL);
  const deleted = async (device: Device, kind: string) =>
    (
      await device.query<{ deleted_at: string | null }>(
        "SELECT deleted_at FROM timeline_entry WHERE kind = ?",
        [kind],
      )
    ).map((row) => row.deleted_at !== null);

  /** The quick entry box on a group page, and the dose's Undo toast; returns its offer's key. */
  const open = async () => {
    const device = await renderWithDevice({
      element: <QuickEntryBox groupId={TEST_GROUP.id} units={DEFAULT_UNITS} />,
      url: `/app/groups/${TEST_GROUP.id}/timeline`,
      fixtures: [MEDICATION, DOSE],
    });
    offerUndoToast(TEST_GROUP.id, LABEL, [DOSE.id]);
    await expect.element(undoButton()).toBeVisible();
    return { device, key: undoSnapshot()?.key ?? "" };
  };

  afterEach(() => clearRecentActions());

  describe("a dose's Undo toast", () => {
    test("stays when a quick entry line is saved, and each Undo takes back only its own", async () => {
      const { device } = await open();
      await userEvent.fill(page.getByRole("textbox", { name: "What happened?" }), "bp 120/80");
      await waitUntil(() => !!document.querySelector("[data-quick-card=vital]"), "the card");
      await userEvent.click(page.getByRole("button", { name: "Save", exact: true }));

      await expect
        .poll(() => document.querySelector("[data-pass-undo-label]")?.textContent)
        .toBe(savedText(1));
      await expect.element(undoButton()).toBeVisible();

      await userEvent.click(page.getByCss("[data-pass-undo-button]"));
      await expect.poll(() => deleted(device, "vital")).toEqual([true]);
      expect(await deleted(device, "dose")).toEqual([false]);
      await userEvent.click(undoButton());
      await expect.poll(() => deleted(device, "dose")).toEqual([true]);
    });

    test("an offer shown as a line, and it, each stay beside the other; the toasts go when the recent actions are cleared (sign-out)", async () => {
      const { device } = await open();
      offerUndo({ groupId: TEST_GROUP.id, label: "Morning logged", doseIds: ["x"], place: "quickEntry" });
      await expect.element(page.getByText("Morning logged")).toBeVisible();
      offerUndoToast(TEST_GROUP.id, "Second", ["y"]);
      await expect.element(page.getByRole("alertdialog", { name: "Second" })).toBeVisible();
      await expect.element(page.getByText("Morning logged")).toBeVisible();
      await userEvent.click(undoButton());
      await expect.poll(() => deleted(device, "dose")).toEqual([true]);
      await expect.element(page.getByText("Morning logged")).toBeVisible();
      clearRecentActions();
      await expect.poll(() => toasts()).toEqual([]);
    });

    test("two doses' toasts show together; each Undo takes back only its own", async () => {
      const { device } = await open();
      const second = fx.dose({ medicationId: MEDICATION.id });
      await device.sync(second);
      offerUndoToast(TEST_GROUP.id, "Second", [second.id]);
      await expect.element(undoIn("Second")).toBeVisible();
      await expect.element(undoButton()).toBeVisible();
      const gone = async () =>
        (
          await device.query<{ id: string }>(
            "SELECT id FROM timeline_entry WHERE kind = 'dose' AND deleted_at IS NOT NULL",
          )
        ).map(({ id }) => id);
      await userEvent.click(undoButton());
      await expect.poll(gone).toEqual([DOSE.id]);
      await expect.poll(() => toasts().length).toBe(1);
      await userEvent.click(undoIn("Second"));
      await expect.poll(async () => (await gone()).sort()).toEqual([DOSE.id, second.id].sort());
    });

    test("its time up and no newer offer (hover held it), it stays; a dose's, then a quick entry line's: each Undo takes back only its own rows", async () => {
      const { device, key } = await open();
      endUndo(key);
      await device.settle();
      expect(toasts().map((el) => el.hasAttribute("data-exiting"))).toEqual([false]);
      const note = fx.note({ text: "Slept well" });
      await device.sync(note);
      offerUndoToast(TEST_GROUP.id, "Saved", [], [note.id]);
      await expect.element(undoIn("Saved")).toBeVisible();
      await expect.element(undoButton()).toBeVisible();
      await userEvent.click(undoIn("Saved"));
      await expect.poll(() => deleted(device, "note")).toEqual([true]);
      expect(await deleted(device, "dose")).toEqual([false]);
      await userEvent.click(undoButton());
      await expect.poll(() => deleted(device, "dose")).toEqual([true]);
    });

    test("a line's toast that waited behind newer ones still undoes it past its first 20 s", async () => {
      const { device } = await open();
      const note = fx.note({ text: "Slept well" });
      await device.sync(note);
      fixClock();
      offerUndoToast(TEST_GROUP.id, "Saved", [], [note.id]);
      const newer = ["One", "Two", "Three"].map((message) => toast({ message, timeout: null }));
      await expect.element(page.getByRole("alertdialog", { name: "Three" })).toBeVisible();
      expect(undoIn("Saved").query()).toBeNull();
      await vi.advanceTimersByTimeAsync(UNDO_MS + 1000);
      for (const id of newer) dismissToast(id);
      await expect.element(undoIn("Saved")).toBeVisible();
      await userEvent.click(undoIn("Saved"));
      await expect.poll(() => deleted(device, "note")).toEqual([true]);
    });

    test("a line's offer ends when its toast goes; a dose's stays a recent action", async () => {
      const { key } = await open();
      offerUndoToast(TEST_GROUP.id, "Saved", [], ["n"]);
      const line = undoSnapshot()?.key ?? "";
      for (const name of ["Saved", LABEL])
        await userEvent.click(
          page.getByRole("alertdialog", { name }).getByRole("button", { name: "Dismiss" }),
        );
      await expect.poll(() => toasts()).toEqual([]);
      expect([isOffered(line), isOffered(key)]).toEqual([false, true]);
    });
  });
});

describe("print blocks", () => {
  // The printed allergies and conditions blocks, each rendered twice on one page
  // (as the care booklet prints them on its front page and its medication list):
  // no id repeats, and each section is named by the heading inside it.

  const ALLERGIES: AllergyState = {
    kind: "recorded",
    allergies: [{ id: "a1", substance: "Penicillin", reaction: "hives", severity: "severe" }],
  };
  const CONDITIONS: ConditionState = {
    kind: "recorded",
    active: [
      { id: "c1", name: "Type 2 diabetes", status: "active", sinceYear: 2015, sinceMonth: null, note: null },
    ],
    past: [],
  };

  const sections = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)];

  describe("the printed allergies and conditions blocks", () => {
    test("twice on one page: every id is unique and each section is named by its own heading", async () => {
      await render(
        <>
          <PrintAllergies state={ALLERGIES} />
          <PrintConditions state={CONDITIONS} />
          <PrintAllergies state={ALLERGIES} />
          <PrintConditions state={CONDITIONS} />
        </>,
      );

      const ids = [...document.querySelectorAll("[id]")].map((el) => el.id);
      expect(new Set(ids).size).toBe(ids.length);

      for (const [sel, heading] of [
        ["[data-print-allergies]", "Allergies"],
        ["[data-print-conditions]", "Conditions"],
      ] as const) {
        const found = sections(sel);
        expect(found).toHaveLength(2);
        for (const section of found) {
          const labelledBy = section.getAttribute("aria-labelledby") ?? "";
          const label = document.getElementById(labelledBy);
          expect(label?.tagName).toBe("H2");
          expect(section.contains(label)).toBe(true);
        }
        expect(page.getByRole("region", { name: heading, exact: true }).elements()).toHaveLength(2);
      }
    });
  });
});

describe("Medication icon", () => {
  describe.each(["light", "dark"] as const)("the medication icon in %s", (theme) => {
    test.each(["bg-base-100", "bg-base-200"])("reads at 3:1 on its tint over %s", async (surface) => {
      await renderInRouter(
        <div className={surface}>
          <MedicationIcon />
        </div>,
        { theme },
      );
      const pill = document.querySelector("[data-medication-icon] svg")!;
      const contrast = textContrast(pill);
      expect(contrast).toBeGreaterThanOrEqual(3);
    });
  });
});

describe("as needed limits", () => {
  // As needed's two limits, in the add sheet on a phone.

  afterEach(async () => {
    await page.viewport(420, 900);
  });

  describe.each(["en", "es"] as const)("the two boxes in %s", (language) => {
    test("share a row at 390 px under one help line, which a refused box keeps", async () => {
      await page.viewport(390, 844);
      await applyLanguage(language);
      await renderWithDevice({
        route: MEDICATION_ROUTES,
        url: medicationUrls.editMedication(GROUP, ACETAMINOPHEN.id, "list"),
        fixtures: world(),
        role: "caretaker",
      });
      const most = (await found(() => field("maxPerDay"))) as HTMLInputElement;
      const least = (await found(() => field("minHours"))) as HTMLInputElement;
      const box = (input: HTMLInputElement) => input.getBoundingClientRect();
      await expect.poll(() => box(most).width).toBeGreaterThan(0);
      expect(box(least).top).toBe(box(most).top);
      expect(box(least).left).toBeGreaterThan(box(most).right);

      const described = (input: HTMLInputElement) =>
        (input.getAttribute("aria-describedby") ?? "").split(" ").map((id) => document.getElementById(id));
      const [help, ...others] = described(most);
      expect(others).toEqual([]);
      expect(help?.textContent).toBeTruthy();
      expect(described(least)).toEqual([help]);

      await userEvent.fill(most, "30");
      await userEvent.click(submit());
      await expect.poll(() => errorOf("maxPerDay")).toBeTruthy();
      expect(errorOf("minHours")).toBeNull();
      expect(described(most)).toContain(help);
    });
  });
});
