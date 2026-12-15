import { jot } from "@caretook/data/i18n";
import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { clearUndo } from "~/lib/medications/passUndo";
import { closeQuickEntry, openQuickEntry } from "~/lib/assistant/quickEntryOpen";
import { forgetRecentLines, recordLine } from "~/lib/assistant/recentLines";
import { applyLanguage } from "~/lib/i18n/language";
import { textOf } from "~/lib/i18n/text";
import { renderWithDevice } from "../../../test/device";
import { waitUntil } from "../../../test/found";
import { fx, TEST_GROUP, TEST_USER } from "../../../test/fixtures";
import { getByCss } from "../../../test/locators";
import { PROBE } from "../../../test/probe";
import { QUICK_ENTRY_PLACEHOLDER } from "./quickEntryCopy";

// Jot in a language its parser doesn't read is a plain note box: what's
// typed is saved as one note, as written, and nothing that reads the line
// (cards, suggestions, names, tips) shows. English keeps the parser.

const PROVIDERS_URL = `/app/groups/${TEST_GROUP.id}/providers`;
const LINE = "fell at 3pm";

const sheet = () => page.getByRole("dialog", { name: "Jot" });
const BOX = () => document.querySelector<HTMLTextAreaElement>("[role=dialog] [data-quick-entry] textarea");
const CARDS = () => [...document.querySelectorAll("[role=dialog] [data-quick-card]")];
const SUGGEST = () => sheet().getByRole("button", { name: /^Suggestions/ });
const TIPS = () => sheet().getByRole("button", { name: /Quick tips/ });
const FIELD = () => getByCss("[role=dialog] [data-quick-entry] textarea");
const SUBMIT_BUTTON = () => getByCss("[role=dialog] button[type=submit]");
const SUBMIT = () => document.querySelector<HTMLButtonElement>("[role=dialog] button[type=submit]");
const ENTRIES = "SELECT kind, title, body FROM timeline_entry WHERE deleted_at IS NULL";

/** The sheet open on a group page, with a recent line (what the empty box would suggest) and a medication (a name to complete). */
const open = async () => {
  recordLine(TEST_USER.id, TEST_GROUP.id, "bp 120/80");
  const device = await renderWithDevice({
    route: [PROBE],
    url: PROVIDERS_URL,
    frame: true,
    fixtures: [fx.medication({ name: "Fellodine" })],
  });
  openQuickEntry();
  await expect.element(sheet()).toBeVisible();
  await waitUntil(BOX, "the box");
  return device;
};

afterEach(() => {
  clearUndo();
  closeQuickEntry();
  forgetRecentLines();
});

describe("Jot's plain box", () => {
  test(`in Spanish, "${LINE}" saves as one note with that text, with no card, suggestion or tips, and a Spanish placeholder`, async () => {
    await applyLanguage("es");
    const device = await open();
    const words = textOf(jot);
    expect(BOX()?.placeholder).toBe(words("plainBox.placeholder"));
    expect(BOX()?.placeholder).not.toBe(QUICK_ENTRY_PLACEHOLDER);
    await expect.element(sheet().getByText(words("plainBox.help"))).toBeVisible();
    expect(SUGGEST().query()).toBeNull();
    expect(TIPS().query()).toBeNull();

    await userEvent.fill(FIELD(), "fel");
    expect(document.querySelector("[data-quick-completions]")).toBeNull();
    await userEvent.fill(FIELD(), LINE);
    await waitUntil(() => SUBMIT() && !SUBMIT()!.disabled, "Save");
    expect(CARDS()).toEqual([]);
    expect(SUGGEST().query()).toBeNull();

    await userEvent.click(SUBMIT_BUTTON());
    await expect.poll(() => device.query(ENTRIES)).toEqual([{ kind: "note", title: LINE, body: null }]);
  });

  test(`in English, "${LINE}" still reads into cards, and the empty box offers suggestions and tips`, async () => {
    const device = await open();
    expect(BOX()?.placeholder).toBe(QUICK_ENTRY_PLACEHOLDER);
    await expect.element(SUGGEST()).toBeVisible();
    await expect.element(TIPS()).toBeVisible();
    await userEvent.fill(FIELD(), LINE);
    await waitUntil(() => CARDS().length > 0, "the cards");
    expect(await device.query(ENTRIES)).toEqual([]);
  });
});
