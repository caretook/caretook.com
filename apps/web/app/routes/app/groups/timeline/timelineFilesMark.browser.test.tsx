import type { DeviceRoute } from "../../../../../test/device";
import type { GroupRole } from "../../../../../test/fixtures";

import { describe, expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../../../test/device";
import { fx, recipientDocument } from "../../../../../test/fixtures";
import { found, waitUntil } from "../../../../../test/found";
import * as editSheet from "./edit/route";
import * as filesSheet from "./files/route";
import * as timeline from "./route";
import { chooseEasyMode, openOf, rowWith, SAM, TIMELINE_URL } from "./timelineWorld";

// The files mark: a symptom with files says how many on its row, live, and the
// mark opens their list for everyone, while the rest of a writer's row still
// opens the edit sheet. PDFs' rows only: their list shows an icon, no bytes.

const T = "/app/groups/:groupId/timeline";
const ROUTES: DeviceRoute[] = [
  {
    path: T,
    module: timeline,
    children: [
      { path: `${T}/:entryId/files`, module: filesSheet },
      { path: `${T}/:entryId/edit`, module: editSheet },
    ],
  },
];

const RASH = fx.symptom({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2fb051", name: "Rash on the arm" });
const BRUISE = fx.symptom({ name: "Bruise on the leg" });
const HEADACHE = fx.symptom({ name: "Headache" });
const NOTE = fx.note({ text: "Slept well" });

const file = (id: string, entryId: string, deletedAt: string | null = null) =>
  recipientDocument({
    id,
    kind: "entry",
    entryId,
    name: "Clinic leaflet",
    mime: "application/pdf",
    previewKey: null,
    previewBytes: null,
    deletedAt,
  });
const BRUISE_FILE = "6c1d5f20-9b32-4d8f-8e22-1b2c3d4e5f83";

const open = (role: GroupRole, query = "") =>
  renderWithDevice({
    route: ROUTES,
    url: `${TIMELINE_URL}${query}`,
    role,
    fixtures: [
      SAM,
      RASH,
      BRUISE,
      HEADACHE,
      NOTE,
      file("6c1d5f20-9b32-4d8f-8e22-1b2c3d4e5f81", RASH.id),
      file("6c1d5f20-9b32-4d8f-8e22-1b2c3d4e5f82", RASH.id),
      file(BRUISE_FILE, BRUISE.id),
      file("6c1d5f20-9b32-4d8f-8e22-1b2c3d4e5f84", NOTE.id),
    ],
  });

const markOf = (text: string) => rowWith(text)?.querySelector<HTMLElement>("[data-files-mark]") ?? null;
const countOf = (text: string) => markOf(text)?.dataset.filesMark;
const listed = () => document.querySelectorAll('[data-sheet="panel"] [data-document]').length;

describe("the files mark", () => {
  test("counts a symptom's files, says nothing on one with none or on a note, and drops a removed file", async () => {
    const device = await open("owner");
    expect((await found(() => markOf("Rash on the arm"))).textContent).toContain("2");
    expect(countOf("Bruise on the leg")).toBe("1");
    await found(() => rowWith("Headache"));
    expect(markOf("Headache")).toBeNull();
    await found(() => rowWith("Slept well"));
    expect(markOf("Slept well")).toBeNull();

    // Removed on another device, the timeline open: its symptom has none left.
    await device.sync(file(BRUISE_FILE, BRUISE.id, "2027-06-09T18:00:00.000Z"));
    await waitUntil(
      () => rowWith("Bruise on the leg") && !markOf("Bruise on the leg"),
      "the bruise's mark gone",
    );
    expect(countOf("Rash on the arm")).toBe("2");
  });

  test.each([
    ["a viewer", "viewer", false],
    ["easy mode", "owner", true],
  ] as const)("%s: a tap opens the list, with as many files as it says", async (_, role, easy) => {
    if (easy) chooseEasyMode();
    const device = await open(role);
    const mark = await found(() => markOf("Rash on the arm"));
    expect(!!mark.closest("[data-easy-list]")).toBe(easy);
    await userEvent.click(mark);
    await expect.poll(device.location).toBe(`${TIMELINE_URL}/${RASH.id}/files`);
    await expect.poll(listed).toBe(2);
  });

  test("a writer: the mark opens the list over the filtered timeline, the rest of the row the edit sheet", async () => {
    const device = await open("owner", "?kind=symptom");
    await userEvent.click(await found(() => markOf("Rash on the arm")));
    await expect.poll(device.location).toBe(`${TIMELINE_URL}/${RASH.id}/files?kind=symptom`);
    await expect.poll(listed).toBe(2);
    await userEvent.keyboard("{Escape}");
    await expect.poll(device.location).toBe(`${TIMELINE_URL}?kind=symptom`);
    await userEvent.click(await found(() => openOf(rowWith("Rash on the arm")!)));
    await expect.poll(device.location).toBe(`${TIMELINE_URL}/${RASH.id}/edit?kind=symptom`);
  });
});
