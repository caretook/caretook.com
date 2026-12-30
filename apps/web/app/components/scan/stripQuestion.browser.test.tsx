import type { ReviewRow } from "~/lib/scan/reviewRows";
import type { ReviewSaved } from "./ScanReview";

import { describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { found } from "../../../test/found";
import { ScanReview } from "./ScanReview";

// The question a review asks of a value in doubt, with a made-up record of three fields.

type Key = "name" | "size" | "maker";

const open = async ({
  unsure = ["size", "maker"],
  kept,
  name = "Alpha",
}: {
  unsure?: Key[];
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
/** The one primary while a value Add needs is open: the way to its card. */
const toCard = () => press("[data-scan-leads]");
const savedRow = (save: Awaited<ReturnType<typeof open>>["save"]) => save.mock.calls[0]?.[0][0];

describe("a value in doubt, asked", () => {
  test("only what is in doubt is asked, none chosen; a tap answers, the line opens it again, and Save takes it", async () => {
    const { save } = await open();
    expect([ask("name"), toCheck(), ask("maker")]).toEqual([null, "2", null]);
    expect(at('[data-scan-value="name"]')?.textContent).toBe("Alpha");
    // A value that is asked stands nowhere else.
    expect(at('[data-scan-value="size"]')).toBeNull();
    expect(at("[data-scan-asks] [aria-pressed=true]")).toBeNull();
    // The printed words, what they were read off, and another look's words apart from them.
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
    // The next takes its place, with the focus on its question.
    await expect.poll(() => ask("maker")?.querySelector("h3") === document.activeElement).toBe(true);
    await userEvent.click(line);
    // One thing is asked at a time: what waits is out of sight meanwhile.
    await expect.poll(() => ask("maker")?.checkVisibility()).toBe(false);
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
    await press('[data-scan-ask="size"] [data-scan-other]');
    await press("[data-scan-use]");
    await expect.poll(() => at('[data-scan-answered="size"]')?.textContent).toContain("None");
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
    await press("[data-scan-save]");
    await expect.poll(() => savedRow(save)?.values).toEqual({ name: "Alpha", maker: "Copper" });
  });

  test("while a needed one is open the primary goes to it; one that isn't needed holds nothing", async () => {
    const { save } = await open();
    expect(at("[data-scan-save]")?.textContent).toBe("2 to check");
    await toCard();
    await expect.poll(() => ask("size")?.contains(document.activeElement)).toBe(true);
    expect(save).not.toHaveBeenCalled();
    await press('[data-scan-answer="16"]');
    await press("[data-scan-save]");
    await expect.poll(() => savedRow(save)?.unsure).toEqual(["maker"]);
  });

  test("a record with no name read is asked for it, and the primary goes there too", async () => {
    const { save } = await open({ unsure: ["name"], name: "" });
    await toCard();
    await expect.poll(() => ask("name")?.contains(document.activeElement)).toBe(true);
    await press('[data-scan-answer="Alfa"]');
    await press("[data-scan-save]");
    await expect.poll(() => savedRow(save)?.values.name).toBe("Alfa");
  });

  test("answers are kept with the row: opened again, they stand as answered", async () => {
    const { keep } = await open();
    await press('[data-scan-answer="16"]');
    await expect.poll(toCheck).toBe("1");
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => keep.mock.calls.length).toBe(1);
    const kept = JSON.parse(JSON.stringify(keep.mock.calls[0]![0])) as ReviewRow<Key>[];
    document.body.innerHTML = "";
    await open({ kept });
    expect(at('[data-scan-answered="size"]')?.textContent).toContain("16");
    expect([!!ask("size"), !!ask("maker"), toCheck()]).toEqual([false, true, "1"]);
  });
});
