import { expect, test } from "vitest";
import { renderWithDevice } from "../../../../../test/device";
import { found } from "../../../../../test/found";
import { applyLanguage } from "~/lib/i18n/language";
import { ER, FORM, HOSPITAL, listRows, PERIOD_ROUTES, PERIODS_URL, periodUrl, track } from "./periodWorld";
import { chooseType, chosenType } from "./periodType";

// Care periods in Spanish: the list (which follows a live switch), the edit
// sheet's fixed words and the page. Labels and places are the caretaker's own and stay.

const open = async (url: string) => {
  await applyLanguage("es");
  await renderWithDevice({ route: PERIOD_ROUTES, url, fixtures: track(), role: "caretaker" });
};

test("the list is in Spanish, and follows a switch to English", async () => {
  await open(PERIODS_URL);
  const er = () => listRows().find((r) => r.id === ER.id);
  await expect.poll(() => er()?.title).toBe("Emergencias · Riverside ER");
  expect(er()?.dates).toMatch(/ – hasta el .+ · 1 día$/);
  expect(document.querySelector("main h1")?.textContent).toBe("Períodos de cuidado");
  await applyLanguage("en");
  await expect.poll(() => er()?.title).toBe("Emergency room · Riverside ER");
  expect(er()?.dates).toMatch(/ – until .+ · 1 day$/);
});

test("the edit sheet's words, with the place and label as written", async () => {
  await open(`${periodUrl(HOSPITAL.id)}/edit`);
  const form = await found(() => FORM());
  await chooseType("Rehabilitación o enfermería especializada");
  expect(chosenType()).toBe("rehab");
  expect(form.textContent).toContain("¿Dónde se recibe el cuidado ahora?");
  expect(form.querySelector('button[type="submit"]')?.textContent?.trim()).toBe("Guardar cambios");
  expect(form.querySelector("[data-place-picker] li[data-chip]")?.textContent).toContain(
    "Riverside General Hospital",
  );
});

test("a period's page", async () => {
  await open(periodUrl(HOSPITAL.id));
  await found(() => document.querySelector("[data-period-details]"));
  const labels = [...document.querySelectorAll("[data-period-details] dt")].map((el) => el.textContent);
  expect(labels).toEqual(["Inicio", "Hasta", "Duración"]);
  expect(document.querySelector('[data-period-neighbour="next"]')?.getAttribute("aria-label")).toMatch(
    /^Período siguiente: Rehabilitación, /,
  );
});
