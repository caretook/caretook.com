import { expect, test, afterEach, describe, beforeEach } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../test/device";
import { fx, TEST_GROUP, TEST_USER } from "../../../test/fixtures";
import { PROBE } from "../../../test/probe";
import { JOT, QUICK_ENTRY_PLACEHOLDER } from "./quickEntryCopy";
import { jot } from "@caretook/data/i18n";
import { clearUndo } from "~/lib/medications/passUndo";
import { closeQuickEntry, openQuickEntry } from "~/lib/assistant/quickEntryOpen";
import { forgetRecentLines, recordLine } from "~/lib/assistant/recentLines";
import { applyLanguage } from "~/lib/i18n/language";
import { textOf } from "~/lib/i18n/text";
import { waitUntil } from "../../../test/found";
import { getByCss } from "../../../test/locators";
import * as timeline from "../../routes/app/groups/timeline/route";
import { cardsAnnouncement, savedText } from "./quickEntryCards";
import type { QuickEntryCard as Card } from "./quickEntryCards";
import { render } from "vitest-browser-react";
import { messageText } from "~/lib/i18n/errorText";
import { activeWords } from "~/lib/i18n/useWords";
import { QuickEntryCard } from "./QuickEntryCard";

describe("jot double tap", () => {
  // A quick double tap on the phone tab bar's Jot circle: the first tap opens
  // the sheet over the circle, so the second lands on its backdrop, which would
  // close it at once (B-1506). For a moment after opening, a tap outside is
  // ignored; the sheet's own Close still closes it then.

  const jot = () => page.getByRole("button", { name: JOT, exact: true });
  const sheet = () => page.getByRole("dialog", { name: JOT });
  const frames = (n: number): Promise<void> =>
    new Promise((resolve) =>
      requestAnimationFrame(() => (n > 1 ? void frames(n - 1).then(resolve) : resolve())),
    );

  test("a double tap on the Jot circle leaves Jot open, its box focused, and Close right after still closes it", async () => {
    await renderWithDevice({
      route: PROBE,
      url: `/app/groups/${TEST_GROUP.id}/timeline`,
      frame: true,
      fixtures: [fx.note({ text: "Slept well" })],
    });
    await expect.element(jot()).toBeVisible();
    await userEvent.dblClick(jot());
    await expect.element(sheet()).toBeVisible();
    // A dismissal marks the overlay closing at once, before its exit plays.
    await frames(10);
    expect(document.querySelector('[data-sheet="overlay"][data-closing]')).toBeNull();
    expect(document.querySelector("[role=dialog] [data-quick-entry]")).not.toBeNull();
    await expect.element(sheet().getByRole("textbox", { name: "What happened?" })).toHaveFocus();

    await userEvent.click(sheet().getByRole("button", { name: "Close" }));
    await expect.element(sheet()).not.toBeInTheDocument();
  });
});

describe("quick entry plain", () => {
  // Jot in a language its parser doesn't read is a plain note box: what's
  // typed is saved as one note, as written, and nothing that reads the line
  // (cards, suggestions, names, tips) shows. English keeps the parser.

  const PROVIDERS_URL = `/app/groups/${TEST_GROUP.id}/contacts`;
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
      expect(BOX()?.placeholder).toBe(words("box.pastePlaceholder"));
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
});

