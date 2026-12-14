import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { found } from "../../../../../test/found";
import { renderWithDevice } from "../../../../../test/device";
import { fx, symptomType } from "../../../../../test/fixtures";
import { applyLanguage } from "~/lib/i18n/language";
import * as newDose from "./new-dose/route";
import * as newSheet from "./new/route";
import * as timeline from "./route";
import { TIMELINE_URL as T, openTimeline } from "./timelineWorld";

// The symptom, vitals and dose sheets read in Spanish: their title, fields, buttons and the plain refusals.

const SHEET = () => document.querySelector<HTMLElement>("[role=dialog]");

describe("the add sheets in Spanish", () => {
  test("the symptom sheet's title, fields and buttons, and its refusal for no name", async () => {
    await applyLanguage("es");
    await openTimeline({
      url: `${T}/new/symptom?kind=symptom`,
      role: "caretaker",
      fixtures: [symptomType("Nausea")],
    });
    await found(SHEET);
    await expect.element(page.getByRole("dialog", { name: "Agregar síntoma" })).toBeVisible();
    await expect.element(page.getByRole("radiogroup", { name: "Gravedad" })).toBeVisible();
    await expect.element(page.getByLabelText("Síntoma", { exact: true })).toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "Agregar síntoma", exact: true }));
    await expect.element(page.getByText("Ponle nombre al síntoma.")).toBeVisible();
  });

  test("the dose sheet's title, status choices and button", async () => {
    await applyLanguage("es");
    await renderWithDevice({
      route: [
        {
          path: "/app/groups/:groupId/timeline",
          module: timeline,
          children: [
            { path: "/app/groups/:groupId/timeline/new/dose", module: newDose },
            { path: "/app/groups/:groupId/timeline/new/:kind", module: newSheet },
          ],
        },
      ],
      url: `${T}/new/dose`,
      role: "caretaker",
      fixtures: [fx.medication({ name: "Lisinopril" })],
    });
    await expect.element(page.getByRole("dialog", { name: "Registrar una dosis" })).toBeVisible();
    await expect.element(page.getByRole("radio", { name: "Dada" })).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Registrar dosis" })).toBeVisible();
  });
});
