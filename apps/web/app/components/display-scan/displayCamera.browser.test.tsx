import { scan as scanText } from "@caretook/data/i18n";
import { beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";
import { capture, onPhone } from "../../../test/standInCapture";
import { DisplayCamera } from "./DisplayCamera";

vi.mock("@capacitor/core", () => import("../../../test/standInCapture"));
vi.mock("@capacitor/app", () => import("../../../test/standInCapture"));

// The camera for a device's screen, with a stand-in camera whose still is a drawn picture: the photo handed on
// is the part the outline held, no device is asked for, and a camera that can't run is no dead end.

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

test("a photo that wasn't read is said, with what reads better", async () => {
  onPhone();
  await render(<DisplayCamera missed onPhoto={() => {}} onCancel={() => {}} />);
  await expect.element(page.getByText("Not read", { exact: true })).toBeVisible();
  await expect.element(page.getByText("Straight on reads better.")).toBeVisible();
});

test("a camera the phone refuses the app says so, with the way to its settings, and offers no photo", async () => {
  onPhone();
  capture.refuses = "cameraDenied";
  await render(<DisplayCamera onPhoto={() => {}} onCancel={() => {}} />);
  await expect.element(button("Open settings")).toBeVisible();
  // A whole tap's height, as every button a thumb must find (B-4042).
  expect(button("Open settings").element().getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
  expect(outline()).toBeNull();
  // The phone's own camera screen is refused with it: nothing is offered that would open on nothing.
  expect(button("Take Photo").query()).toBeNull();
});

test("a camera that stopped is no dead end: the phone's own camera's photo is handed on whole", async () => {
  onPhone();
  capture.refuses = "failed";
  const onPhoto = vi.fn<(picture: Blob) => void>();
  await render(<DisplayCamera onPhoto={onPhoto} onDone={() => {}} onCancel={() => {}} />);
  const alert = page.getByRole("alert");
  await expect.element(alert).toHaveTextContent(scanText.text.display.stopped);
  const own = document.querySelector<HTMLInputElement>("[data-display-own]")!;
  const opened = vi.spyOn(own, "click").mockImplementation(() => {});
  await button("Take Photo").click();
  expect(opened).toHaveBeenCalledTimes(1);
  expect(capture.photos).toBe(0);
  const file = new File([Uint8Array.from(atob(still()), (char) => char.charCodeAt(0))], "photo.jpg", {
    type: "image/jpeg",
  });
  await page.elementLocator(own).upload(file);
  await expect.poll(() => onPhoto.mock.calls.length).toBe(1);
  const [whole] = onPhoto.mock.calls[0]!;
  expect(await sizeOf(whole)).toEqual(STILL);
  // Kept, though the live camera is still down: Done, or on to the next.
  await expect.element(button("Done, scan another")).toBeEnabled();
  // The words never name a button the row doesn't have: it is back with the next one.
  await expect.element(alert).toHaveTextContent(scanText.text.display.stoppedKept);
  expect(alert.element().textContent).not.toContain(scanText.text.display.stopped);
  await button("Done, scan another").click();
  await expect.element(button("Take Photo")).toBeEnabled();
  await expect.element(alert).toHaveTextContent(scanText.text.display.stopped);
});

test("a live camera that gives no still at all (an older app): every tap opens the phone's own camera, and no fault is said", async () => {
  onPhone("android");
  capture.photo = null;
  const onPhoto = vi.fn();
  await render(<DisplayCamera onPhoto={onPhoto} onCancel={() => {}} />);
  await expect.element(button("Take Photo")).toBeEnabled();
  const own = document.querySelector<HTMLInputElement>("[data-display-own]")!;
  const opened = vi.spyOn(own, "click").mockImplementation(() => {});
  await button("Take Photo").click();
  await expect.poll(() => opened.mock.calls.length).toBe(1);
  await expect.element(button("Take Photo")).toBeEnabled();
  expect(page.getByText("Couldn't take the photo. Try again.").query()).toBeNull();
  await button("Take Photo").click();
  expect(opened).toHaveBeenCalledTimes(2);
  // The camera is asked for a still once: it has none to give.
  expect(capture.photos).toBe(1);
  expect(onPhoto).not.toHaveBeenCalled();
});

test("where no camera runs (the website) no fault is said, and the button picks a photo", async () => {
  const onPhoto = vi.fn<(picture: Blob) => void>();
  await render(<DisplayCamera onPhoto={onPhoto} onCancel={() => {}} />);
  await expect.element(button("Choose Photo")).toBeEnabled();
  expect(page.getByRole("alert").query()).toBeNull();
  expect(button("Use the camera").query()).toBeNull();
  expect(outline()).toBeNull();
  const own = document.querySelector<HTMLInputElement>("[data-display-own]")!;
  const opened = vi.spyOn(own, "click").mockImplementation(() => {});
  await button("Choose Photo").click();
  expect(opened).toHaveBeenCalledTimes(1);
  const file = new File([new Uint8Array([1])], "photo.jpg", { type: "image/jpeg" });
  await page.elementLocator(own).upload(file);
  await expect.poll(() => onPhoto.mock.calls.length).toBe(1);
});

test("the phone locked and unlocked, twice: the camera starts again by itself, and a photo it cut short is no fault", async () => {
  onPhone();
  const onPhoto = vi.fn();
  await render(<DisplayCamera strip={<p data-strip="">So far</p>} onPhoto={onPhoto} onCancel={() => {}} />);
  await expect.element(button("Take Photo")).toBeEnabled();
  await expect.poll(capture.hearsApp).toBe(true);
  for (const time of [1, 2]) {
    let come = () => {};
    capture.photoWait = new Promise<void>((done) => (come = done));
    await button("Take Photo").click();
    await expect.poll(() => capture.photos).toBe(time * 2 - 1);
    capture.leave();
    come();
    await expect.poll(outline).toBeNull();
    capture.back();
    await expect.poll(() => capture.starts).toBe(time + 1);
    await expect.poll(outline).not.toBeNull();
    expect(document.querySelector("[data-strip]")).not.toBeNull();
    expect(page.getByText("Couldn't take the photo. Try again.").query()).toBeNull();
    // The live camera takes the next one, not the phone's own.
    capture.photoWait = null;
    await expect.element(button("Take Photo")).toBeEnabled();
    await button("Take Photo").click();
    await expect.poll(() => onPhoto.mock.calls.length).toBe(time);
  }
});

test("a camera that can't start again after a lock says so, with one button to try", async () => {
  onPhone();
  await render(<DisplayCamera onPhoto={() => {}} onCancel={() => {}} />);
  await expect.poll(outline).not.toBeNull();
  await expect.poll(capture.hearsApp).toBe(true);
  capture.refuses = "failed";
  capture.leave();
  capture.back();
  await expect.element(page.getByRole("alert")).toBeVisible();
  capture.refuses = null;
  expect(button("Use the camera").element().getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
  await button("Use the camera").click();
  await expect.poll(outline).not.toBeNull();
});

test("it stays open for one device after another: one small outline whatever the device, Got it with a buzz, and Done", async () => {
  onPhone();
  const onPhoto = vi.fn<(picture: Blob) => void>();
  const onTook = vi.fn<(took: { pixels: number; ms: number }) => void>();
  const onDone = vi.fn();
  await render(
    <DisplayCamera
      strip={<p data-strip="">The photos so far</p>}
      onPhoto={onPhoto}
      onTook={onTook}
      onDone={onDone}
      onCancel={() => {}}
    />,
  );
  await expect.element(button("Take Photo")).toBeEnabled();
  // No device is asked for: the phone's model names each from its photo.
  expect(document.querySelectorAll("[aria-pressed]")).toHaveLength(0);
  await expect.element(page.getByText("Fill the box with the device's screen")).toBeVisible();
  expect(document.querySelector("[data-strip]")).not.toBeNull();
  const small = outline()!.getBoundingClientRect();
  const buzzes = capture.buzzes;
  await button("Take Photo").click();
  await expect.poll(() => onPhoto.mock.calls.length).toBe(1);
  await expect.element(page.getByText("Got it")).toBeVisible();
  expect(capture.buzzes).toBe(buzzes + 1);
  const [picture] = onPhoto.mock.calls[0]!;
  // The still's size and the time from the tap are told, for the measure.
  const [[took]] = onTook.mock.calls as [[{ pixels: number; ms: number }]];
  expect(took.pixels).toBe(4032 * 3024);
  // The cut is the small outline's part of the still, with a little room.
  const cut = await sizeOf(picture);
  expect(cut.width).toBeLessThan(STILL.width * 0.7);
  // The camera is still there, the outline as it was; Done leads until the person goes on to the next.
  await button("Done, scan another").click();
  await button("Take Photo").click();
  await expect.poll(() => onPhoto.mock.calls.length).toBe(2);
  const after = outline()!.getBoundingClientRect();
  expect(after.width).toBe(small.width);
  // The words go back once it has been said.
  await expect.element(page.getByText("Fill the box with the device's screen")).toBeVisible();
  await page.getByRole("button", { name: "Done", exact: true }).click();
  expect(onDone).toHaveBeenCalledOnce();
});

test("a photo still on its way is dropped by Cancel, and Done waits for it", async () => {
  onPhone();
  const onPhoto = vi.fn<(picture: Blob) => void>();
  const onDone = vi.fn();
  /** A camera whose still waits; the tap is made, and `come` lets the still through. */
  const tapped = async (onCancel: () => void, onDone?: () => void) => {
    let come = () => {};
    capture.photoWait = new Promise<void>((done) => (come = done));
    const screen = await render(
      <DisplayCamera
        strip={<button type="button">The photos so far</button>}
        onPhoto={onPhoto}
        onDone={onDone}
        onCancel={onCancel}
      />,
    );
    await expect.element(button("Take Photo")).toBeEnabled();
    await button("Take Photo").click();
    return { come, screen };
  };
  const shown: { close?: () => void } = {};
  const cancelled = await tapped(() => shown.close?.());
  shown.close = () => void cancelled.screen.unmount();
  await button("Cancel").click();
  cancelled.come();
  await expect.poll(() => capture.photosGiven).toBe(1);

  const { come } = await tapped(() => {}, onDone);
  // Neither way on to the check can be taken while the photo is coming.
  const done = page.getByRole("button", { name: "Done", exact: true });
  await expect.element(done).toBeDisabled();
  expect(button("The photos so far").element().closest("[inert]")).not.toBeNull();
  come();
  await expect.element(done).toBeEnabled();
  // Only this one: the cancelled one, long since come, went nowhere.
  expect(onPhoto).toHaveBeenCalledOnce();
});

test("a photo still on its way when the camera is left with no Cancel is handed to no one (B-3977)", async () => {
  onPhone();
  const left = vi.fn<(picture: Blob) => void>();
  let come = () => {};
  capture.photoWait = new Promise<void>((done) => (come = done));
  const screen = await render(<DisplayCamera onPhoto={left} onCancel={() => {}} />);
  await expect.element(button("Take Photo")).toBeEnabled();
  await button("Take Photo").click();
  // The page is left under the camera: nobody tapped Cancel.
  await screen.unmount();
  // The still was already taken as the camera stopped, and comes all the same.
  capture.running = true;
  come();
  await expect.poll(() => capture.photosGiven).toBe(1);

  // A camera opened after it takes its own photo; by then the first one's still has long since come.
  capture.photoWait = null;
  const next = vi.fn<(picture: Blob) => void>();
  await render(<DisplayCamera onPhoto={next} onCancel={() => {}} />);
  await expect.element(button("Take Photo")).toBeEnabled();
  await button("Take Photo").click();
  await expect.poll(() => next.mock.calls.length).toBe(1);
  expect(left).not.toHaveBeenCalled();
});

test("each device this phone reads is drawn in the outline, twice round, and none after the first photo", async () => {
  onPhone();
  const examples = () =>
    [...document.querySelectorAll<SVGElement>("[data-display-outline] [data-scan-example]")].map(
      (one) => one.dataset.scanExample,
    );
  const first = await render(
    <DisplayCamera examples={["cuff", "oximeter"]} onPhoto={() => {}} onCancel={() => {}} />,
  );
  await expect.poll(examples).toEqual(["cuff", "oximeter"]);
  await button("Take Photo").click();
  await expect.poll(examples).toEqual([]);
  await first.unmount();

  // The next opening shows them again; left alone, they go round twice and are gone.
  await render(<DisplayCamera examples={["cuff", "oximeter"]} onPhoto={() => {}} onCancel={() => {}} />);
  await expect.poll(examples).toEqual(["cuff", "oximeter"]);
  const round = () => document.querySelector<HTMLElement>("[data-scan-examples]")?.dataset.scanExamples;
  const ends = (kind: string) =>
    document
      .querySelector(`[data-scan-example=${kind}]`)!
      .dispatchEvent(new AnimationEvent("animationend", { bubbles: true }));
  ends("cuff");
  expect(round()).toBe("1");
  ends("oximeter");
  await expect.poll(round).toBe("2");
  expect(examples()).toEqual(["cuff", "oximeter"]);
  ends("cuff");
  expect(round()).toBe("2");
  ends("oximeter");
  await expect.poll(examples).toEqual([]);
  expect(outline()).not.toBeNull();
});
