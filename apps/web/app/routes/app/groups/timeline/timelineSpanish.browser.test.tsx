import { expect, test } from "vitest";
import { at, fx, medicationPass, newId, TEST_USER } from "../../../../../test/fixtures";
import { waitUntil } from "../../../../../test/found";
import { applyLanguage } from "~/lib/i18n/language";
import { openTimeline, SAM } from "./timelineWorld";

// The timeline in Spanish: the day headings, a round's count and toggle, the day summary and an entry's kind.

const ROUND = newId();
const MORNING = medicationPass({ name: "Morning", time: "08:00" });
const PILLS = fx.medication({ name: "Lisinopril" });
const CREAM = fx.medication({ name: "Hydrocortisone" });
const dose = (medicationId: string) =>
  fx.dose({
    medicationId,
    occurredAt: at(new Date(Date.now() - 5 * 60_000)),
    createdBy: TEST_USER.id,
    details: JSON.stringify({ medicationId, status: "given", passId: MORNING.id, passLogId: ROUND }),
  });
const yesterday = () => {
  const day = new Date();
  day.setDate(day.getDate() - 1);
  day.setHours(10, 0, 0, 0);
  return at(day);
};

const fixtures = [
  SAM,
  MORNING,
  PILLS,
  CREAM,
  dose(PILLS.id),
  dose(CREAM.id),
  fx.note({ occurredAt: at(new Date(Date.now() - 10 * 60_000)), text: "Quiet morning." }),
  fx.symptom({ occurredAt: yesterday(), name: "Cough", severity: 3 }),
];

test("the headings, the round, the summary and a kind read in Spanish", async () => {
  await applyLanguage("es");
  await openTimeline({ fixtures });
  await waitUntil(() => !!document.querySelector(`[data-pass-log="${ROUND}"]`), "the round's row");
  const headings = [...document.querySelectorAll("[data-day-header] h3")].map((h) => h.textContent);
  expect(headings.join(" ")).toContain("Hoy");
  expect(headings.join(" ")).toContain("Ayer");
  const round = document.querySelector(`[data-pass-log="${ROUND}"]`)!;
  expect(round.querySelector("[data-pass-log-text]")?.textContent).toMatch(/^Morning: 2 /);
  expect(round.querySelector("[data-pass-log-toggle]")?.textContent).toBe("Mostrar medicamentos");
  expect(document.querySelector("#timeline-heading")?.textContent).toBe("Cronología");
  const summary = () => document.querySelector("[data-day-summary] button");
  await waitUntil(() => !!summary(), "the day summary");
  expect(summary()?.getAttribute("aria-label")).toBe("Resumen del día: Cough 3 (nuevo)");
  expect(document.querySelector("main")?.textContent).toContain("Nota: ");
});
