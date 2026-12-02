import { describe, expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../test/device";
import { found, waitUntil } from "../../../test/found";
import { applyLanguage } from "~/lib/i18n/language";
import {
  AMOXICILLIN,
  dialogButton,
  LISINOPRIL,
  MEDICATION_ROUTES,
  MEDICATION_SQL,
  medicationUrl,
  OPEN_DIALOG,
  menuItem,
  world,
} from "~/routes/app/groups/medications/medicationWorld";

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
const SPANISH = { actions: "Acciones para", item: "Eliminar" };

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
  test("a current one: the warning, and stopping it instead", async () => {
    await open(LISINOPRIL.id);
    const dialog = await openDelete("Lisinopril 10 mg");
    expect(dialog.textContent).toContain("comes off the medication list and Today for everyone");
    expect(dialog.textContent).toContain("mark it completed or discontinue it instead");
    expect(WARNING()?.textContent).toContain("Its history's wording is erased for everyone.");
    expect(WARNING()?.textContent).toContain("its doses stay");
    expect(WARNING()?.textContent).toContain("only on this device, and only until the app reloads");
  });

  test("a stopped one: the warning, without stopping it instead", async () => {
    await open(AMOXICILLIN.id);
    const dialog = await openDelete("Amoxicillin 500 mg");
    expect(dialog.textContent).toContain("comes off the medication list for everyone");
    expect(dialog.textContent).not.toContain("instead");
    expect(WARNING()?.textContent).toContain("Its history's wording is erased for everyone.");
  });

  test("Cancel deletes nothing", async () => {
    const device = await open(LISINOPRIL.id);
    await openDelete("Lisinopril 10 mg");
    await userEvent.click(await found(() => dialogButton("Cancel")));
    await waitUntil(() => !OPEN_DIALOG(), "the dialog to close");
    await device.settle();
    const [row] = await device.query<{ deleted_at: string | null }>(MEDICATION_SQL, [LISINOPRIL.id]);
    expect(row).toMatchObject({ deleted_at: null });
  });

  test("in Spanish, the warning is Spanish", async () => {
    await applyLanguage("es");
    await open(LISINOPRIL.id);
    const dialog = await openDelete("Lisinopril 10 mg", SPANISH);
    expect(dialog.textContent).toContain("sale de la lista de medicamentos y de Hoy para todos");
    expect(dialog.textContent).toContain("márcalo como completado o suspéndelo");
    expect(WARNING()?.textContent).toContain("El texto de su historial se borra para todos.");
    expect(WARNING()?.textContent).toContain("solo en este dispositivo");
  });
});
