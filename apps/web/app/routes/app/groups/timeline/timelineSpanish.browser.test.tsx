import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { at, fx, medicationPass, newId, TEST_USER } from "../../../../../test/fixtures";
import { waitUntil } from "../../../../../test/found";
import { applyLanguage } from "~/lib/i18n/language";
import { openTimeline, SAM, showDaySummaries } from "./timelineWorld";

// The timeline in Spanish (on a fixed midday, so the day headings and the rounds hold still): the day headings, a round's count and toggle, the day summary and an entry's kind.

const NOW = new Date("2026-06-10T19:00:00Z");
const minutesAgo = (m: number) => at(new Date(NOW.getTime() - m * 60_000));

beforeAll(() => vi.setSystemTime(NOW));
afterAll(() => vi.useRealTimers());

const ROUND = newId();
const MORNING = medicationPass({ name: "Morning", time: "08:00" });
const PILLS = fx.medication({ name: "Lisinopril" });
const CREAM = fx.medication({ name: "Hydrocortisone" });
const dose = (medicationId: string) =>
  fx.dose({
    medicationId,
    occurredAt: minutesAgo(5),
    createdBy: TEST_USER.id,
    details: JSON.stringify({ medicationId, status: "given", passId: MORNING.id, passLogId: ROUND }),
  });
const yesterday = () => at(new Date("2026-06-09T17:00:00Z"));

const fixtures = [
  SAM,
  MORNING,
  PILLS,
  CREAM,
  dose(PILLS.id),
  dose(CREAM.id),
  fx.note({ occurredAt: minutesAgo(10), text: "Quiet morning." }),
  fx.symptom({ occurredAt: yesterday(), name: "Cough", severity: 3 }),
];

test("the headings, the round, the summary and a kind read in Spanish", async () => {
  await applyLanguage("es");
  showDaySummaries();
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
