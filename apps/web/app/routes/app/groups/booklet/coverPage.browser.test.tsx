import { describe, expect, test } from "vitest";
import { commands } from "vitest/browser";
import * as booklet from "./route";
import { COVER_PHOTO_STEPS, COVER_READ_ONLY, page as coverPage } from "./pages/cover";
import { page as medicationsPage } from "./pages/medications";
import { page as todosPage } from "./pages/todos";
import { renderWithDevice } from "../../../../../test/device";
import { fx, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import { getByCss } from "../../../../../test/locators";

// The booklet's cover: a line per printed page but itself, in print order,
// each with its title, purpose and marks (or "read only"), then how to bring
// filled sheets back by photo. It's first in the checklist and in print.

const URL = `/app/groups/${TEST_GROUP.id}/booklet`;
const ROUTE = { path: "/app/groups/:groupId/booklet", module: booklet };

const open = (pages?: string) =>
  renderWithDevice({
    route: ROUTE,
    url: pages === undefined ? URL : `${URL}?pages=${pages}`,
    role: "caretaker",
    bareDevice: true,
    fixtures: [fx.group(), fx.recipient(), fx.member({ userId: TEST_USER.id, role: "caretaker" })],
  });

const cover = () => document.querySelector("main [data-booklet-page=cover]");
const coverLines = () =>
  [...(cover()?.querySelectorAll<HTMLElement>("[data-cover-page]") ?? [])].map((line) => ({
    id: line.dataset.coverPage,
    title: line.querySelector("[data-cover-field=title]")?.textContent?.trim(),
    purpose: line.querySelector("[data-cover-field=purpose]")?.textContent?.trim(),
    marks: line.querySelector("[data-cover-field=marks]")?.textContent?.trim(),
  }));
const photoSteps = () =>
  [...(cover()?.querySelectorAll("[data-cover-photos] [data-cover-photo-step]") ?? [])].map((li) =>
    li.textContent?.trim(),
  );
const picks = () =>
  [...document.querySelectorAll<HTMLInputElement>("main [data-booklet-pick]")].map(
    (box) => box.dataset.bookletPick,
  );
const shownPages = () =>
  [...document.querySelectorAll<HTMLElement>("main [data-booklet-page]")].map((p) => p.dataset.bookletPage);

const line = (p: typeof medicationsPage | typeof todosPage) => ({
  id: p.id,
  title: p.title,
  purpose: p.purpose,
  marks: p.marks ?? COVER_READ_ONLY,
});

describe("the booklet's cover", () => {
  test("with the medication list and the todo sheet ticked, it lists exactly those, in print order: the todos with their marks, the medication list read only", async () => {
    await open("cover,todos,medications");
    await expect.element(getByCss("main [data-booklet-page=cover]")).toBeInTheDocument();
    expect(medicationsPage.marks).toBeNull();
    await expect.poll(coverLines).toEqual([line(medicationsPage), line(todosPage)]);
    expect(cover()?.querySelector("[data-booklet-field=title]")?.textContent?.trim()).toBe(coverPage.title);
    expect(photoSteps()).toEqual([...COVER_PHOTO_STEPS]);
  });

  test("unticking the todo sheet removes its line; the cover never lists itself; the photo section stays", async () => {
    await open("cover,todos,medications");
    await expect.poll(() => coverLines().map((l) => l.id)).toEqual(["medications", "todos"]);
    document.querySelector<HTMLInputElement>('main [data-booklet-pick="todos"]')?.click();
    await expect.poll(() => coverLines().map((l) => l.id)).toEqual(["medications"]);
    expect(photoSteps()).toEqual([...COVER_PHOTO_STEPS]);
    document.querySelector<HTMLInputElement>('main [data-booklet-pick="medications"]')?.click();
    await expect.poll(() => cover()?.querySelectorAll("[data-cover-page]").length).toBe(0);
    expect(cover()?.querySelector("[data-cover-pages]")).toBeNull();
    expect(photoSteps()).toEqual([...COVER_PHOTO_STEPS]);
  });

  test("with every page ticked it lists each but itself, and comes first in the checklist and in print", async () => {
    await open();
    await expect.element(getByCss("main [data-booklet-page=cover]")).toBeInTheDocument();
    expect(picks()[0]).toBe("cover");
    expect(shownPages()[0]).toBe("cover");
    await expect.poll(() => coverLines().map((l) => l.id)).toEqual(shownPages().slice(1));
    await commands.media("print");
    const firstPrinted = () =>
      [...document.querySelectorAll<HTMLElement>("main [data-booklet-page]")].find(
        (p) => p.getClientRects().length > 0,
      )?.dataset.bookletPage;
    await expect.poll(firstPrinted).toBe("cover");
    await commands.media(null);
  });
});
