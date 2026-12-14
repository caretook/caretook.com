import { problemReportSendZSchema } from "@caretook/data/domain";
import { problemReport } from "@caretook/data/i18n";
import { expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { rpc } from "~/lib/core/rpc";
import { textOf } from "~/lib/i18n/text";
import { renderWithDevice } from "../../../../test/device";
import { TEST_GROUP } from "../../../../test/fixtures";

// The /app error screen: "Report a problem" is on it, and its report holds the
// error's name and the codes of calls that failed, never a message. Made-up
// errors only.

const t = textOf(problemReport);
const SECRET = "a made-up message that must stay on the device";

/** A screen that throws, shown by the frame's error screen. */
function Broken(): never {
  throw new Error(SECRET);
}

test("a screen that throws shows Report a problem; its report holds the error's name and a failed call's code, not a message", async () => {
  const sent: ReturnType<typeof problemReportSendZSchema.parse>[] = [];
  await renderWithDevice({
    route: { path: "/app/groups/:groupId/timeline", module: { default: Broken } },
    url: `/app/groups/${TEST_GROUP.id}/timeline`,
    api: {
      "problemReports.send": (input) => {
        sent.push(problemReportSendZSchema.parse(input));
        return { ok: true };
      },
      "timeline.list": () =>
        Response.json(
          { json: { defined: false, code: "BAD_REQUEST", status: 400, message: SECRET }, meta: [] },
          { status: 400 },
        ),
    },
  });
  const open = page.getByRole("button", { name: "Report a problem" });
  await expect.element(open).toBeVisible();
  // Not the message, in the page or in what is sent.
  await expect.element(page.getByText(SECRET)).not.toBeInTheDocument();
  await expect(
    // @ts-expect-error: the call's input doesn't matter to the stand-in server.
    rpc.timeline.list({}),
  ).rejects.toThrow();

  await userEvent.click(open);
  const sheet = page.getByRole("dialog", { name: "Report a problem" });
  await userEvent.fill(sheet.getByRole("textbox", { name: t("question") }), "The made-up screen broke");
  await userEvent.click(sheet.getByRole("button", { name: t("send") }));
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]?.details.errorCodes).toEqual(["Error", "BAD_REQUEST"]);
  expect(JSON.stringify(sent[0])).not.toContain(SECRET);
});
