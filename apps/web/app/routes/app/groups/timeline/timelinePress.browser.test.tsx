import { test, vi } from "vitest";
import { cdp } from "vitest/browser";
import { fx } from "../../../../../test/fixtures";
import { found, waitUntil } from "../../../../../test/found";
import { frames, minutesAgo, openTimeline, rowWith, SAM } from "./timelineWorld";

const devtools = () => cdp() as unknown as { send: (method: string, params: object) => Promise<unknown> };

const SYMPTOM = "Dizzy when standing";
const ARRIVING = "Walked to the mailbox.";

// The browser makes a click only when the press and its release are over the same element, so this
// takes real presses: a synthetic click never misses.
test("a row coming in above while a finger is down on a row's ⋯ doesn't lose the tap (B-3319)", async () => {
  const device = await openTimeline();
  await device.settle();
  const actions = await found(() =>
    rowWith(SYMPTOM)?.querySelector<HTMLButtonElement>("[data-entry-actions]"),
  );
  actions.scrollIntoView({ block: "center" });
  await frames(2);

  // DevTools takes points of the whole page; the test is in a frame of it.
  const frame = window.frameElement?.getBoundingClientRect();
  const scale = frame ? frame.width / window.innerWidth : 1;
  const box = actions.getBoundingClientRect();
  const point = {
    x: (frame?.left ?? 0) + (box.left + box.width / 2) * scale,
    y: (frame?.top ?? 0) + (box.top + box.height / 2) * scale,
  };
  const mouse = (type: string) =>
    devtools().send("Input.dispatchMouseEvent", { type, button: "left", clickCount: 1, ...point });

  const arriving = fx.note({
    occurredAt: minutesAgo(1),
    createdBy: SAM.id,
    text: ARRIVING,
  });
  // A quick tap however slow the machine: the hold's clock stands still while the button is down.
  const clock = vi.spyOn(performance, "now").mockReturnValue(performance.now());
  await mouse("mousePressed");
  await device.sync([arriving]);
  await frames(6);
  clock.mockRestore();
  await mouse("mouseReleased");

  await waitUntil(() => document.querySelector("[role=menu]"), "the row's menu");
  // Held only for the press.
  await waitUntil(() => rowWith(ARRIVING), "the new row");
});
