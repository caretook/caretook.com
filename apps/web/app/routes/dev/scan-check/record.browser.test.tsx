import type { ScanRecording } from "~/lib/scan/recording";
import type * as SheetPhoneModule from "./sheet/sheetPhone";

import { SCAN_LABELS } from "@caretook/data/scan-labels";
import { beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";
import { pasteText } from "../../../../test/pasteText";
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

vi.mock("./sheet/sheetPhone", async (original) => ({
  ...(await original<typeof SheetPhoneModule>()),
  countSheets: () => (files.broken ? Promise.reject(new Error("list")) : Promise.resolve(0)),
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
  for (const what of [/recordings, so some may still be here/, /sheet scans, so some may still be here/])
    await expect.element(page.getByRole("alert").getByText(what)).toBeVisible();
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
  // As it is installed: a native build that names no environment counts as production, where scanning is off.
  vi.stubEnv("APP_ENV", "production");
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
  await button("Prescriber: nothing").click();
  await button("Save").click();
  await expect.element(page.getByText("Saved. 1 on this phone.")).toBeVisible();
  const [first] = saved;
  expect(first?.mode).toBe("app");
  expect(first?.states).toMatchObject({
    name: "right",
    strength: "wrong",
    quantity: "wrong",
    prescriberName: "missing",
  });
  expect(first?.reading?.values.name).toBe("Lisinopril");
  expect(first?.frames[0]?.at).toBe(0);
  expect(first).not.toHaveProperty("code");
  // What the scanner was made with: the long lists came as it was, or since.
  expect(first?.names?.[0]).toMatchObject({ at: 0 });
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
  // The word that stood in the band at the tap, not what the wait after it left there.
  expect(first?.events?.find(({ what }) => what === "done")?.cue).toMatch(/enough|ready/);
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
  const weighed = { seen: -0.5, darkBelow: 3.5, on: true };
  capture.weighs(weighed);
  // Turned off and on by hand: each answer of the phone is kept, as what it does by itself is.
  const light = document.querySelector<HTMLElement>("[data-scan-light]")!;
  for (const on of [false, true]) {
    await expect.poll(() => light.getAttribute("aria-pressed")).toBe(String(!on));
    light.click();
    await expect.poll(() => light.getAttribute("aria-pressed")).toBe(String(on));
  }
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
  expect(saved[0]?.events?.find(({ what }) => what === "weighed")).toMatchObject(weighed);
  const lit = saved[0]?.events?.filter(({ what }) => what === "lit").map(({ on }) => on);
  expect(lit).toEqual([true, false, true]);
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
  await button("Record another").click();
  await expect.poll(() => capture.running).toBe(true);
  capture.show(LABEL);
  await button("Cancel").click();
  await button("Save").click();
  await expect.element(page.getByText("Saved. 2 on this phone.")).toBeVisible();
  await button("Back").click();
  await expect.element(page.getByText("2 recordings on this phone.")).toBeVisible();
  expect(saved.map(({ code }) => code)).toEqual(["CTK-01", undefined]);
});

test("pasted words are kept as their own, apart from what the camera saw, with no Done in a free record", async () => {
  onPhone();
  await opens();
  const paste = async () => {
    await expect.poll(() => capture.running).toBe(true);
    capture.show({ lines: [{ text: "QTY: 90" }] });
    await button("Paste text").click();
    await pasteText(LABEL.lines.map(({ text }) => text).join("\n"));
    await expect.element(page.getByText("Lisinopril").first()).toBeVisible();
  };
  await button("Start").click();
  await paste();
  await button("Done").click();
  await button("Cancel").click();
  await button("Save").click();
  await page.getByRole("switch", { name: /Free record/ }).click();
  await button("Record another").click();
  await paste();
  await expect.element(button("Done")).not.toBeInTheDocument();
  await button("Cancel").click();
  await button("Save").click();
  await expect.element(page.getByText("Saved. 2 on this phone.")).toBeVisible();
  for (const one of saved) {
    expect(one.still?.photo).toBe(false);
    expect(one.frames).toEqual([]);
    expect(one.before?.[0]?.frames[0]?.text.lines[0]?.text).toBe("QTY: 90");
    expect(one.reading?.values.name).toBe("Lisinopril");
  }
});
