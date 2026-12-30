import { jot as jotText } from "@caretook/data/i18n";
import { expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { appUrls } from "~/lib/app-shell/appUrls";
import { renderWithDevice } from "../../../test/device";
import { fx, TEST_GROUP } from "../../../test/fixtures";
import * as timeline from "../../routes/app/groups/timeline/timelineWithBox";

// A half typed after a reading ("172 1/2"), where Jot reads the whole number alone: asked about under the box,
// and nothing saved before the answer. Every line is made up.

const words = jotText.text.heard;
const box = () => page.getByRole("textbox", { name: jotText.text.box.label });
const value = () => (box().query() as HTMLTextAreaElement | null)?.value;
const chip = (text: string, name: string) =>
  page.getByRole("button", { name: text.replace("{{name}}", name), exact: true });
const asked = () => document.querySelectorAll('[data-quick-doubt="half"]').length;
const save = () => page.getByRole("button", { name: "Save", exact: true });

test("a typed half is asked about, and Save and Enter wait for the answer", async () => {
  const device = await renderWithDevice({
    route: [{ path: "/app/groups/:groupId/timeline", id: "timeline", module: timeline }],
    url: appUrls.timeline(TEST_GROUP.id),
    fixtures: [fx.medication({ name: "Metformin" })],
  });
  const vitals = () => device.query("SELECT id FROM timeline_entry");
  await expect.element(box()).toBeVisible();

  await userEvent.fill(box(), "Weight 172 1/2");
  await expect.poll(asked).toBe(1);
  await expect.element(save()).toBeDisabled();
  // Yes or No: there is no keeping it unread.
  expect(document.querySelectorAll('[data-quick-doubt="half"] button')).toHaveLength(2);
  await userEvent.type(box(), "{Enter}");
  expect(await vitals()).toEqual([]);
  await userEvent.click(chip(words.no, "172"));
  await expect.poll(value).toBe("Weight 172");
  await expect.poll(asked).toBe(0);
  await expect.element(save()).toBeEnabled();

  // Edited out of the line, the question goes with it.
  await userEvent.fill(box(), "Weight 172 and a half");
  await expect.poll(asked).toBe(1);
  await userEvent.fill(box(), "Weight 172 and");
  await expect.poll(asked).toBe(0);

  await userEvent.fill(box(), "Weight 172½");
  await userEvent.click(chip(words.yes, "172.5"));
  await expect.poll(value).toBe("Weight 172.5");
  await expect.element(save()).toBeEnabled();
  await userEvent.click(save());
  await expect.poll(vitals).toHaveLength(1);
});

test("a card taken away takes its question with it, and stays away over another's answer", async () => {
  await renderWithDevice({
    route: [{ path: "/app/groups/:groupId/timeline", id: "timeline", module: timeline }],
    url: appUrls.timeline(TEST_GROUP.id),
    fixtures: [fx.medication({ name: "Metformin" })],
  });
  const kinds = () =>
    [...document.querySelectorAll<HTMLElement>("[data-quick-card]")].map((card) => card.dataset.quickCard);
  const remove = (text: string) =>
    userEvent.click(page.getByRole("button", { name: `Remove "${text}"`, exact: true }));
  // Another card with the same number asks nothing.
  await userEvent.fill(box(), "Weight 72 1/2; pulse 72");
  await expect.poll(asked).toBe(1);
  await remove("Weight 72 1/2");
  await expect.poll(asked).toBe(0);
  await expect.element(save()).toBeEnabled();

  await userEvent.fill(box(), "Weight 72 and a half; gave metformin");
  await expect.poll(kinds).toContain("dose");
  await remove("gave metformin");
  await expect.poll(kinds).not.toContain("dose");
  await userEvent.click(chip(words.yes, "72.5"));
  await expect.poll(value).toBe("Weight 72.5; gave metformin");
  await expect.poll(kinds).toEqual(["vital"]);
});