describe("quick entry shortcut", () => {
  // The quick entry keys: `/` outside a text field and
  // Cmd/Ctrl+K from anywhere open the group layout's sheet with the box
  // focused; nothing in the easy frame. The real frame around the probe
  // (test/probe.tsx), with a plain input of the test's own for "in a field".

  const PROVIDERS_URL = `/app/groups/${TEST_GROUP.id}/contacts`;
  const TIMELINE_URL = `/app/groups/${TEST_GROUP.id}/timeline`;

  const open = (options: Parameters<typeof renderWithDevice>[0] = {}) =>
    renderWithDevice({ route: PROBE, url: PROVIDERS_URL, frame: true, ...options });

  const sheet = () => page.getByRole("dialog", { name: "Jot" });
  const sheetOpen = () => !!document.querySelector("[role=dialog] [data-quick-entry]");
  const boxEl = () =>
    document.querySelector<HTMLTextAreaElement>("[role=dialog] [data-quick-entry] textarea");
  const boxFocused = () => !!boxEl() && document.activeElement === boxEl();
  const searchLink = () => page.getByRole("link", { name: "Search this care group" });

  /** A plain text field on the page, focused, for keys typed in a field. */
  const aField = () => {
    const input = document.createElement("input");
    input.setAttribute("aria-label", "Somewhere else");
    document.body.append(input);
    input.focus();
    return input;
  };

  /** Let the keys' handlers and a render run, then say whether the sheet opened. */
  const settledOpen = async () => {
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return sheetOpen();
  };

  /** A native `<dialog>` confirm, open and holding focus (B-1058). */
  const aNativeDialog = () => {
    const dialog = document.createElement("dialog");
    dialog.setAttribute("aria-label", "A native confirm");
    const button = document.createElement("button");
    button.textContent = "Keep it";
    dialog.append(button);
    document.body.append(dialog);
    dialog.showModal();
    button.focus();
    return button;
  };

  afterEach(() => {
    closeQuickEntry();
    for (const input of document.querySelectorAll('input[aria-label="Somewhere else"]')) input.remove();
    for (const dialog of document.querySelectorAll('dialog[aria-label="A native confirm"]')) dialog.remove();
  });

  describe("the quick entry keys", () => {
    test("/ opens the sheet with the box focused, and / typed in the box is a slash", async () => {
      await open();
      await expect.element(page.getByText(PROVIDERS_URL)).toBeVisible();
      await userEvent.keyboard("/");
      await expect.element(sheet()).toBeVisible();
      await waitUntil(boxFocused, "the box to have focus");
      expect(boxEl()?.value).toBe("");

      await userEvent.keyboard("bp 120/80");
      await expect.poll(() => boxEl()?.value).toBe("bp 120/80");
    });

    test("Meta+K opens it from the page and Control+K from a field", async () => {
      await open();
      await expect.element(searchLink()).toBeVisible();
      await userEvent.keyboard("{Meta>}k{/Meta}");
      await expect.element(sheet()).toBeVisible();
      await waitUntil(boxFocused, "the box to have focus");

      await userEvent.keyboard("{Escape}");
      await waitUntil(() => !sheetOpen(), "the sheet to close");
      const input = aField();
      // A slash typed in a field is a slash and opens nothing.
      await userEvent.keyboard("1/2");
      expect(input.value).toBe("1/2");
      expect(await settledOpen()).toBe(false);
      input.value = "";
      await userEvent.keyboard("{Control>}k{/Control}");
      await expect.element(sheet()).toBeVisible();
      await waitUntil(boxFocused, "the box to have focus");
      expect(input.value).toBe("");
    });

    test("nothing opens over an open native dialog holding focus", async () => {
      await open();
      await expect.element(searchLink()).toBeVisible();
      const button = aNativeDialog();
      expect(document.activeElement).toBe(button);
      await userEvent.keyboard("/");
      expect(await settledOpen()).toBe(false);
      await userEvent.keyboard("{Meta>}k{/Meta}");
      expect(await settledOpen()).toBe(false);
      await userEvent.keyboard("{Control>}k{/Control}");
      expect(await settledOpen()).toBe(false);
    });

    test("nothing opens in the easy frame", async () => {
      await open({ role: "easy_viewer", url: TIMELINE_URL });
      await expect.element(searchLink()).toBeVisible();
      await expect.poll(() => page.getByRole("button", { name: /switch care group$/ }).query()).toBeNull();
      await userEvent.keyboard("/");
      expect(await settledOpen()).toBe(false);
      await userEvent.keyboard("{Meta>}k{/Meta}");
      await userEvent.keyboard("{Control>}k{/Control}");
      expect(await settledOpen()).toBe(false);
    });
  });
});

describe("quick entry tap focus", () => {
  // Every opener focuses the box inside its own click handler, so a phone
  // raises its keyboard (iOS does only for a focus in the tap's handler): the
  // box is the active element as the click returns, before any frame or
  // microtask. The keys open it focused too.

  const G = `/app/groups/${TEST_GROUP.id}`;

  const jot = () => page.getByRole("button", { name: JOT, exact: true });
  const addEntry = () => page.getByRole("button", { name: "Add an entry" });
  const boxEl = () =>
    document.querySelector<HTMLTextAreaElement>("[role=dialog] [data-quick-entry] textarea");
  const boxFocused = () => !!boxEl() && document.activeElement === boxEl();

  /** Click `el` and report, still inside the click's dispatch, whether the box has focus. */
  const focusedByClick = (el: Element) => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    return boxFocused();
  };

  type Idle = (run: () => void, options?: IdleRequestOptions) => number;
  const idleWindow = window as unknown as { requestIdleCallback: Idle };
  const pageIdle = idleWindow.requestIdleCallback;
  beforeEach(() => {
    idleWindow.requestIdleCallback = pageIdle;
  });
  afterEach(() => {
    idleWindow.requestIdleCallback = pageIdle;
    closeQuickEntry();
  });

  const open = (url: string, width: number) => renderWithDevice({ route: PROBE, url, frame: true, width });

  describe("opening Jot focuses its box in the tap", () => {
    test("the tab bar's Jot, at 420, on a cold open: a page never idle and with no press first", async () => {
      idleWindow.requestIdleCallback = () => 0;
      await open(`${G}/contacts`, 420);
      await expect.element(jot()).toBeVisible();
      expect(boxEl()).toBeNull();
      expect(focusedByClick(jot().element())).toBe(true);
    });

    test("the corner's Jot, at 1280", async () => {
      await open(`${G}/contacts`, 1280);
      await expect.element(jot()).toBeVisible();
      expect(focusedByClick(jot().element())).toBe(true);
    });

    test("the empty timeline's Add an entry", async () => {
      await renderWithDevice({
        route: { path: "/app/groups/:groupId/timeline", module: timeline },
        url: `${G}/timeline`,
        fixtures: [],
      });
      await expect.element(addEntry()).toBeVisible();
      // A kit button: React Aria's press runs in the click's own handler.
      expect(focusedByClick(addEntry().element())).toBe(true);
    });
  });
});

describe("quick entry cards spanish", () => {
  // Jot's card in Spanish: a warning goes through the kit's message translation, and a counted line takes
  // Spanish's plural. (The box itself is a plain note box outside English; its card is for its words.)

  const WARNING = "That medication is gone. It may have been deleted.";

  const card: Card = {
    key: "0:fell",
    text: "fell",
    reading: { kind: "note", label: "Note", actions: [], confidence: 1, warnings: [] },
    index: 0,
    answers: [],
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
      await expect
        .element(page.getByRole("button", { name: /^Agregar los 3, con Nota: Fell/ }))
        .toBeVisible();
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
});
