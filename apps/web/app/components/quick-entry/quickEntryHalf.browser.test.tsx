import { jot as jotText } from "@caretook/data/i18n";
import { expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { appUrls } from "~/lib/app-shell/appUrls";
import { renderWithDevice } from "../../../test/device";
import { fx, TEST_GROUP } from "../../../test/fixtures";
import * as timeline from "../../routes/app/groups/timeline/timelineWithBox";

// A half typed after a reading ("172 1/2"): its card asks which was meant, nothing is saved before the answer, and
// no other card moves. Every line is made up.

const box = () => page.getByRole("textbox", { name: jotText.text.box.label });
const value = () => (box().query() as HTMLTextAreaElement | null)?.value;
const button = (name: string) => page.getByRole("button", { name, exact: true });
const save = (count: number) => button(jotText.text.box.saveAll_other.replace("{{count}}", String(count)));
const kinds = () =>
  [...document.querySelectorAll<HTMLElement>("[data-quick-card]")].map((card) => card.dataset.quickCard);

test("Save and Enter wait for the answer, which changes only its own card", async () => {
  const device = await renderWithDevice({
    route: [{ path: "/app/groups/:groupId/timeline", id: "timeline", module: timeline }],
    url: appUrls.timeline(TEST_GROUP.id),
    fixtures: [fx.medication({ name: "Metformin" })],
  });
  const saved = () =>
    device.query<{ kind: string; body: string | null; details: string }>("SELECT * FROM timeline_entry");
  const line = "Pulse 72; weight 80 1/2 kg; gave metformin";
  await userEvent.fill(box(), line);
  await expect.poll(kinds).toEqual(["vital", "vital", "dose"]);
  await expect.element(save(3)).toBeDisabled();
  await userEvent.type(box(), "{Enter}");
  expect(await saved()).toEqual([]);

  // A card taken away stays away over the answer, and an answer can be changed.
  await userEvent.click(button('Remove "gave metformin"'));
  await expect.poll(kinds).toEqual(["vital", "vital"]);
  await userEvent.click(button("80 kg"));
  await expect.element(save(2)).toBeEnabled();
  await userEvent.click(button("80.5 kg"));
  await expect.element(save(2)).toBeEnabled();
  expect(value()).toBe(line);
  expect(kinds()).toEqual(["vital", "vital"]);

  await userEvent.click(save(2));
  await expect.poll(saved).toHaveLength(2);
  type Details = { readings: { type: string; value: number }[] };
  const readings: Details["readings"] = (await saved()).flatMap(
    (entry) => (JSON.parse(entry.details) as Details).readings,
  );
  expect(readings.sort((a, b) => a.value - b.value)).toMatchObject([
    { type: "heartRate", value: 72 },
    { type: "weight", value: 80.5 },
  ]);
});
