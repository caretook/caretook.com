import type { ReviewRow } from "~/lib/scan/reviewRows";
import type { ReviewSaved } from "./ScanReview";

import { describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { drawn } from "~/lib/scan/displayPicture";
import { cutRows } from "~/lib/scan/rowStrip";
import { found } from "../../../test/found";
import { ScanReview } from "./ScanReview";

// The question a review asks of a value in doubt, with a made-up record of three fields, and the row it cuts out
// of a picture. Everything here is made up.

type Key = "name" | "size" | "maker";

const open = async ({
  unsure = ["size", "maker"],
  strip,
  kept,
  name = "Alpha",
}: {
  unsure?: Key[];
  strip?: Blob;
  kept?: readonly ReviewRow<Key>[];
  name?: string;
} = {}) => {
  const save = vi.fn<(rows: readonly ReviewRow<Key>[]) => Promise<ReviewSaved>>();
  save.mockResolvedValue({ ok: true });
  const keep = vi.fn<(rows: readonly ReviewRow<Key>[]) => void>();
  await render(
    <ScanReview<Key>
      found={[
        {
          reading: { values: { ...(name && { name }), size: "10", maker: "Brass" }, unsure },
          source: "",
          from: { size: "SIZE 10 OR 16", maker: "MADE BY BRASS" },
        },
      ]}
      fields={[
        { key: "name", label: "Name" },
        { key: "size", label: "Size" },
        { key: "maker", label: "Maker" },
      ]}
      rules={{ name: "name", isHere: () => false, same: () => "" }}
      words={{ title: "Check this", add: () => "Add it", summary: ({ name = "" }) => name }}
      one={{
        line: "Compare it.",
        also: (labels) => labels,
        here: () => "",
        doubt: "Not sure.",
        from: "Off the box:",
        questions: () => [
          {
            key: "name",
            ask: "What is it?",
            label: "Name",
            answers: [{ value: "Alpha" }, { value: "Alfa" }],
            needed: true,
          },
          {
            key: "size",
            ask: "What size?",
            label: "Size",
            strip,
            printed: "SIZE 10 OR 16",
            printedToo: ["SIZE 16"],
            from: "Off the box:",
            answers: [{ value: "10" }, { value: "16" }],
            none: "Leave it empty if there is none.",
            needed: true,
          },
          {
            key: "maker",
            ask: "Who made it?",
            label: "Maker",
            printed: "MADE BY BRASS",
            answers: [
              { value: "Brass", under: "Example Lane", pick: "one" },
              { value: "Brass", under: "Sample Street", pick: "two" },
            ],
          },
        ],
      }}
      kept={kept}
      keep={keep}
      save={save}
      onSaved={() => undefined}
      onCancel={() => undefined}
    />,
  );
  return { save, keep };
};
const at = <E extends HTMLElement = HTMLElement>(css: string) => document.querySelector<E>(css);
const press = async (css: string) => userEvent.click(await found(() => at(css)));
const ask = (key: Key) => at(`[data-scan-ask="${key}"]`);
const toCheck = () => at("[data-scan-to-check]")?.getAttribute("data-scan-to-check") ?? "0";
const savedRow = (save: Awaited<ReturnType<typeof open>>["save"]) => save.mock.calls[0]?.[0][0];

describe("a value in doubt, asked", () => {
  test("only what is in doubt is asked, none chosen; a tap answers, the line opens it again, and Save takes it", async () => {
    const { save } = await open();
    expect([ask("name"), toCheck()]).toEqual([null, "2"]);
    expect(at('[data-scan-value="name"]')?.textContent).toBe("Alpha");
    // A value that is asked stands nowhere else.
    expect(at('[data-scan-value="size"]')).toBeNull();
    expect(at("[data-scan-asks] [aria-pressed=true]")).toBeNull();
    // With no picture: the printed words, what they were read off, and another look's words apart from them.
    expect(
      [...document.querySelectorAll('[data-scan-ask="size"] [data-scan-strip="words"] p')].map(
        (one) => one.textContent,
      ),
    ).toEqual(["Off the box:", "SIZE 10 OR 16", "SIZE 16"]);
    await press('[data-scan-ask="size"] [data-scan-answer="16"]');
    await expect.poll(() => [ask("size"), toCheck()]).toEqual([null, "1"]);
    const line = await found(() => at('[data-scan-answered="size"] button'));
    expect(line.textContent).toContain("16");
    // It says that a tap takes the answer back.
    expect(line.querySelector("[data-scan-reopen]")).not.toBeNull();
    expect(document.activeElement).toBe(line);
    await userEvent.click(line);
    // Opened again it is no more to check, and its value stands until another is tapped.
    await expect.poll(() => [!!ask("size"), toCheck()]).toEqual([true, "1"]);
    await press('[data-scan-ask="size"] [data-scan-answer="10"]');
    // Two of one name: the one tapped is the one that is kept.
    await press('[data-scan-answer="two"]');
    await expect.poll(toCheck).toBe("0");
    expect(at('[data-scan-answered="maker"]')?.textContent).toContain("Sample Street");
    await press("[data-scan-save]");
    await expect
      .poll(() => savedRow(save))
      .toMatchObject({
        values: { name: "Alpha", size: "10", maker: "Brass" },
        unsure: [],
        picked: { maker: "two" },
      });
  });

  test("Other takes typed words under the row, or none where there may be none; Escape is only the box's", async () => {
    const { save } = await open();
    await press('[data-scan-ask="maker"] [data-scan-other]');
    const box = await found(() => at<HTMLInputElement>("[data-scan-other-box]"));
    expect(document.activeElement).toBe(box);
    const row = at('[data-scan-ask="maker"] [data-scan-strip]')!;
    expect(row.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // This one can't be left empty.
    expect(at<HTMLButtonElement>("[data-scan-use]")?.disabled).toBe(true);
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => at("[data-scan-other-box]")).toBeNull();
    expect(ask("maker")).not.toBeNull();
    await press('[data-scan-ask="maker"] [data-scan-other]');
    await userEvent.fill(await found(() => at("[data-scan-other-box]")), "Copper");
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => at('[data-scan-answered="maker"]')?.textContent).toContain("Copper");
    await press('[data-scan-ask="size"] [data-scan-other]');
    await press("[data-scan-use]");
    await expect.poll(() => at('[data-scan-answered="size"]')?.textContent).toContain("None");
    await press("[data-scan-save]");
    await expect.poll(() => savedRow(save)?.values).toEqual({ name: "Alpha", maker: "Copper" });
  });

  test("Save goes to a needed question first, and says so; one that isn't needed holds nothing", async () => {
    const { save } = await open();
    await press("[data-scan-save]");
    await expect.poll(() => ask("size")?.textContent).toContain("Answer this first.");
    expect(ask("size")?.contains(document.activeElement)).toBe(true);
    expect(save).not.toHaveBeenCalled();
    await press('[data-scan-answer="16"]');
    await press("[data-scan-save]");
    await expect.poll(() => savedRow(save)?.unsure).toEqual(["maker"]);
  });

  test("a record with no name read is asked for it, and Save goes there too", async () => {
    const { save } = await open({ unsure: ["name"], name: "" });
    await press("[data-scan-save]");
    await expect.poll(() => ask("name")?.contains(document.activeElement)).toBe(true);
    await press('[data-scan-answer="Alfa"]');
    await press("[data-scan-save]");
    await expect.poll(() => savedRow(save)?.values.name).toBe("Alfa");
  });

  test("answers are kept with the row: opened again, they stand as answered", async () => {
    const { keep } = await open();
    await press('[data-scan-answer="one"]');
    await expect.poll(toCheck).toBe("1");
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => keep.mock.calls.length).toBe(1);
    const kept = JSON.parse(JSON.stringify(keep.mock.calls[0]![0])) as ReviewRow<Key>[];
    document.body.innerHTML = "";
    await open({ kept });
    expect(at('[data-scan-answered="maker"]')?.textContent).toContain("Example Lane");
    expect([!!ask("size"), toCheck()]).toEqual([true, "1"]);
  });
});

