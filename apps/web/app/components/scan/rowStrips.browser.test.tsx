import type { ScanPicture } from "~/lib/scan/scanFound";

import { expect, test } from "vitest";
import { render } from "vitest-browser-react";
import { cutPrinted } from "~/lib/scan/rowStrip";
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
const photographed = async (): Promise<ScanPicture> => {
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
    photo: await new Promise<Blob>((done) => canvas.toBlob((made) => done(made!), "image/png")),
    lines,
  };
};

function Asked({ pictures, printed }: { pictures?: readonly ScanPicture[]; printed: string }) {
  const strips = useRowStrips(pictures, () => [{ name: "potassium", printed }]);
  return (
    <StripQuestion
      name="potassium"
      title="Potassium"
      asked={{
        ask: "What is the result?",
        label: "Result",
        quoted: "kept",
        printed,
        strip: strips.potassium,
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
  const picture = await photographed();
  const printed = REPORT[1]!.join(" ");
  const { rerender } = await render(<Asked printed={printed} />);
  expect(slot().dataset.scanStrip).toBe("words");
  expect(slot().textContent).toContain(printed);
  const before = answerAt();
  const pictures = [picture];
  await rerender(<Asked printed={printed} pictures={pictures} />);
  const image = await found(() => slot().querySelector("img"));
  await image.decode();
  expect(answerAt()).toBe(before);
  // One row high, its cells close together: ten times as wide as high at most, never the page's width.
  expect(image.naturalWidth / image.naturalHeight).toBeGreaterThan(5);
  expect(image.naturalWidth).toBeLessThan(700);
  expect(image.alt).toBe(printed);
});

test("a row that isn't in the photo has no strip, beside one that has", async () => {
  const strips = await cutPrinted(await photographed(), {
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
  const photo = await new Promise<Blob>((done) => canvas.toBlob((made) => done(made!), "image/png"));
  const picture = { photo, lines: [{ text, box: { x: 40, y: 84, width, height: 32 } }] };
  const { long } = await cutPrinted(picture, { long: text });
  const strip = await createImageBitmap(long!);
  // Two lines of it: nowhere near the forty times as wide as high that the printed line is.
  expect(strip.width / strip.height).toBeLessThan(12);
  expect(strip.height).toBeGreaterThan(70);
});
