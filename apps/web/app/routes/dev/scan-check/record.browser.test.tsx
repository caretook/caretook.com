import type { ScanLine } from "@caretook/data/domain";
import type { ScanRecording } from "~/lib/scan/recording";
import type { HeldPhoto } from "./recordSession";
import type * as SheetPhoneModule from "./sheet/sheetPhone";

import { SCAN_LABELS } from "@caretook/data/scan-labels";
import { FRONT, PLAIN } from "@caretook/data/scan-nutrition";
import { beforeEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { found } from "../../../../test/found";
import { scanClock } from "../../../../test/scanClock";
import { capture, onPhone } from "../../../../test/standInCapture";
import { scanCue } from "../../../../test/turnLabel";
import { replayTurn } from "~/lib/scan/replay";
import { playedFacts } from "./playedFacts";
import { checkTarget } from "./scanCheck";
import { Start } from "./start";

vi.mock("@capacitor/core", () => import("../../../../test/standInCapture"));
const saved: ScanRecording[] = [];
const photos: HeldPhoto[][] = [];
const files = { broken: false };
vi.mock("./recordFiles", () => ({
  saveRecording: (one: ScanRecording, held: readonly HeldPhoto[]) => {
    saved.push(structuredClone(one));
    photos.push([...held]);
    return Promise.resolve();
  },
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
  saved.length = photos.length = 0;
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
  await button("Record a scan").click();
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
  await button("Record a scan").click();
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

/** What the camera's photo is, and the rows read off it. */
const photographs = (lines: readonly ScanLine[]) => {
  const canvas = Object.assign(document.createElement("canvas"), { width: 40, height: 40 });
  canvas.getContext("2d")!.fillRect(0, 0, 40, 40);
  capture.photo = canvas.toDataURL("image/jpeg").split(",")[1]!;
  capture.still = { lines: [...lines], barcodes: [], pages: 1, pagesRead: 1 };
};
const rows = (lines: readonly ScanLine[]) => ({ lines: lines.map(({ text }) => ({ text })) });

test("records a food as Jot scans it: its panel's photo, its front, its check, and what was changed there", async () => {
  onPhone();
  // The camera never reads one row: only a photo is sure of the panel, which the scan takes as it stands whole and still.
  let side: Parameters<typeof capture.turn>[0] = rows(
    PLAIN.filter(({ text }) => !text.startsWith("Potassium")),
  );
  scanClock().eachRead((read) => void capture.turn(side, read));
  photographs(PLAIN);
  await opens();
  await button("Start").click();
  // As in Jot: no words to paste.
  await expect.element(button("Paste text")).not.toBeInTheDocument();
  await expect.poll(scanCue).toBe("front");
  side = { lines: FRONT.map(({ text, box }) => ({ text, height: box!.height * 200 })) };
  await expect.poll(scanCue).toBe("enough");
  await button("Done").click();
  const asked = () => document.querySelector<HTMLElement>("[data-scan-ask]")?.dataset.scanAsk;
  await expect.poll(asked).toBe("name");
  // Its guesses come with the list of foods, a moment after the check opens.
  await userEvent.click(
    await found(() => document.querySelector('[data-scan-ask="name"] [data-scan-other]')),
  );
  await userEvent.fill(
    await found(() => document.querySelector('[data-scan-ask="name"] input')),
    "Made-up crunch",
  );
  await userEvent.keyboard("{Enter}");
  await expect.poll(asked).toBe("had");
  await userEvent.click(
    await found(() => document.querySelector('[data-scan-ask="had"] [data-scan-answer="1"]')),
  );
  await userEvent.click(await found(() => document.querySelector("[data-scan-save]")));
  await expect.element(page.getByText("As the app · 1 photo")).toBeVisible();
  // Typed in the check, so it is marked already; how much they had is no fact of the package.
  await expect.element(button(/^Name: .*(WRONG|MISSING)/)).toHaveAttribute("aria-pressed", "true");
  await expect.element(button(/^Calories[^:]*: 230$/)).toBeVisible();
  await button(/^Protein: 3.5/).click();
  await button("Save").click();
  await expect.element(page.getByText("Saved. 1 on this phone.")).toBeVisible();
  const [first] = saved;
  expect(first).toMatchObject({ of: "nutritionLabel", mode: "app", header: { ownFoods: "none" } });
  expect(first?.states).toMatchObject({ calories: "right", protein: "wrong", totalFat: "right" });
  expect(first?.states).not.toHaveProperty("had");
  // How long its photo took, moment by moment.
  const moments = first?.events?.flatMap(({ what, moment }) => (what === "panel" ? [moment] : []));
  expect([...new Set(moments)].slice(0, 4)).toEqual(["known", "whole", "still", "asked"]);
  expect(first?.reading?.values).toMatchObject({ calories: "230", sodium: "1160 mg" });
  expect(whats(first)).toEqual(expect.arrayContaining(["photo", "check", "corrected", "left"]));
  const check = first?.events?.find(({ what }) => what === "check");
  expect(check).toMatchObject({ kind: "nutritionLabel", values: { calories: "230" } });
  expect(check?.asked).toContain("had");
  const [photo] = photos[0]!;
  expect(photo?.picture.type).toBe("image/jpeg");
  expect(photo?.seen).toMatchObject({ live: true, taken: true, told: { width: 4032 } });
  expect(photo?.seen.lit).not.toBeNull();
  const used = first?.events?.filter(({ what }) => what === "use") ?? [];
  expect(used.at(-1)).toMatchObject({ n: 1, as: "joined" });
  expect(photo?.seen.text?.lines.map(({ text }) => text)).toContain("Potassium 235mg 6%");
  // Played again to its check, photo and all: what was typed or marked there is wrong, and the rest found.
  const kept = { file: "", bytes: 1, sha256: "" };
  const { facts } = playedFacts(
    { ...first!, photos: photos[0]!.map(({ seen }) => ({ ...seen, ...kept })) },
    { live: checkTarget(first!.day) },
  );
  const not = Object.entries(facts).filter(([, { verdict }]) => verdict !== "found");
  expect(Object.fromEntries(not.map(([key, { verdict }]) => [key, verdict]))).toEqual({
    name: "wrong",
    protein: "wrong",
  });
  expect(facts.potassium?.verdict).toBe("found");
});

test("a photo is kept as its own, apart from what the camera saw, with no Done in a free record", async () => {
  onPhone();
  photographs(LABEL.lines);
  await opens();
  const shoot = async () => {
    await expect.poll(() => capture.running).toBe(true);
    capture.show({ lines: [{ text: "QTY: 90" }] });
    await button("Take Photo").click();
    await expect.element(page.getByText("Lisinopril").first()).toBeVisible();
  };
  await page.getByRole("switch", { name: /Free record/ }).click();
  await button("Start").click();
  await shoot();
  await expect.element(button("Done")).not.toBeInTheDocument();
  await button("Cancel").click();
  await button("Save").click();
  await expect.element(page.getByText("Saved. 1 on this phone.")).toBeVisible();
  const [one] = saved;
  expect(one?.of).toBe("medicationLabel");
  expect(one?.reading?.values.name).toBe("Lisinopril");
  expect(photos[0]).toHaveLength(1);
  expect(JSON.stringify(one)).toContain("QTY: 90");
});
