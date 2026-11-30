import { expect, test } from "vitest";
import { renderWithDevice } from "../../../../../test/device";
import { found } from "../../../../../test/found";
import { fx } from "../../../../../test/fixtures";
import { applyLanguage } from "~/lib/i18n/language";
import { deleteBlockedNote } from "~/lib/providers/providers.sync";
import { confirmButton, CONFIRM, FORM, PROVIDER_ROUTES, PROVIDERS_URL, providerUrl } from "./providerWorld";

// The provider screens in Spanish: the empty states and hints (the directory's
// follow a live switch), and a delete the device refuses, said in Spanish.

const CLINIC = fx.provider({ type: "practice", name: "Lakeview Clinic", specialty: null });
const LINKED = fx.provider({ name: "Dr. Ivo Lang", practiceId: CLINIC.id });
const MAIN = () => document.querySelector("main")?.textContent;

const open = async (url: string) => {
  await applyLanguage("es");
  await renderWithDevice({ route: PROVIDER_ROUTES, url, fixtures: [CLINIC, LINKED], role: "caretaker" });
};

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

test("a practice still in use: the delete confirm says why, in Spanish", async () => {
  await open(`${PROVIDERS_URL}/${CLINIC.id}/edit`);
  const form = await found(() => FORM());
  [...form.querySelectorAll("button")].find((b) => b.textContent.includes("Eliminar profesional"))?.click();
  await expect.poll(() => CONFIRM()?.querySelector("p")?.textContent).toMatch(/consultorio/);
  expect(CONFIRM()?.textContent).not.toContain(deleteBlockedNote("practice", 1));
  expect(confirmButton("Eliminar")?.disabled).toBe(true);
});
