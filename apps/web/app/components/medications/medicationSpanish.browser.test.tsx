import { beforeEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../test/device";
import { found, waitUntil } from "../../../test/found";
import { applyLanguage } from "~/lib/i18n/language";
import { medicationUrls } from "~/lib/medications/urls";
import {
  FORM,
  GROUP,
  LISINOPRIL,
  MEDICATION_ROUTES,
  OPEN_DIALOG,
  world,
} from "~/routes/app/groups/medications/medicationWorld";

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
    expect(forms).toHaveLength(10);
    expect(forms.slice(0, 3)).toEqual(["Sin indicar", "Tableta", "Cápsula"]);
    expect(forms.at(-1)).toBe("Otra");
    expect(FORM()?.querySelector<HTMLInputElement>('input[name="name"]')?.value).toBe("Lisinopril");

    expect(document.querySelector("[data-status-now]")?.textContent).toBe("Actual: se toma ahora");
    await openAction("Suspender…");
    expect(choices(OPEN_DIALOG, "stopReason")).toEqual([
      "Efectos secundarios",
      "No hace efecto",
      "Lo suspendió quien lo recetó",
      "Otro motivo",
    ]);
    await expect.element(page.getByLabelText(/Se suspendió el/)).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await waitUntil(() => !OPEN_DIALOG(), "the dialog to close");

    await openAction("Marcar como completado");
    await expect.element(page.getByLabelText(/Se terminó el/)).toBeVisible();
    expect(OPEN_DIALOG()?.textContent).not.toMatch(/suspend/i);
  });
});
