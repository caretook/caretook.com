import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { found, waitUntil } from "../../../test/found";
import { applyLanguage } from "../../lib/i18n/language";
import {
  chooseAuthorAvatars,
  openTimeline,
  PRIMARY_VISIT,
  rows,
  rowWith,
} from "../../routes/app/groups/timeline/timelineWorld";
import { entryDeletedLabel } from "./useEntryRemoval";

// The shared row in another language, and following a switch in place. The
// words themselves are the catalog's: English stays in the other tests.

beforeEach(() => applyLanguage("en"));
afterEach(() => applyLanguage("en"));

const visit = () => found(() => rowWith(PRIMARY_VISIT.row.title as string));
const withLine = (li: HTMLElement) =>
  li.querySelector("[data-with] > [aria-hidden]")?.textContent?.replace(/\s+/g, " ");

// The rows' author avatars on (unset, they're off): these tests read them.
beforeEach(() => chooseAuthorAvatars());

describe("a row in Spanish", () => {
  test("its kind, its with line, its filters and its menu switch in place", async () => {
    await openTimeline();
    await waitUntil(() => rows().length > 0);
    const english = withLine(await visit());
    expect(english).toMatch(/^with \S/);
    await applyLanguage("es");
    await expect.poll(async () => withLine(await visit())).toBe(english?.replace(/^with /, "con "));
    const row = await visit();
    expect(row.querySelector(".sr-only")?.textContent).toBe("Evento: ");
    expect(row.querySelector("a[data-author]")?.getAttribute("aria-label")).toBe(
      "Mostrar solo los registros de Sam Okafor",
    );
    expect(row.querySelector('a[aria-label="Mostrar solo eventos"]')).not.toBeNull();
    await userEvent.click(await found(() => row.querySelector<HTMLElement>("[data-entry-aside] button")));
    const items = () =>
      [...document.querySelectorAll("[role=menuitem]")].map((item) => item.textContent?.trim());
    await expect.poll(items).toContain("Eliminar");
    expect(items()).toContain("Copiar enlace");
  });

  test("a deleted entry's Undo names its kind, whole", async () => {
    expect(entryDeletedLabel("vital")).toBe("Vitals deleted");
    expect(entryDeletedLabel("something newer")).toBe("Entry deleted");
    await applyLanguage("es");
    expect(entryDeletedLabel("note")).toBe("Nota eliminada");
    expect(entryDeletedLabel("event")).toBe("Evento eliminado");
  });
});
