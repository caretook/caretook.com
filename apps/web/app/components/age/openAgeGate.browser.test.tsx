import { createRoot } from "react-dom/client";
import { auth, common } from "@caretook/data/i18n";
import { serverText } from "@caretook/data/i18n/server";
import { beforeEach, expect, onTestFinished, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import { applyLanguage } from "~/lib/i18n/language";
import { ageMark, keepAgeMark } from "~/lib/native/ageMark";
import { onPhone } from "../../../test/standInCapture";
import { openAgeGate } from "./openAgeGate";

const phone = vi.hoisted(() => ({ can: true, asks: [] as ((said: object) => void)[] }));
vi.mock("@capacitor/core", () => ({
  registerPlugin: () => ({
    canAsk: () => Promise.resolve({ can: phone.can }),
    ask: () => new Promise((resolve) => phone.asks.push(resolve)),
  }),
}));

const words = auth.text.ageCheck;
const button = (name: string) => page.getByRole("button", { name });
const goOn = () => button(auth.text.signIn.continue);
const again = () => button(common.text.kit.tryAgain);
const notNow = () => button(auth.text.passkeyOffer.notNow);
const gate = () => document.querySelector<HTMLElement>("[data-age-gate]")?.dataset.ageGate;

let under: HTMLElement;
beforeEach(() => {
  onPhone();
  Object.assign(phone, { can: true, asks: [] });
  keepAgeMark(null);
  under = document.createElement("main");
  document.body.append(under);
  onTestFinished(() => {
    under.remove();
    keepAgeMark(null);
  });
});

/** Opens the gate: whether the app may open yet, and what a late stop did. */
const start = () => {
  const app = { open: false, reload: vi.fn() };
  void openAgeGate(app.reload).then(() => (app.open = true));
  return app;
};
/** The phone answers its newest question, or the one numbered. */
const say = async (said: object, at = phone.asks.length - 1) => {
  await expect.poll(() => phone.asks.length).toBeGreaterThan(Math.max(at, 0));
  phone.asks[at < 0 ? 0 : at]?.(said);
};
/** Ten seconds without an answer. */
const slowPhone = () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  onTestFinished(() => void vi.useRealTimers());
  return () => vi.advanceTimersByTime(10_000);
};

test("nothing is asked or drawn once settled, or where the phone has no question", async () => {
  keepAgeMark("open");
  await openAgeGate();
  keepAgeMark(null);
  phone.can = false;
  await openAgeGate();
  expect(gate()).toBeUndefined();
  expect(phone.asks).toHaveLength(0);
  expect(ageMark()).toBeNull();
});

test.each([
  ["13 or older", { lower: 13, upper: 15 }, "open"],
  ["a no", { declined: true }, "open"],
  ["an error", { failed: true }, null],
])("%s opens the app, and the page leaves nothing behind", async (_, said, mark) => {
  const app = start();
  await expect.element(goOn()).toBeVisible();
  expect(under.hasAttribute("inert")).toBe(true);
  expect(phone.asks).toHaveLength(0);
  const before = document.body.children.length;
  await userEvent.click(goOn());
  await expect.element(goOn()).toBeDisabled();
  expect(app.open).toBe(false);
  await say(said);
  await expect.poll(() => app.open).toBe(true);
  expect(ageMark()).toBe(mark);
  expect(gate()).toBeUndefined();
  expect(document.body.children.length).toBe(before - 1);
  expect(under.hasAttribute("inert")).toBe(false);
});

