import type { PaperAnswers } from "./paperSummaryRun";

import { beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";
import { papersLine, WAITING } from "./paperSummaryRun";
import { PaperSummaryRead, runPapers, STILL_READING } from "./paperSummaryRead";

// The "Keep reading" switch with a stand-in for the phone's plugins: it holds the screen on and the one read
// until it is off or its screen is left. The waiting's own rules are paperSummaryRun.test.ts's.

const phone = {
  awake: false,
  ready: "ready",
  kept: {} as Record<string, string>,
  /** What letting the screen sleep waits for. */
  asleep: Promise.resolve(),
};
vi.mock("@capacitor/core", async (original) => ({
  ...(await original<object>()),
  registerPlugin: (name: string) =>
    name === "DisplaySets"
      ? {
          awake: async ({ on }: { on: boolean }) => {
            if (!on) await phone.asleep;
            phone.awake = on;
          },
        }
      : {
          papers: () =>
            Promise.resolve({
              papers: ["v-01"],
              kept: { ...phone.kept },
              asks: { mark: "try-1", asks: [{ name: "summary", instruction: "Summarize." }] },
              ready: phone.ready,
              phone: { model: "iPhone0,0", system: "26.0" },
            }),
          paper: () => Promise.resolve({ text: "A made-up paper." }),
          ask: () => Promise.resolve({ text: "said" }),
          keep: ({ id, said }: { id: string; said: PaperAnswers }) =>
            Promise.resolve({ ok: !!(phone.kept[id] = said.asks) }),
        },
}));

const keep = () => page.getByRole("switch", { name: "Keep reading" });
const once = () => runPapers({ say: () => undefined, left: () => false });
beforeEach(
  () => void Object.assign(phone, { awake: false, ready: "ready", kept: {}, asleep: Promise.resolve() }),
);

test("keeps the screen on and other reads out while it waits, until it is switched off", async () => {
  await render(<PaperSummaryRead />);
  await keep().click();
  await expect.element(page.getByText(WAITING, { exact: false })).toBeVisible();
  expect(phone.kept).toEqual({ "v-01": "try-1" });
  expect(phone.awake).toBe(true);
  expect(await once()).toBe(STILL_READING);
  expect(phone.awake).toBe(true);

  await keep().click();
  await expect.element(page.getByRole("button")).toBeEnabled();
  expect(phone.awake).toBe(false);
  expect(await once()).not.toBe(STILL_READING);
});

test("stops when its screen is left", async () => {
  const { unmount } = await render(<PaperSummaryRead />);
  await keep().click();
  await expect.element(page.getByText(WAITING, { exact: false })).toBeVisible();
  await unmount();
  await expect.poll(() => phone.awake).toBe(false);
});

test("reads on when it is switched on again while its last read is still ending", async () => {
  await render(<PaperSummaryRead />);
  await keep().click();
  await expect.element(page.getByText(WAITING, { exact: false })).toBeVisible();
  let sleep = () => {};
  phone.asleep = new Promise((resolve) => (sleep = resolve));
  await keep().click();
  await expect.element(keep()).not.toBeChecked();
  await keep().click();
  phone.kept = {};
  sleep();
  // The new read finds the paper unanswered again, and answers it.
  await expect.poll(() => phone.kept).toEqual({ "v-01": "try-1" });
  await expect.element(page.getByText(WAITING, { exact: false })).toBeVisible();
  await expect.element(keep()).toBeChecked();
});

test("goes off by itself when the phone's model can't be asked", async () => {
  phone.ready = "modelOff";
  await render(<PaperSummaryRead />);
  await keep().click();
  await expect.element(page.getByRole("status")).toHaveTextContent(papersLine({ failed: "modelOff" }));
  await expect.element(keep()).not.toBeChecked();
});
