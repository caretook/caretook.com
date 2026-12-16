import { expect, test } from "vitest";
import { renderWithDevice } from "../../../../../test/device";
import { applyLanguage } from "~/lib/i18n/language";
import { LIST, MEDICATION_ROUTES, rowText, SEEDED_CURRENT, world } from "./medicationWorld";

// The medications list in Spanish: type, form and status labels, the count's plural, the empty line of a
// filter, and a dose amount that keeps what the caretaker typed.

const open = async (url: string) => {
  await applyLanguage("es");
  await renderWithDevice({ route: MEDICATION_ROUTES, url, fixtures: world(), role: "caretaker" });
};
const MAIN = () => document.querySelector("main")?.textContent ?? "";
const count = () => document.querySelector("main p[role=status]")?.textContent?.trim();

test("the list says its labels and its count in Spanish, and keeps the typed dose", async () => {
  await open(LIST);
  await expect.poll(() => rowText("Metformin", "summary")).toBe("Tableta · 1 tablet · Morning y Evening");
  expect(count()).toBe(`${SEEDED_CURRENT.length + 2} medicamentos`);
  expect(document.querySelector('main ul[aria-label="Medicamentos actuales"]')).not.toBeNull();
  expect(MAIN()).toContain("Completados y suspendidos");
  expect(rowText("Oxybutynin", "stopped")).toMatch(/^Suspendido el .+ · Efectos secundarios$/);
  // The short pill word ("Libre"), then the full name for screen readers ("Sin receta"; B-2502).
  expect(document.querySelector("[data-medication-type=otc]")?.textContent).toBe("LibreSin receta");
});

test("a filter with nothing in it names the kind of medication in Spanish", async () => {
  await open(`${LIST}?type=supplement`);
  await expect.poll(MAIN).toContain("No hay suplementos.");
});
