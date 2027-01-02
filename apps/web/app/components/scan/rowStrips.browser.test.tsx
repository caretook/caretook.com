import type { ScanPicture } from "~/lib/scan/scanFound";

import { expect, onTestFinished, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { cutPrinted } from "~/lib/scan/rowStrip";
import { encoded } from "../../../test/encoded";
import { found } from "../../../test/found";
import { StripQuestion } from "./StripQuestion";
import { useRowStrips } from "./useRowStrips";

// A page's question over the row of its photo it was read from. The report is drawn here, and made up.

const REPORT = [
  ["Sodium", "139", "mmol/L", "135-145"],
  ["Potassium", "4.1", "mmol/L", "3.5-5.1"],
  ["Chloride", "102", "mmol/L", "98-107"],
];
const TILT = 0.05;

/** The report as a photo that leans, with where each of its words lies in it. */
const photographed = (): ScanPicture => {
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [1600, 900];
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#efe9dc";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.rotate(TILT);
  context.fillStyle = "#222";
  context.font = "30px serif";
  context.textBaseline = "middle";
  const lines = REPORT.flatMap((cells, down) =>
    cells.map((text, across) => {
      const [left, middle] = [120 + across * 380, 200 + down * 60];
      context.fillText(text, left, middle);
      const [width, height] = [context.measureText(text).width, 32];
      const x = (left + width / 2) * Math.cos(TILT) - middle * Math.sin(TILT);
      const y = (left + width / 2) * Math.sin(TILT) + middle * Math.cos(TILT);
      return { text, tilt: TILT, box: { x: x - width / 2, y: y - height / 2, width, height } };
    }),
  );
  return {
    photo: encoded(canvas),
    lines,
  };
};

function Asked({ pictures, printed }: { pictures?: readonly ScanPicture[]; printed: string }) {
  const pieces = useRowStrips(pictures, () => [{ name: "potassium", printed }]);
  return (
    <StripQuestion
      name="potassium"
      title="Potassium"
      asked={{
        ask: "What is the result?",
        label: "Result",
        quoted: true,
        printed,
        piece: pieces.potassium,
        answers: [{ value: "4.1" }],
      }}
      value="4.1"
      open
      onAnswer={() => undefined}
      onOpen={() => undefined}
    />
  );
}
const slot = () => document.querySelector<HTMLElement>("[data-scan-strip]")!;
const answerAt = () => document.querySelector("[data-scan-answer]")!.getBoundingClientRect().top;

test("the row's own piece of the photo takes the words' place, and no answer moves", async () => {
  const picture = photographed();
  const printed = REPORT[1]!.join(" ");
  // The photo opens late: its words stand there first, in the piece's own place.
  let opens = (): void => undefined;
  const late = new Promise<void>((done) => (opens = done));
  const real = window.createImageBitmap.bind(window);
  vi.spyOn(window, "createImageBitmap").mockImplementation(async (...args: unknown[]) => {
    await late;
    return real(args[0] as Blob);
  });
  onTestFinished(() => void vi.restoreAllMocks());
  const pictures = [picture];
  await render(<Asked printed={printed} pictures={pictures} />);
  expect(slot().dataset.scanStrip).toBe("words");
  expect(slot().textContent).toContain(printed);
  const before = answerAt();
  opens();
  const image = await found(() => slot().querySelector("img"));
  await image.decode();
  expect(answerAt()).toBe(before);
  // One row high, its cells close together: ten times as wide as high at most, never the page's width.
  expect(image.naturalWidth / image.naturalHeight).toBeGreaterThan(5);
  expect(image.naturalWidth).toBeLessThan(700);
  // Its one line is drawn no lower than the text round it.
  expect(image.getBoundingClientRect().height).toBeGreaterThan(24);
});

/** A photo of `REPORT` as the camera took it, 2.5 times what was read, and the copy at 2,000 px it was read from. */
const taken = async (): Promise<ScanPicture> => {
  const { photo, lines } = photographed();
  const image = await createImageBitmap(photo);
  const drawAt = (width: number) => {
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [width, (width * image.height) / image.width];
    canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
    return encoded(canvas);
  };
  const larger = lines.map(({ box, ...line }) => ({
    ...line,
    box: { x: box!.x * 1.25, y: box!.y * 1.25, width: box!.width * 1.25, height: box!.height * 1.25 },
  }));
  return { photo: drawAt(2000), original: drawAt(4000), lines: larger };
};

test("a piece is cut from the photo as taken, and from the copy that was read where that one can't be opened", async () => {
  const wanted = { sodium: REPORT[0]!.join(" ") };
  const picture = await taken();
  const wide = async (from: ScanPicture) =>
    (await createImageBitmap((await cutPrinted(from, wanted)).strips.sodium!)).width;
  const read = await wide({ ...picture, original: undefined });
  expect((await wide(picture)) / read).toBeCloseTo(2, 1);
  expect(await wide({ ...picture, original: new Blob(["no picture"]) })).toBe(read);
});

test("a tap on the piece opens the whole photo, enlarged, with that line in the middle", async () => {
  const pictures = [await taken()];
  await render(<Asked printed={REPORT[1]!.join(" ")} pictures={pictures} />);
  await userEvent.click(
    page.elementLocator(await found(() => document.querySelector<HTMLElement>("[data-scan-enlarge]"))),
  );
  const full = () => document.querySelector<HTMLElement>("[data-scan-photo-full]");
  await expect.poll(() => Number(full()?.dataset.scanPhotoFull)).toBeGreaterThan(1);
  // Potassium's line, from where it lies in the photo to the middle of the screen.
  const image = full()!.querySelector("img")!;
  const box = image.getBoundingClientRect();
  const shown = Math.min(box.width / image.naturalWidth, box.height / image.naturalHeight);
  const potassium = pictures[0]!.lines.slice(4, 8).map((line) => line.box!);
  const middle =
    (Math.min(...potassium.map((one) => one.y)) + Math.max(...potassium.map((one) => one.y + one.height))) /
    2;
  const top = box.top + (box.height - image.naturalHeight * shown) / 2 + middle * 2 * shown;
  expect(Math.abs(top - window.innerHeight / 2)).toBeLessThan(3);
});

test("only the photo opens: the button is no wider than its piece", async () => {
  await render(<Asked printed={REPORT[1]!.join(" ")} pictures={[await taken()]} />);
  const tap = await found(() => document.querySelector<HTMLElement>("[data-scan-enlarge]"));
  const piece = await found(() => tap.querySelector("img"));
  await expect
    .poll(() => tap.getBoundingClientRect().width - Math.max(44, piece.getBoundingClientRect().width))
    .toBeLessThanOrEqual(1);
});

test("a row that isn't in the photo has no strip, beside one that has", async () => {
  const { strips } = await cutPrinted(photographed(), {
    missing: "Magnesium 2.0 mg/dL",
    there: REPORT[0]!.join(" "),
  });
  expect(Object.keys(strips)).toEqual(["there"]);
});

test("a printed line too long to read on one line of the strip goes on to a second", async () => {
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [1400, 200];
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#efe9dc";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#222";
  context.font = "30px serif";
  context.textBaseline = "middle";
  const text =
    "Heparin 5,000 units under the skin first given 12/18/2026, last given 12/20/2026 by the night nurse";
  context.fillText(text, 40, 100);
  const width = context.measureText(text).width;
  const photo = encoded(canvas);
  const picture = { photo, lines: [{ text, box: { x: 40, y: 84, width, height: 32 } }] };
  const { strips } = await cutPrinted(picture, { long: text });
  const strip = await createImageBitmap(strips.long!);
  // Two lines of it: nowhere near the forty times as wide as high that the printed line is.
  expect(strip.width / strip.height).toBeLessThan(12);
  expect(strip.height).toBeGreaterThan(70);
});
