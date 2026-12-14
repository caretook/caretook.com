import { problemReportSendZSchema } from "@caretook/data/domain";
import { problemReport } from "@caretook/data/i18n";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { SUPPORT_EMAIL } from "~/lib/app-shell/supportEmail";
import { rpc } from "~/lib/core/rpc";
import { textOf } from "~/lib/i18n/text";
import { refusal } from "../../../../test/api";
import { renderInRouter, renderWithDevice } from "../../../../test/device";
import { TEST_GROUP } from "../../../../test/fixtures";
import { ErrorBoundary } from "./route";

// The /app error screen: "Report a problem" is on it, and its report holds the
// error's name and the codes of calls that failed, never a message; with no
// one known, the support address. Made-up errors only.

const t = textOf(problemReport);
const SECRET = "a made-up message that must stay on the device";

// React and the error screen log each thrown error.
beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => undefined));
afterEach(() => void vi.restoreAllMocks());

/** A screen that throws, shown by the frame's error screen. */
function Broken(): never {
  throw new Error(SECRET);
}

test("a screen that throws can be reported: the report holds the error's name and a refused call's code, no message", async () => {
  const sent: ReturnType<typeof problemReportSendZSchema.parse>[] = [];
  // The settings aren't answered (`me.get`): a call that never reached the server isn't in the list below.
  await renderWithDevice({
    route: {
      id: "routes/app/groups/timeline/route",
      path: "/app/groups/:groupId/timeline",
      module: { default: Broken },
    },
    url: `/app/groups/${TEST_GROUP.id}/timeline`,
    connected: true,
    api: {
      "problemReports.send": (input) => {
        sent.push(problemReportSendZSchema.parse(input));
        return { ok: true };
      },
      "careGroup.members": () => refusal("careGroupMemberService:lastOwner"),
    },
  });
  const open = page.getByRole("button", { name: "Report a problem" });
  await expect.element(open).toBeVisible();
  await expect.element(page.getByText(SECRET)).not.toBeInTheDocument();
  await expect(rpc.careGroup.members({ groupId: TEST_GROUP.id })).rejects.toThrow();

  await userEvent.click(open);
  const sheet = page.getByRole("dialog", { name: "Report a problem" });
  await userEvent.fill(sheet.getByRole("textbox", { name: t("question") }), "The made-up screen broke");
  await userEvent.click(sheet.getByRole("button", { name: t("send") }));
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]?.details).toMatchObject({
    screen: "groups/timeline",
    sync: { state: "ok", waiting: 0 },
    errorCodes: ["Error", "careGroupMemberService:lastOwner"],
  });
  expect(JSON.stringify(sent[0])).not.toContain(SECRET);
});

test("with no one known on the device, the support address shows instead", async () => {
  await renderInRouter(<ErrorBoundary {...({ error: new Error(SECRET), params: {} } as never)} />);
  await expect
    .element(page.getByRole("link", { name: SUPPORT_EMAIL }))
    .toHaveAttribute("href", `mailto:${SUPPORT_EMAIL}`);
  expect(page.getByRole("button").elements()).toHaveLength(0);
});
