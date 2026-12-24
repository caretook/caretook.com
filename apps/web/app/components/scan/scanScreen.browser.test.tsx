import type { ScanTarget } from "@caretook/data/domain";

import { SCAN_LABELS } from "@caretook/data/scan-labels";
import { beforeEach, describe, expect, onTestFinished, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { capture, onPhone, textOf } from "../../../test/standInCapture";
import { ScanScreen } from "./ScanScreen";

vi.mock("@capacitor/core", () => import("../../../test/standInCapture"));

// The scan's screen with a made-up target of two fields (it knows no form), and
// a stand-in camera (`capture`).

const LABEL = SCAN_LABELS[0]!;
type Key = "rx" | "count";
const TARGET: ScanTarget<Key, Partial<Record<Key, string>>> = {
  fields: [
    { key: "rx", hint: "The number after Rx" },
    { key: "count", hint: "The number after QTY" },
  ],
  rows: "one",
  read({ lines }) {
    const said = lines.map((line) => line.text).join("\n");
    const values: Partial<Record<Key, string>> = {};
    const [rx, count] = [/Rx# (\d+)/.exec(said)?.[1], /QTY: (\d+)/.exec(said)?.[1]];
    if (rx) values.rx = rx;
    if (count) values.count = count;
    return { values, unsure: [] };
  },
  toDraft: ({ values }) => values,
};

const open = async (platform: "ios" | "android" = "ios", target = TARGET) => {
  onPhone(platform);
  const onDone = vi.fn();
  const onCancel = vi.fn();
  await render(
    <ScanScreen
      target={target}
      words={{ title: "Scan it", how: "Hold it still.", label: (key) => (key === "rx" ? "Number" : "Count") }}
      onDone={onDone}
      onCancel={onCancel}
    />,
  );
  return { onDone, onCancel };
};
const ticked = () => [...document.querySelectorAll('[data-scan-field="read"]')].map((row) => row.textContent);
const alert = () => document.querySelector('[role="alert"]')?.textContent;
const button = (name: string) => page.getByRole("button", { name });
const pick = (file: File) => {
  const input = document.querySelector<HTMLInputElement>("[data-scan-file]")!;
  const files = new DataTransfer();
  files.items.add(file);
  input.files = files.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
};
const photo = async () => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 40;
  canvas.getContext("2d")!.fillRect(0, 0, 40, 40);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  return new File([blob!], "photo.png", { type: "image/png" });
};
const pdf = () => new File(["%PDF-1.4\n%%EOF"], "sheet.pdf", { type: "application/pdf" });
const forgetNotice = () => localStorage.removeItem("caretook.readerNotice");
beforeEach(() => {
  capture.reset();
  forgetNotice();
  onTestFinished(forgetNotice);
});

describe("the camera", () => {
  test("shows its fields and its line at once, ticks what it reads, and Done hands over only that", async () => {
    const { onDone } = await open();
    await expect.element(page.getByText("Hold it still.")).toBeVisible();
    await expect.element(page.getByText("Number")).toBeVisible();
    expect(ticked()).toEqual([]);
    await expect.element(page.getByRole("status")).toHaveTextContent("Looking for words…");

    capture.show({ lines: LABEL.lines.filter((line) => !line.text.startsWith("QTY")) });
    await expect.poll(ticked).toEqual(["Number: read6104427"]);
    expect(document.querySelectorAll("[data-scan-line]").length).toBe(LABEL.lines.length - 1);
    await expect.element(page.getByRole("status")).toHaveTextContent("1 field read");
    await button("Done").click();
    await expect.poll(() => onDone.mock.calls).toEqual([[{ rx: "6104427" }]]);
    // The phone's model was asked only for what was still empty.
    expect(capture.asked.flat().map((field) => field.key)).toEqual(["count"]);
  });

  // The camera shows behind the page where it is told at its start: told before the screen is open, it has no
  // place, and the first scan after the app starts showed nothing (the user, 2026-12-23).
  test("starts where the screen shows it, never before the screen is open", async () => {
    await open();
    await expect.poll(() => capture.running).toBe(true);
    const shown = document.querySelector("[data-scan-screen] > div > div")!.getBoundingClientRect();
    expect(shown.height).toBeGreaterThan(100);
    expect(capture.windows[0]).toEqual({ x: shown.x, y: shown.y, width: shown.width, height: shown.height });
  });

  test("Start over forgets, and Cancel hands over nothing", async () => {
    const { onDone, onCancel } = await open();
    await expect.poll(() => capture.running).toBe(true);
    capture.show(LABEL);
    await expect.poll(() => ticked().length).toBe(2);
    capture.show();
    await button("Start over").click();
    await expect.poll(ticked).toEqual([]);
    await button("Cancel").click();
    expect(onCancel).toHaveBeenCalledOnce();
    expect(onDone).not.toHaveBeenCalled();
  });

  test("leaving the app ends it and forgets what was read", async () => {
    await open();
    await expect.poll(() => capture.running).toBe(true);
    capture.show(LABEL);
    await expect.poll(() => ticked().length).toBe(2);
    capture.end("left");
    await expect.element(page.getByText(/^The scan stopped when you left the app/)).toBeVisible();
    expect(ticked()).toEqual([]);
    await button("Start over").click();
    await expect.poll(() => capture.starts).toBe(2);
  });

  test("a refused camera says so, with the way to the phone's settings", async () => {
    capture.refuses = "cameraDenied";
    await open();
    await expect.poll(alert).toContain("Caretook can't use the camera.");
    await button("Open settings").click();
    expect(capture.settingsOpened).toBe(1);
  });

  test("Start over asks for the camera again after it failed to start", async () => {
    capture.refuses = "cameraDenied";
    await open();
    await expect.poll(alert).toContain("Caretook can't use the camera.");
    // Allowed in the phone's settings meanwhile.
    capture.refuses = null;
    await button("Start over").click();
    await expect.poll(() => capture.running).toBe(true);
    expect(capture.starts).toBe(2);
  });

  test("Done while the readings differ keeps the field's first value: the model isn't asked for it", async () => {
    let reads = 0;
    const { onDone } = await open("ios", {
      ...TARGET,
      read: () => ({ values: { rx: reads++ % 2 ? "6104427" : "6104421" }, unsure: [] }),
    });
    capture.sort = () => Promise.resolve({ values: { rx: "6104427", count: "30" } });
    await expect.poll(() => capture.running).toBe(true);
    capture.show(LABEL);
    await expect.poll(() => reads).toBeGreaterThan(2);
    await button("Done").click();
    await expect.poll(() => onDone.mock.calls).toEqual([[{ count: "30", rx: "6104421" }]]);
    expect(capture.asked.flat().map(({ key }) => key)).toEqual(["count"]);
  });

  test("ten read fields fit without scrolling on a short phone, and the camera keeps room for a label", async () => {
    await page.viewport(375, 667);
    onPhone("ios");
    const keys = Array.from({ length: 10 }, (_, i) => `f${i}`);
    const values = Object.fromEntries(
      keys.map((key) => [key, "Take 1 tablet by mouth twice daily with food"]),
    );
    await render(
      <ScanScreen
        target={{
          fields: keys.map((key) => ({ key, hint: "" })),
          rows: "one",
          read: () => ({ values, unsure: [] }),
          toDraft: () => ({}),
        }}
        words={{ title: "Scan it", how: "Hold it still.", label: (key) => key }}
        onDone={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    await expect.poll(() => capture.running).toBe(true);
    capture.show(LABEL);
    await expect.poll(() => ticked().length).toBe(10);
    const list = document.querySelector("[data-scan-fields]")!.parentElement!;
    expect(list.scrollHeight).toBeLessThanOrEqual(list.clientHeight);
    const camera = document.querySelector("[data-scan-line]")!.parentElement!;
    expect(camera.clientHeight).toBeGreaterThanOrEqual(200);
  });

  test("a slow model leaves the rest as read, and Escape cancels only the scan", async () => {
    const { onDone, onCancel } = await open();
    await expect.poll(() => capture.running).toBe(true);
    capture.show({ lines: LABEL.lines.slice(0, 4) });
    await expect.poll(() => ticked().length).toBe(1);
    let late = (_: { failed: string }) => {};
    capture.sort = () => new Promise((resolve) => (late = resolve));
    await button("Done").click();
    await expect.element(page.getByRole("status")).toHaveTextContent("Filling in the form…");
    late({ failed: "timeout" });
    await expect.poll(() => onDone.mock.calls).toEqual([[{ rx: "6104427" }]]);
    await userEvent.keyboard("{Escape}");
    expect(onCancel).toHaveBeenCalledOnce();
  });
});

describe("a photo or a PDF", () => {
  test("fills the same fields as the camera", async () => {
    const { onDone } = await open();
    capture.still = { ...textOf(LABEL), pages: 1, pagesRead: 1 };
    pick(await photo());
    await expect.poll(() => ticked().length).toBe(2);
    expect(capture.read).toEqual(["picture"]);
    // The camera rests meanwhile.
    expect(capture.running).toBe(false);
    await button("Done").click();
    await expect.poll(() => onDone.mock.calls).toEqual([[{ rx: "6104427", count: "30" }]]);
  });

  test("says how much of a long PDF it read, and what it couldn't", async () => {
    await open();
    capture.still = { ...textOf(LABEL), pages: 6, pagesRead: 5 };
    pick(pdf());
    await expect.element(page.getByRole("status")).toHaveTextContent("Read the first 5 of 6 pages.");
    expect(ticked().length).toBe(2);

    capture.still = { ...textOf(), pages: 1, pagesRead: 1 };
    pick(pdf());
    await expect.poll(alert).toContain("No words found in that file.");
    expect(ticked()).toEqual([]);

    pick(new File(["hello"], "notes.txt", { type: "text/plain" }));
    await expect.poll(alert).toContain("Only photos");
    await button("Use the camera").click();
    await expect.poll(() => capture.running).toBe(true);
  });
});

describe("what Google's reader sends", () => {
  test("is told once on Android, before anything starts", async () => {
    await open("android");
    await expect.element(page.getByRole("heading", { name: "Your phone reads the label." })).toBeVisible();
    expect(capture.starts).toBe(0);
    await button("Start scanning").click();
    await expect.poll(() => capture.starts).toBe(1);

    await open("android");
    await expect.poll(() => capture.starts).toBe(2);
  });

  test("isn't on an iPhone, whose reader is its own", async () => {
    await open();
    await expect.poll(() => capture.starts).toBe(1);
    expect(document.body.textContent).not.toContain("Google");
  });
});
