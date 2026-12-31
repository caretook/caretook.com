import { useState } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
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
const marks = () => expect.poll(() => phoneMarks.are);

let stop = () => {};
beforeEach(async () => {
  await phoneIs("light");
  phoneMarks.are = null;
});
afterEach(async () => {
  stop();
  delete document.documentElement.dataset.theme;
  await devtools().send("Emulation.setEmulatedMedia", { features: [] });
});

test("the marks follow the phone while no theme is chosen, else the chosen one", async () => {
  onPhone("android");
  stop = followPageTheme();
  await marks().toBe("dark");
  await phoneIs("dark");
  await marks().toBe("light");
  choose("light");
  await marks().toBe("dark");
  choose("dark");
  await marks().toBe("light");
  await phoneIs("light");
  delete document.documentElement.dataset.theme;
  await marks().toBe("dark");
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
  // The neutral fill is light on the dark page.
  await marks().toBe("dark");
  await page.getByRole("button", { name: "Enlarge" }).click();
  await marks().toBe("light");
  await page.getByRole("button", { name: "Close" }).click();
  await marks().toBe("dark");
  await page.getByRole("button", { name: "Camera" }).click();
  await marks().toBe("light");
  choose("light");
  await screen.unmount();
  await marks().toBe("dark");
});