describe("the row cut out of the picture", () => {
  const BOX = { x: 900, y: 700, width: 800, height: 60 };
  /** A picture of three bars, one over the other, that lean by `tilt` round the middle one's middle. */
  const picture = (tilt: number) =>
    drawn({ width: 2600, height: 1500 }, (context) => {
      context.fillStyle = "white";
      context.fillRect(0, 0, 2600, 1500);
      context.translate(BOX.x + BOX.width / 2, BOX.y + BOX.height / 2);
      context.rotate(tilt);
      for (const [colour, down] of [
        ["red", -100],
        ["blue", 0],
        ["lime", 100],
      ] as const) {
        context.fillStyle = colour;
        context.fillRect(-BOX.width / 2, down - BOX.height / 2, BOX.width, BOX.height);
      }
    });
  const coloursIn = async (strip: Blob) => {
    const image = await createImageBitmap(strip);
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [image.width, image.height];
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, image.width, image.height);
    const count = { red: 0, blue: 0, lime: 0 };
    for (let i = 0; i < data.length; i += 4) {
      const [r, g, b] = [data[i]! > 150, data[i + 1]! > 150, data[i + 2]! > 150];
      if (r && !g && !b) count.red++;
      if (!r && !g && b) count.blue++;
      if (!r && g && !b) count.lime++;
    }
    return { ...count, all: image.width * image.height };
  };

  test.each([0, 0.3])("is that row and a little room, and no other, leaning by %s", async (tilt) => {
    const cut = await cutRows(picture(tilt), { size: ["SIZE 10"], maker: ["NOT IN VIEW"] }, () =>
      Promise.resolve([{ text: "SIZE 10", box: BOX, tilt }]),
    );
    expect(Object.keys(cut)).toEqual(["size"]);
    const { red, blue, lime, all } = await coloursIn(cut.size!);
    expect([red, lime]).toEqual([0, 0]);
    expect(blue / all).toBeGreaterThan(0.6);
  });

  test("a picture that can't be read gives none, and nothing is thrown", async () => {
    const said = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(await cutRows(picture(0), { size: ["SIZE 10"] }, () => Promise.resolve(null))).toEqual({});
    expect(
      await cutRows(new Blob(["no"]), { size: ["SIZE 10"] }, () =>
        Promise.resolve([{ text: "SIZE 10", box: BOX }]),
      ),
    ).toEqual({});
    said.mockRestore();
  });

  test("shows in its question, the printed words its name", async () => {
    const { size } = await cutRows(picture(0), { size: ["SIZE 10"] }, () =>
      Promise.resolve([{ text: "SIZE 10", box: BOX }]),
    );
    await open({ strip: size });
    const image = await found(() => at<HTMLImageElement>('[data-scan-strip="picture"] img'));
    expect(image.alt).toBe("SIZE 10 OR 16");
    await expect.poll(() => image.naturalWidth).toBeGreaterThan(0);
    expect(at("[data-scan-ask] figcaption")?.textContent).toBe("Cut from your photo");
  });
});
