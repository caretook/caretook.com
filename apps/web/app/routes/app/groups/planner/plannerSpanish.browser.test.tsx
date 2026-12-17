import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { fixClock } from "../../../../../test/found";
import { fx, series, TEST_TIME_ZONE, TEST_USER, todo } from "../../../../../test/fixtures";
import { clearRecentActions } from "../../../../lib/app-shell/recentActions";
import { applyLanguage } from "~/lib/i18n/language";
import { laTime, NOW, openPlanner, PAST_URL, PLANNER_URL } from "./plannerWorld";
import { localDate } from "@caretook/data/domain";

// The Planner in Spanish: a day heading, a repeating visit's mark, the todo tick's undo message, the
// empty lists under a filter, and the Past tab's end.

const DIALYSIS = series({ startsOn: "2026-11-16", title: "Dialysis" });
const VISIT = fx.event({
  title: "Dialysis",
  occurredAt: laTime(1, 6),
  endsAt: laTime(1, 10),
  seriesId: DIALYSIS.id,
  seriesDay: "2026-11-19",
  text: "",
});
const MINE = todo({
  title: "Pick up the walker",
  dueOn: localDate(NOW, TEST_TIME_ZONE),
  assigneeId: TEST_USER.id,
});

const MAIN = () => document.querySelector("main")?.textContent ?? "";

beforeEach(async () => {
  fixClock(NOW);
  await applyLanguage("es");
});
afterEach(() => {
  vi.useRealTimers();
  clearRecentActions();
});

test("a day heading, a repeat mark and the tick's undo message are Spanish", async () => {
  await openPlanner({ extra: [DIALYSIS, VISIT, MINE] });
  const headings = () => [...document.querySelectorAll("[data-day] h3")].map((h) => h.textContent);
  await expect.poll(headings).toContain("Hoy");
  expect(headings()).toContain("Mañana");
  expect(document.querySelector("[data-repeat-mark]")?.textContent).toBe("Se repite");
  expect(document.querySelector("nav[aria-label]")?.textContent).toContain("Próximos");

  await userEvent.click(page.getByRole("checkbox", { name: /Pick up the walker/ }));
  const toast = page.getByRole("alertdialog", { name: "Hecha: Pick up the walker" });
  await expect.element(toast).toBeInTheDocument();
  await expect.element(toast.getByRole("button", { name: "Deshacer" })).toBeInTheDocument();
});

test("an empty Upcoming under a search names it in Spanish", async () => {
  await openPlanner({ url: `${PLANNER_URL}?q=zzz` });
  await expect.poll(MAIN).toContain("No hay eventos ni tareas próximos que coincidan con “zzz”.");
});

test("an empty Past under a search names it in Spanish", async () => {
  await openPlanner({ url: `${PAST_URL}?q=zzz` });
  await expect.poll(MAIN).toContain("No hay eventos pasados ni tareas hechas que coincidan con “zzz”.");
});
