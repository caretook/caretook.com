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

// The symptom and vitals add sheets are each their own (no kind picker), and the add
// sheets read in Spanish: their title, fields, buttons and the plain refusals.

const SHEET = () => document.querySelector<HTMLElement>("[role=dialog]");

describe("the add sheets", () => {
  test("a symptom's is its own: titled and saved as a symptom, with no way to switch to vitals", async () => {
    await openTimeline({ url: `${T}/new/symptom`, role: "caretaker" });
    const sheet = page.getByRole("dialog", { name: "Add symptom" });
    await expect.element(sheet.getByRole("button", { name: "Add symptom", exact: true })).toBeVisible();
    expect(sheet.getByRole("button", { name: /Vitals/ }).elements()).toHaveLength(0);
  });

  test("vitals: adding a reading keeps the one already typed, and the menu leaves out the types present", async () => {
    await openTimeline({ url: `${T}/new/vital?type=heartRate`, role: "caretaker" });
    const sheet = page.getByRole("dialog", { name: "Add vitals" });
    const heartRate = sheet.getByRole("spinbutton", { name: /Heart rate/ });
    const another = sheet.getByRole("button", { name: "Add another reading" });
    const item = (name: string) => page.getByRole("menuitem", { name, exact: true });
    await userEvent.fill(heartRate, "72");
    await userEvent.click(another);
    await expect.element(item("Temperature")).toBeVisible();
    expect(item("Heart rate").elements()).toHaveLength(0);
    await userEvent.click(item("Blood pressure"));
    await expect.element(sheet.getByRole("spinbutton", { name: /Systolic/ })).toBeVisible();
    await expect.element(heartRate).toHaveValue(72);
    await userEvent.click(another);
    await expect.element(item("Temperature")).toBeVisible();
    expect(item("Heart rate").elements()).toHaveLength(0);
    expect(item("Blood pressure").elements()).toHaveLength(0);
  });

  test("vitals with no type yet: the menu offers a first reading", async () => {
    await openTimeline({ url: `${T}/new/vital`, role: "caretaker" });
    const sheet = page.getByRole("dialog", { name: "Add vitals" });
    await userEvent.click(sheet.getByRole("button", { name: "Add a reading" }));
    await userEvent.click(page.getByRole("menuitem", { name: "Heart rate", exact: true }));
    await expect.element(sheet.getByRole("button", { name: "Add another reading" })).toBeVisible();
  });
});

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
    await expect.element(page.getByRole("combobox", { name: /^Síntoma/ })).toBeVisible();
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
