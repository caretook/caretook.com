import { GROUP_TEXT_LIMIT } from "@caretook/data/domain";
import { describe, expect, test } from "vitest";
import * as groupData from "./data/route";
import * as settingsLayout from "./layout/route";
import { appUrls } from "~/lib/app-shell/appUrls";
import { renderWithDevice } from "../../../../../test/device";
import { found } from "../../../../../test/found";
import {
  fx,
  type GroupRole,
  recipientDocument,
  recipientDocumentText,
  TEST_GROUP,
} from "../../../../../test/fixtures";

// The Data tab's card of the files whose words fill the group's search. Every file here is made up.

const BASE = "/app/groups/:groupId/settings";
const paper = fx.paperwork({ title: "Visit report" });
const deleted = fx.paperwork({ title: "Old report", deletedAt: "2027-06-01T12:00:00Z" });
const [PAPER, DELETED] = [paper, deleted].map((entry) => entry.id);

/** A file on an entry, with a text so many hundredths of the limit long. */
const file = (name: string, percent: number, v: Parameters<typeof recipientDocument>[0] = {}) => {
  const stored = recipientDocument({ name, kind: "entry", entryId: PAPER, ...v });
  const text = "a".repeat((GROUP_TEXT_LIMIT * percent) / 100);
  return [stored, ...(text ? [recipientDocumentText({ id: stored.id, text })] : [])] as const;
};

const open = (role: GroupRole, files: ReturnType<typeof file>[]) =>
  renderWithDevice({
    route: { path: BASE, module: settingsLayout, children: [{ path: `${BASE}/data`, module: groupData }] },
    url: appUrls.mostWords(TEST_GROUP.id),
    role,
    fixtures: [paper, deleted, ...files],
  });
const card = () => document.querySelector<HTMLElement>('[data-section="most-words"]');
const listed = () =>
  [...(card()?.querySelectorAll("[data-wordy-file]") ?? [])].map((one) => ({
    name: one.querySelector("a")!.textContent,
    share: one.querySelector("span")!.textContent,
  }));

describe("files with the most words", () => {
  test("an owner sees how full search is and its files, most words first, each opening its own sheet; a removed file, a deleted entry's and one with no words are left out", async () => {
    const long = file("Long.pdf", 1.5);
    await open("owner", [
      file("Short.pdf", 0.01),
      long,
      file("Middle.pdf", 0.5),
      file("Removed.pdf", 2, { deletedAt: "2027-06-01T12:00:00Z" }),
      file("Deleted.pdf", 2, { entryId: DELETED }),
      file("No words.pdf", 0),
    ]);
    await expect.poll(listed).toEqual([
      { name: "Long.pdf", share: "1.5% of the limit" },
      { name: "Middle.pdf", share: "0.5% of the limit" },
      { name: "Short.pdf", share: "Under 0.1% of the limit" },
    ]);
    const bar = await found(() => card()?.querySelector("progress"));
    expect(bar.value).toBeCloseTo(0.0201);
    const first = await found(() => card()?.querySelector("[data-wordy-file] a"));
    expect(first.getAttribute("href")).toBe(appUrls.entryFile(TEST_GROUP.id, PAPER!, long[0].id));
  });

  test("no card for a caretaker, nor where no file has words", async () => {
    await open("caretaker", [file("Long.pdf", 1)]);
    expect(card()).toBeNull();
    await open("owner", [file("No words.pdf", 0)]);
    expect(card()).toBeNull();
  });
});
