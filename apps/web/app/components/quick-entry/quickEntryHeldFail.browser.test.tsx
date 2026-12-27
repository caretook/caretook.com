import { SCAN_LABELS } from "@caretook/data/scan-labels";
import { beforeEach, expect, onTestFinished, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { dropWaitingScans, scansNow } from "~/lib/scan/waitingScans";
import { LIST, MEDICATION_ROUTES, world } from "~/routes/app/groups/medications/medicationWorld";
import { renderWithDevice } from "../../../test/device";
import { realMotion } from "../../../test/motion";
import { pasteText } from "../../../test/pasteText";

// Jot's lines are a part of their own, fetched once it holds something: here they fail to load when the test says.
const part = vi.hoisted(() => ({ asked: false, fail: () => {} }));
vi.mock("./heldChunk", () => ({
  lines: () =>
    new Promise((_, no) => {
      part.asked = true;
      part.fail = () => no(new Error("no connection"));
    }),
}));

const TEXT = SCAN_LABELS.find((one) => one.id === "A")!
  .lines.map(({ text }) => text)
  .join("\n");
const sheet = () => page.getByRole("dialog", { name: "Jot" });
const box = () => sheet().getByRole("textbox", { name: "What happened?" });
const waiting = () => scansNow().map(({ given }) => (given && "text" in given ? given.text : null));

beforeEach(async () => {
  part.asked = false;
  onTestFinished(dropWaitingScans);
  await renderWithDevice({
    route: MEDICATION_ROUTES,
    url: LIST,
    frame: true,
    role: "caretaker",
    fixtures: [world()],
  });
  await userEvent.click(page.getByRole("button", { name: "Jot", exact: true }));
  await expect.element(box()).toBeVisible();
  await pasteText(TEXT, box().element());
  await expect.poll(waiting).toEqual([TEXT]);
  await expect.poll(() => part.asked).toBe(true);
});

test("pasted words whose lines can't load go back in the box", async () => {
  part.fail();
  await expect.element(box()).toHaveValue(TEXT);
  expect(waiting()).toEqual([]);
});

test("pasted words whose lines fail while Jot is closing wait for its next open (B-4133)", async () => {
  // The fade is the moment in question: the real 150 ms.
  realMotion();
  let failed = false;
  const closing = new MutationObserver(() => {
    if (failed || !document.querySelector("[data-closing]")) return;
    failed = true;
    part.fail();
  });
  closing.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["data-closing"] });
  onTestFinished(() => closing.disconnect());
  // A person's own close: that is the one that fades.
  await userEvent.click(sheet().getByRole("button", { name: "Close", exact: true }));
  await expect.element(sheet()).not.toBeInTheDocument();
  expect(failed).toBe(true);
  expect(waiting()).toEqual([TEXT]);
});
