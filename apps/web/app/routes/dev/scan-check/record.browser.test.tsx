import type { ScanRecording } from "~/lib/scan/recording";

import { SCAN_LABELS } from "@caretook/data/scan-labels";
import { beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";
import { scanClock } from "../../../../test/scanClock";
import { capture, onPhone } from "../../../../test/standInCapture";
import { scanCue } from "../../../../test/turnLabel";
import { replayTurn } from "~/lib/scan/replay";
import { checkTarget } from "./scanCheck";
import { Start } from "./start";

vi.mock("@capacitor/core", () => import("../../../../test/standInCapture"));
const saved: ScanRecording[] = [];
const files = { broken: false };
vi.mock("./recordFiles", () => ({
  saveRecording: (one: ScanRecording) => Promise.resolve(void saved.push(structuredClone(one))),
  countRecordings: () => Promise.resolve(saved.length),
  forgetPulled: () =>
    files.broken ? Promise.reject(new Error("the folder can't be read")) : Promise.resolve(0),
}));

// Record mode with a stand-in camera: the app's own scanner and check, what they did and what the person tapped as
// the recording says it. The files themselves are the phone's.

const button = (name: string | RegExp) => page.getByRole("button", { name });
beforeEach(() => {
  capture.reset();
  saved.length = 0;
  files.broken = false;
});

test("says so when the phone's recordings can't be read or cleared, and counts none", async () => {
  onPhone();
  files.broken = true;
  await render(<Start Check={() => <p>the check</p>} />);
  await expect.element(page.getByRole("alert").getByText(/some may still be here/)).toBeVisible();
  await expect.element(page.getByRole("status")).not.toBeInTheDocument();
});

const LABEL = SCAN_LABELS[0]!;
/** The label turned in the hand, another look at each read. */
const turning = () => {
  const clock = scanClock();
  const cues = new Set<string>();
  clock.eachRead((read) => {
    cues.add(scanCue() ?? "");
    capture.turn(LABEL, read);
  });
  return { ...clock, cues };
};
const opens = async () => {
  await render(<Start Check={() => <p>the check</p>} />);
  await button("Record a bottle").click();
};
const whats = (one?: ScanRecording) => (one?.events ?? []).map(({ what }) => what);

test("records a scan as the app has it, on through its check, with what was changed there marked", async () => {
  onPhone();
  turning();
  await opens();
  await expect.element(page.getByRole("switch", { name: /Free record/ })).not.toBeChecked();
  await button("Start").click();
  await expect.poll(() => capture.running).toBe(true);
  await expect.poll(scanCue).toMatch(/enough|ready/);
  await button("Done").click();
  // The app's own check: what is changed there needs no second word on the save screen.
  await button("Edit Strength, 10 mg").click();
  await page.getByRole("textbox", { name: "Strength" }).fill("20 mg");
  await button("Add medication").click();
  await expect.element(page.getByText("As the app")).toBeVisible();
  await expect.element(button(/Strength: 10 mg/)).toHaveAttribute("aria-pressed", "true");
  await button(/Quantity: 30/).click();
  await button("Save").click();
  await expect.element(page.getByText("Saved. 1 on this phone.")).toBeVisible();
  const [first] = saved;
  expect(first?.mode).toBe("app");
  expect(first?.states).toMatchObject({ name: "right", strength: "wrong", quantity: "wrong" });
  expect(first?.reading?.values.name).toBe("Lisinopril");
  expect(first?.frames[0]?.at).toBe(0);
  expect(first).not.toHaveProperty("code");
  expect(first?.header).toMatchObject({ contacts: "none" });
  expect(whats(first)).toEqual(
    expect.arrayContaining([
      "camera",
      "light",
      "lit",
      "names",
      "says",
      "over",
      "tap",
      "done",
      "check",
      "left",
    ]),
  );
  const changes = first?.events?.filter(({ what }) => what === "corrected") ?? [];
  expect(changes[0]).toMatchObject({ field: "strength", before: "10 mg" });
  expect(changes.at(-1)).toMatchObject({ field: "strength", after: "20 mg" });
  // Played again it stops as it did on the phone, over the same fields.
  const again = replayTurn(first!, checkTarget(first!.day, { contacts: [] }));
  expect(again.decided?.why).toBe(first?.events?.find(({ what }) => what === "over")?.why);
});

test("a free record goes on past the turn's end with no Done, and Cancel ends it", async () => {
  onPhone();
  const { passes, cues } = turning();
  await opens();
  await page.getByRole("switch", { name: /Free record/ }).click();
  await button("Start").click();
  await expect.poll(() => capture.running).toBe(true);
  // Past the longest a turn may take (six seconds, turn.ts).
  await passes(7000);
  expect([...cues].filter((cue) => cue && cue !== "turn")).toEqual([]);
  await expect.element(page.getByText("Lisinopril").first()).toBeVisible();
  await expect.element(button("Done")).not.toBeInTheDocument();
  await button("Cancel").click();
  await expect.element(page.getByText("Free record")).toBeVisible();
  await button("Save").click();
  await expect.element(page.getByText("Saved. 1 on this phone.")).toBeVisible();
  // The switch stays as it was set, and the next may be another.
  await expect.element(button("Record another")).toBeVisible();
  await button("Back").click();
  await button("Record a bottle").click();
  await expect.element(page.getByRole("switch", { name: /Free record/ })).toBeChecked();
  expect(saved[0]?.mode).toBe("free");
  expect(saved[0]?.goneOn?.length).toBeGreaterThan(0);
  expect(whats(saved[0])).not.toContain("over");
});

test("a printed label's code asks for no mark, and a scan of nothing is not offered to be saved", async () => {
  onPhone();
  await opens();
  await button("Start").click();
  await expect.poll(() => capture.running).toBe(true);
  await button("Cancel").click();
  await button("Start").click();
  await expect.poll(() => capture.running).toBe(true);
  capture.show(LABEL, { kind: "code128", value: "CTK-01" });
  await button("Cancel").click();
  await expect.element(page.getByText(/its code says what is right/)).toBeVisible();
  await button("Save").click();
  await expect.element(page.getByText("Saved. 1 on this phone.")).toBeVisible();
  expect(saved[0]?.code).toBe("CTK-01");
});
