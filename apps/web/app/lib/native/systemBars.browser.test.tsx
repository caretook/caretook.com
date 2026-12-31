import { useState } from "react";
import { afterEach, beforeEach, expect, onTestFinished, test, vi } from "vitest";
import { cdp, page } from "vitest/browser";

import { FullFrame } from "~/components/scan/FullFrame";
import { renderInRouter } from "../../../test/device";
import { onPhone, phoneMarks } from "../../../test/standInCapture";
import { followPageTheme, MarksOver } from "./systemBars";

vi.mock("@capacitor/core", () => import("../../../test/standInCapture"));

const devtools = () => cdp() as unknown as { send: (method: string, params: object) => Promise<unknown> };
const phoneIs = (value: "dark" | "light") =>
  devtools().send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value }] });
const choose = (theme: string) => (document.documentElement.dataset.theme = theme);
/** The clock's marks and the bottom bar's. */
const marks = () => expect.poll(() => `${phoneMarks.clock} ${phoneMarks.foot}`);

let stop = () => {};
beforeEach(async () => {
  await phoneIs("light");
  Object.assign(phoneMarks, { clock: null, foot: null });
});
afterEach(async () => {
  stop();
  delete document.documentElement.dataset.theme;
  await devtools().send("Emulation.setEmulatedMedia", { features: [] });
});

test("the marks follow the phone while no theme is chosen, else the chosen one", async () => {
  onPhone("android");
  stop = followPageTheme();
  await marks().toBe("dark dark");
  await phoneIs("dark");
  await marks().toBe("light light");
  choose("light");
  await marks().toBe("dark dark");
  choose("dark");
  await marks().toBe("light light");
  await phoneIs("light");
  delete document.documentElement.dataset.theme;
  await marks().toBe("dark dark");
});

function Screen() {
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(false);
  return (
    <>
      <MarksOver ground={seen ? "dark" : "neutral"} />
      <button onClick={() => setSeen(true)}>Camera</button>
      <button onClick={() => setOpen(true)}>Enlarge</button>
      {open && (
        <FullFrame label="Photo" close="Close" onClose={() => setOpen(false)}>
          <p>A photo</p>
        </FullFrame>
      )}
    </>
  );
}

test("a photo in full screen has light marks, and what is under it its own again once it closes", async () => {
  onPhone("android");
  stop = followPageTheme();
  choose("dark");
  const { screen } = await renderInRouter(<Screen />);
  // The neutral fill is light on the dark page, and the foot is the page's.
  await marks().toBe("dark light");
  await page.getByRole("button", { name: "Enlarge" }).click();
  await marks().toBe("light light");
  await page.getByRole("button", { name: "Close" }).click();
  await marks().toBe("dark light");
  choose("light");
  await marks().toBe("light dark");
  choose("dark");
  await page.getByRole("button", { name: "Camera" }).click();
  await marks().toBe("light light");
  choose("light");
  await marks().toBe("light dark");
  await page.getByRole("button", { name: "Enlarge" }).click();
  await marks().toBe("light light");
  await screen.unmount();
  await marks().toBe("dark dark");
});

test("an older Android web view keeps the page clear of the marks, so they stay the phone's", async () => {
  onPhone("android");
  const agent = vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Android 13 Chrome/139.0.0.0 Mobile");
  onTestFinished(() => agent.mockRestore());
  stop = followPageTheme();
  choose("dark");
  await new Promise((done) => requestAnimationFrame(done));
  await marks().toBe("null null");
  agent.mockReturnValue("Android 13 Chrome/140.0.0.0 Mobile");
  choose("light");
  await marks().toBe("dark dark");
});
