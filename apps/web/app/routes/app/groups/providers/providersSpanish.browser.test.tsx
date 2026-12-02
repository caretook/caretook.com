import { expect, test } from "vitest";
import { renderWithDevice } from "../../../../../test/device";
import { found } from "../../../../../test/found";
import { fx } from "../../../../../test/fixtures";
import { applyLanguage } from "~/lib/i18n/language";
import { practiceHasProvidersRefusal } from "~/lib/providers/providers.sync";
import { FORM, PROVIDER_ROUTES, PROVIDERS_URL, providerUrl } from "./providerWorld";

// The provider screens in Spanish: the empty states and hints (the directory's
// follow a live switch), and a delete the device refuses, said in the sheet in Spanish.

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

test("a practice still in use: Delete is refused in the sheet, in Spanish", async () => {
  await open(`${PROVIDERS_URL}/${CLINIC.id}/edit`);
  const form = await found(() => FORM());
  [...form.querySelectorAll("button")].find((b) => b.textContent.includes("Eliminar profesional"))?.click();
  const refusal = () =>
    document.querySelector("[role=dialog] [data-provider-delete-refusal]")?.textContent ?? "";
  await expect.poll(refusal).toMatch(/consultorio/);
  expect(refusal()).not.toContain(practiceHasProvidersRefusal(1)?.error);
  expect(document.querySelector("dialog[open]")).toBeNull();
});
