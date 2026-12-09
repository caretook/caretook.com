import type { QuickEntryCard as Card } from "./quickEntryCards";

import { afterEach, describe, expect, test } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";
import { applyLanguage } from "~/lib/i18n/language";
import { messageText } from "~/lib/i18n/errorText";
import { activeWords } from "~/lib/i18n/useWords";
import { QuickEntryCard } from "./QuickEntryCard";
import { cardsAnnouncement, savedText } from "./quickEntryCards";

// Jot's card in Spanish: a warning goes through the kit's message translation, and a counted line takes
// Spanish's plural. (The box itself is a plain note box outside English; its card is for its words.)

const WARNING = "That medication is gone. It may have been deleted.";

const card: Card = {
  key: "0:fell",
  text: "fell",
  reading: { kind: "note", label: "Note", actions: [], confidence: 1, warnings: [] },
  index: 0,
  alternatives: [],
  kindChoices: [],
  blocking: [WARNING],
  notices: [],
  opensDraft: false,
};

const show = (count: number) =>
  render(
    <ul>
      <QuickEntryCard
        card={card}
        preview={{ title: "Fell", detail: null, when: "" }}
        onChoose={() => {}}
        onEdit={() => {}}
        onRemove={() => {}}
        onSave={() => {}}
        canSave
        count={count}
      />
    </ul>,
  );

afterEach(() => applyLanguage("en"));

describe("a Jot card in Spanish", () => {
  test("its warning is the Spanish of the service's message, and its buttons and kind are Spanish", async () => {
    await applyLanguage("es");
    await show(1);
    const spanish = messageText(WARNING, "es");
    expect(spanish).not.toBe(WARNING);
    await expect.element(page.getByText(spanish)).toBeVisible();
    expect(page.getByText(WARNING).query()).toBeNull();
    await expect.element(page.getByRole("button", { name: "Editar", exact: false })).toBeVisible();
    await expect.element(page.getByText("Nota", { exact: true })).toBeVisible();
  });

  test("a counted card line takes Spanish's plural, with one card or several", async () => {
    await applyLanguage("es");
    await show(3);
    await expect.element(page.getByRole("button", { name: /^Agregar los 3, con Nota: Fell/ })).toBeVisible();
    const words = activeWords();
    expect(savedText(1, 0, words)).toBe("Se guardó 1 registro");
    expect(savedText(3, 0, words)).toBe("Se guardaron 3 registros");
    expect(savedText(3, 1, words)).toBe("Se guardaron 2 registros y 1 tarea");
    const two = [card, card];
    expect(cardsAnnouncement(two, () => "Fell", words)).toMatch(/^2 tarjetas: /);
    expect(cardsAnnouncement([card], () => "Fell", words)).toMatch(
      /^1 tarjeta: .*todavía no se puede guardar/,
    );
  });
});
