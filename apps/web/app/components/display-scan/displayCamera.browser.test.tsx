import type { DisplayKind } from "@caretook/data/domain";

import { beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";
import { capture, onPhone } from "../../../test/standInCapture";
import { DisplayCamera } from "./DisplayCamera";

vi.mock("@capacitor/core", () => import("../../../test/standInCapture"));

// The camera for a device's screen, with a stand-in camera whose still is a drawn picture: the photo handed on
// is the part the outline held, the chips say which reading it is, and a camera that can't run is no dead end.

const STILL = { width: 600, height: 800 };
/** A drawn still, as the phone's camera gives one (a JPEG in base64). */
const still = () => {
  const canvas = document.createElement("canvas");
  Object.assign(canvas, STILL);
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#654";
  context.fillRect(0, 0, STILL.width, STILL.height);
  return canvas.toDataURL("image/jpeg").replace(/^[^,]*,/, "");
};
const KINDS: readonly DisplayKind[] = ["cuff", "oximeter", "thermometer", "scale"];
const button = (name: string | RegExp) => page.getByRole("button", { name });
const outline = () => document.querySelector<HTMLElement>("[data-display-outline]");
const sizeOf = async (picture: Blob) => {
  const image = await createImageBitmap(picture);
  const size = { width: image.width, height: image.height };
  image.close();
  return size;
};

beforeEach(() => {
  capture.reset();
  capture.photo = still();
});

test("the place says the device: its outline, no chips, and the photo handed on is the outline's part", async () => {
  onPhone();
  const onPhoto = vi.fn<(picture: Blob, kind: DisplayKind | undefined) => void>();
  await render(<DisplayCamera known="oximeter" kinds={KINDS} onPhoto={onPhoto} onCancel={() => {}} />);
  await expect.element(button("Take a photo")).toBeEnabled();
  await expect.poll(() => outline()?.dataset.displayOutline).toBe("oximeter");
  expect(document.querySelectorAll("[aria-pressed]")).toHaveLength(0);
  await button("Take a photo").click();
  await expect.poll(() => onPhoto.mock.calls.length).toBe(1);
  const [picture, kind] = onPhoto.mock.calls[0]!;
  expect(kind).toBe("oximeter");
  const cut = await sizeOf(picture);
  // An oximeter's outline is wide and low: so is the cut, and it is a part of the still, not all of it.
  expect(cut.width).toBeGreaterThan(cut.height);
  expect(cut.width * cut.height).toBeLessThan(STILL.width * STILL.height);
});

test("with no device said a chip says it: the outline takes its shape and the photo carries the kind", async () => {
  onPhone();
  const onPhoto = vi.fn<(picture: Blob, kind: DisplayKind | undefined) => void>();
  await render(<DisplayCamera kinds={KINDS} onPhoto={onPhoto} onCancel={() => {}} />);
  await expect.element(button("Take a photo")).toBeEnabled();
  await expect.poll(() => outline()?.dataset.displayOutline).toBe("");
  // Untapped, the reader is left to tell.
  await button("Take a photo").click();
  await expect.poll(() => onPhoto.mock.calls.length).toBe(1);
  const [, untold] = onPhoto.mock.calls[0]!;
  expect(untold).toBeUndefined();
  await button("Blood pressure").click();
  await expect.element(button("Blood pressure")).toHaveAttribute("aria-pressed", "true");
  expect(outline()?.dataset.displayOutline).toBe("cuff");
  await button("Take a photo").click();
  await expect.poll(() => onPhoto.mock.calls.length).toBe(2);
  const [picture, told] = onPhoto.mock.calls[1]!;
  expect(told).toBe("cuff");
  const cut = await sizeOf(picture);
  expect(cut.height).toBeGreaterThan(cut.width);
});

test("a photo that wasn't read is said, with what reads better", async () => {
  onPhone();
  await render(<DisplayCamera known="cuff" kinds={KINDS} missed onPhoto={() => {}} onCancel={() => {}} />);
  await expect.element(page.getByText("Not read", { exact: true })).toBeVisible();
  await expect.element(page.getByText("Closer and straight on reads better.")).toBeVisible();
});

test("a camera the phone refuses the app says so, with the way to its settings, and offers no photo", async () => {
  onPhone();
  capture.refuses = "cameraDenied";
  await render(<DisplayCamera known="scale" kinds={KINDS} onPhoto={() => {}} onCancel={() => {}} />);
  await expect.element(button("Open settings")).toBeVisible();
  expect(outline()).toBeNull();
  // The phone's own camera screen is refused with it: nothing is offered that would open on nothing.
  await expect.element(button("Take a photo")).toBeDisabled();
});

test("a camera that stopped is no dead end: the phone's own camera's photo is handed on whole", async () => {
  onPhone();
  capture.refuses = "failed";
  const onPhoto = vi.fn<(picture: Blob, kind: DisplayKind | undefined) => void>();
  await render(<DisplayCamera known="scale" kinds={KINDS} onPhoto={onPhoto} onCancel={() => {}} />);
  await expect.element(page.getByRole("alert")).toBeVisible();
  const own = document.querySelector<HTMLInputElement>("[data-display-own]")!;
  const opened = vi.spyOn(own, "click").mockImplementation(() => {});
  await button("Take a photo").click();
  expect(opened).toHaveBeenCalledTimes(1);
  expect(capture.photos).toBe(0);
  const file = new File([Uint8Array.from(atob(still()), (char) => char.charCodeAt(0))], "photo.jpg", {
    type: "image/jpeg",
  });
  await page.elementLocator(own).upload(file);
  await expect.poll(() => onPhoto.mock.calls.length).toBe(1);
  const [whole, kind] = onPhoto.mock.calls[0]!;
  expect(await sizeOf(whole)).toEqual(STILL);
  expect(kind).toBe("scale");
});

test("a live camera that gives no photo says so, and the next tap opens the phone's own camera", async () => {
  onPhone();
  capture.photo = null;
  const onPhoto = vi.fn();
  await render(<DisplayCamera known="cuff" kinds={KINDS} onPhoto={onPhoto} onCancel={() => {}} />);
  await expect.element(button("Take a photo")).toBeEnabled();
  await button("Take a photo").click();
  await expect.element(page.getByText("Couldn't take the photo. Try again.")).toBeVisible();
  const own = document.querySelector<HTMLInputElement>("[data-display-own]")!;
  const opened = vi.spyOn(own, "click").mockImplementation(() => {});
  await button("Take a photo").click();
  expect(opened).toHaveBeenCalledTimes(1);
  expect(onPhoto).not.toHaveBeenCalled();
});

test("it stays open for one device after another: one small outline, no chips, Got it with a buzz, and Done", async () => {
  onPhone();
  const onPhoto = vi.fn<(picture: Blob, kind: DisplayKind | undefined) => void>();
  const onTook = vi.fn<(took: { pixels: number; ms: number }) => void>();
  const onDone = vi.fn();
  await render(
    <DisplayCamera
      far
      kinds={KINDS}
      strip={<p data-strip="">The photos so far</p>}
      onPhoto={onPhoto}
      onTook={onTook}
      onDone={onDone}
      onCancel={() => {}}
    />,
  );
  await expect.element(button("Take a photo")).toBeEnabled();
  // No device is asked for: the phone's model names each from its photo.
  expect(document.querySelectorAll("[aria-pressed]")).toHaveLength(0);
  await expect.element(page.getByText("Put the device in the outline, straight on")).toBeVisible();
  expect(document.querySelector("[data-strip]")).not.toBeNull();
  const small = outline()!.getBoundingClientRect();
  const buzzes = capture.buzzes;
  await button("Take a photo").click();
  await expect.poll(() => onPhoto.mock.calls.length).toBe(1);
  await expect.element(page.getByText("Got it")).toBeVisible();
  expect(capture.buzzes).toBe(buzzes + 1);
  const [picture, kind] = onPhoto.mock.calls[0]!;
  expect(kind).toBeUndefined();
  // The still's size and the time from the tap are told, for the measure.
  const [[took]] = onTook.mock.calls as [[{ pixels: number; ms: number }]];
  expect(took.pixels).toBe(4032 * 3024);
  // The cut is the small outline's part of the still, with a little room.
  const cut = await sizeOf(picture);
  expect(cut.width).toBeLessThan(STILL.width * 0.7);
  // The camera is still there, the outline as it was, and a second photo is one more tap.
  await button("Take a photo").click();
  await expect.poll(() => onPhoto.mock.calls.length).toBe(2);
  const after = outline()!.getBoundingClientRect();
  expect(after.width).toBe(small.width);
  // The words go back once it has been said.
  await expect.element(page.getByText("Put the device in the outline, straight on")).toBeVisible();
  await button("Done").click();
  expect(onDone).toHaveBeenCalledOnce();
});