test("under 13 stops, through a no and an error, until the phone says 13 or older", async () => {
  const app = start();
  await userEvent.click(goOn());
  await say({ upper: 12 });
  await expect.element(page.getByRole("heading", { name: words.stopTitle })).toBeVisible();
  expect(ageMark()).toBe("stopped");
  // It isn't asked by itself right after the answer.
  expect(phone.asks).toHaveLength(1);
  await expect
    .element(page.getByRole("link", { name: words.deleteIt }))
    .toHaveAttribute("href", expect.stringMatching(/^http.*[^s]\/delete-account$/));
  for (const said of [{ declined: true }, { failed: true }, { upper: 12 }]) {
    const asked = phone.asks.length;
    await userEvent.click(again());
    await expect.poll(() => phone.asks.length).toBe(asked + 1);
    await say(said);
    await expect.element(again()).toBeEnabled();
    expect(gate()).toBe("stopped");
    expect(ageMark()).toBe("stopped");
  }
  expect(app.open).toBe(false);
  await userEvent.click(again());
  await expect.poll(() => phone.asks.length).toBe(5);
  await say({ lower: 13 });
  await expect.poll(() => app.open).toBe(true);
  expect(ageMark()).toBe("open");
});

test("opened while stopped, it asks by itself, never offers Not now, and only the newest ask counts", async () => {
  keepAgeMark("stopped");
  // Even where the phone has no question any more.
  phone.can = false;
  const wait = slowPhone();
  const app = start();
  await expect.poll(() => phone.asks.length).toBe(1);
  await expect.element(again()).toBeDisabled();
  wait();
  await expect.element(again()).toBeEnabled();
  expect(notNow().query()).toBeNull();
  await userEvent.click(again());
  await expect.poll(() => phone.asks.length).toBe(2);
  await say({ lower: 18 }, 0);
  await say({ upper: 12 }, 1);
  await expect.element(again()).toBeEnabled();
  expect(app.open).toBe(false);
  expect(ageMark()).toBe("stopped");
  // Corrected since, it opens (and leaves no page for the next test).
  await userEvent.click(again());
  await expect.poll(() => phone.asks.length).toBe(3);
  await say({ lower: 18 });
  await expect.poll(() => app.open).toBe(true);
});

test("Not now comes after ten seconds and lets the person in; a late answer under 13 still stops the app", async () => {
  const wait = slowPhone();
  const app = start();
  await userEvent.click(goOn());
  await expect.poll(() => phone.asks.length).toBe(1);
  expect(notNow().query()).toBeNull();
  wait();
  await userEvent.click(notNow());
  await expect.poll(() => app.open).toBe(true);
  expect(ageMark()).toBeNull();
  expect(app.reload).not.toHaveBeenCalled();
  await say({ upper: 12 });
  await expect.poll(() => app.reload.mock.calls.length).toBe(1);
  expect(ageMark()).toBe("stopped");
});

test("in Spanish, the stop page is Spanish and leads to the Spanish page on deleting an account", async () => {
  await applyLanguage("es");
  keepAgeMark("stopped");
  start();
  const t = serverText("es").getFixedT("es", "auth");
  await expect.element(page.getByRole("heading", { name: t("ageCheck.stopTitle") })).toBeVisible();
  expect(t("ageCheck.stopTitle")).not.toBe(words.stopTitle);
  await expect
    .element(page.getByRole("link", { name: t("ageCheck.deleteIt") }))
    .toHaveAttribute("href", expect.stringMatching(/\/es\/delete-account$/));
  // Lets the page go, so it doesn't stay for the next test.
  await say({ lower: 18 });
  await expect.poll(gate).toBeUndefined();
});

// Last: its root on the document stays, as the app's does.
test("the app, started on the whole document after the page, hears taps, forms and keys", async () => {
  const app = start();
  await userEvent.click(goOn());
  await say({ lower: 18 });
  await expect.poll(() => app.open).toBe(true);
  const listen = vi.spyOn(document, "addEventListener");
  onTestFinished(() => listen.mockRestore());
  // Attaches React's listeners as `hydrateRoot(document)` does; never rendered, so the test's page stays.
  createRoot(document);
  expect(listen.mock.calls.map(([type]) => type)).toEqual(
    expect.arrayContaining(["click", "submit", "keydown"]),
  );
});
