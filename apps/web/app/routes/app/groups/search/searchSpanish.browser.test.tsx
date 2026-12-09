import { afterEach, expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { applyLanguage } from "~/lib/i18n/language";
import { renderWithDevice } from "../../../../../test/device";
import { found } from "../../../../../test/found";
import { fx, hoursAgo, TEST_GROUP } from "../../../../../test/fixtures";
import * as search from "./route";

// The search page in Spanish: its own words and the kinds' names, with matching unchanged (English
// stemming still joins another form of a word in the note: "gardens" finds "garden").

afterEach(() => applyLanguage("en"));

test("the page and its results are in Spanish, and an English-stemmed word still matches", async () => {
  await applyLanguage("es");
  const note = fx.note({ occurredAt: hoursAgo(2), text: "Sat in the garden with tea." });
  await renderWithDevice({
    route: [{ path: "/app/groups/:groupId/search", module: search }],
    url: `/app/groups/${TEST_GROUP.id}/search`,
    fixtures: [note],
    search: true,
  });
  const heading = await found(() => document.querySelector("main h1"));
  expect(heading.textContent).toBe("Búsqueda");
  const field = await found(() => document.querySelector<HTMLInputElement>("[data-search-field]"));
  expect(field.placeholder).toContain("Busca notas");
  expect(document.querySelector("[data-search-tips]")?.textContent).toContain("Consejo");

  await userEvent.fill(field, "gardens");
  // The entries' section shows once "gardens" found the note; the line above it then counts it.
  const section = await found(() => document.querySelector("[data-section=entry] h2"));
  expect(section.textContent).toContain("Registros de la cronología");
  const status = document.querySelector<HTMLElement>("[data-search-status]");
  expect(status?.dataset.for).toBe("gardens");
  expect(status?.textContent).toBe("1 registro");
});
