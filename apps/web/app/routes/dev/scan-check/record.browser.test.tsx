import type { ScanRecording } from "~/lib/scan/recording";

import { SCAN_LABELS } from "@caretook/data/scan-labels";
import { beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";
import { capture, onPhone } from "../../../../test/standInCapture";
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

// Record mode with a stand-in camera: what the person taps is what the recording says, and a printed code asks
// for no mark. The files themselves are the phone's.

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

test("records a scan with a mark, then another of a printed label", async () => {
  onPhone();
  await render(<Start Check={() => <p>the check</p>} />);
  await button("Record a bottle").click();
  await expect.poll(() => capture.running).toBe(true);
  // Before the reader has said anything there is nothing to save.
  await expect.element(button("Save")).toBeDisabled();
  capture.show(SCAN_LABELS[0]);
  await expect.element(button(/Name: Lisinopril/)).toBeVisible();
  await expect.element(button("Save")).toBeEnabled();
  await button(/Strength: 10 mg/).click();
  await button(/Prescriber name: nothing/).click();
  await button("Stop the camera").click();
  await button("Save").click();
  await expect.element(page.getByText(/Saved\. 1 on this phone/)).toBeVisible();
  const [first] = saved;
  expect(first?.states).toMatchObject({ name: "right", strength: "wrong", prescriberName: "missing" });
  expect(first?.frames.length).toBeGreaterThan(0);
  expect(first?.reads.length).toBeGreaterThan(0);
  expect(first?.frames[0]?.at).toBe(0);
  expect(first?.reading?.values.name).toBe("Lisinopril");
  expect(first).not.toHaveProperty("code");

  await button("Record another").click();
  await expect.poll(() => capture.running).toBe(true);
  capture.show(SCAN_LABELS[0], { kind: "code128", value: "CTK-01" });
  await expect.element(button("Save")).toBeVisible();
  await button("Save").click();
  await expect.element(page.getByText(/Saved\. 2 on this phone/)).toBeVisible();
  expect(saved[1]?.code).toBe("CTK-01");
  await button("Back").click();
  await expect.element(page.getByText("2 recordings on this phone.")).toBeVisible();
});
