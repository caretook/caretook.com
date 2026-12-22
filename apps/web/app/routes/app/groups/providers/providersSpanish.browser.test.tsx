import { PROVIDER_TYPES } from "@caretook/data/schema";
import { expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../../../test/device";
import { found } from "../../../../../test/found";
import { fx } from "../../../../../test/fixtures";
import { applyLanguage } from "~/lib/i18n/language";
import { practiceHasProvidersRefusal } from "~/lib/providers/providers.sync";
import { FORM, formButton, PROVIDER_ROUTES, PROVIDERS_URL, providerUrl, SEARCH } from "./providerWorld";

// The provider screens in Spanish: the empty states and hints (the directory's
// follow a live switch), the search box's placeholder, and a delete
// the device refuses, said in the sheet in Spanish.

const CLINIC = fx.provider({ type: "practice", name: "Lakeview Clinic", specialty: null });
const LINKED = fx.provider({ name: "Dr. Ivo Lang", practiceId: CLINIC.id });
const MAIN = () => document.querySelector("main")?.textContent;

const open = async (url: string, width?: number) => {
  await applyLanguage("es");
  await renderWithDevice({
    route: PROVIDER_ROUTES,
    url,
    fixtures: [CLINIC, LINKED],
    role: "caretaker",
    width,
  });
};

/** How wide a box's placeholder is drawn, in its own font. */
const placeholderWidth = (box: HTMLInputElement) => {
  const text = document.createElement("span");
  const { font, letterSpacing } = getComputedStyle(box);
  Object.assign(text.style, { position: "absolute", whiteSpace: "pre", font, letterSpacing });
  text.textContent = box.placeholder;
  document.body.append(text);
  const { width } = text.getBoundingClientRect();
  text.remove();
  return width;
};

test("the search box's placeholder fits on a phone; one too long ends in an ellipsis, typed text doesn't", async () => {
  await open(PROVIDERS_URL, 375);
  const box = await found(SEARCH);
  expect(placeholderWidth(box)).toBeGreaterThan(0);
  expect(placeholderWidth(box)).toBeLessThanOrEqual(box.clientWidth);

  box.placeholder = box.placeholder.repeat(4);
  expect(placeholderWidth(box)).toBeGreaterThan(box.clientWidth);
  expect(getComputedStyle(box).textOverflow).toBe("ellipsis");
  expect(getComputedStyle(box, "::placeholder").textOverflow).toBe("ellipsis");
  await userEvent.fill(box, "Lakeview");
  expect(getComputedStyle(box).textOverflow).toBe("clip");
});

test("the directory's empty states, by type, and after a switch to English", async () => {
  await open(`${PROVIDERS_URL}?type=pharmacy&q=zzz`);
  await expect.poll(MAIN).toContain("Ninguna farmacia coincide con “zzz”.");
  await applyLanguage("en");
  await expect.poll(MAIN).toContain("No pharmacies match “zzz”.");
});

test("a provider's page: its hints, and nothing linked yet", async () => {
  await open(providerUrl(LINKED.id));
  await expect.poll(MAIN).toContain("Aún no hay notas ni eventos.");
  expect(MAIN()).toContain("dónde estacionar");
  expect(MAIN()).toContain("Preparar una visita");
  expect(MAIN()).toContain("Profesional clínico");
});

test("the form's types are two columns on a phone, with no word cut off", async () => {
  await open(`${PROVIDERS_URL}/new`, 390);
  const form = await found(() => FORM());
  const boxes = [...form.querySelectorAll<HTMLElement>('label:has(input[name="type"])')];
  expect(boxes).toHaveLength(PROVIDER_TYPES.length);
  expect(new Set(boxes.map((b) => Math.round(b.getBoundingClientRect().left))).size).toBe(2);
  for (const box of boxes) expect(box.scrollWidth).toBeLessThanOrEqual(box.clientWidth);
});

test("a practice still in use: Delete is refused in the sheet, in Spanish", async () => {
  await open(`${PROVIDERS_URL}/${CLINIC.id}/edit`);
  await found(() => FORM());
  // Delete sits under the sheet's Tags, outside the form (B-3095).
  (await found(() => formButton("Eliminar profesional"))).click();
  const refusal = () =>
    document.querySelector("[role=dialog] [data-provider-delete-refusal]")?.textContent ?? "";
  await expect.poll(refusal).toMatch(/consultorio/);
  expect(refusal()).not.toContain(practiceHasProvidersRefusal(1)?.error);
  expect(document.querySelector("dialog[open]")).toBeNull();
});
