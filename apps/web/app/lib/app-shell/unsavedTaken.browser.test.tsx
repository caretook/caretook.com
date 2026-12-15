import type { DeviceRoute } from "../../../test/device";
import type { UploadCall } from "~/lib/sync/uploader";

import { shellPages } from "@caretook/data/i18n";
import { afterEach, describe, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { queue } from "~/components/ui/toastQueue";
import { onTaken } from "~/lib/sync/takenNotice";
import { uploadQueued } from "~/lib/sync/uploader";
import { textOf } from "~/lib/i18n/text";
import { renderWithDevice } from "../../../test/device";
import { fx, TEST_GROUP, TEST_USER } from "../../../test/fixtures";
import { getByCss } from "../../../test/locators";
import * as notSaved from "../../routes/app/settings/not-saved/route";
import { appUrls } from "./appUrls";

// A refusal because someone else already has it (`entryMemberService:taken`):
// the uploader records it and the group layout shows a toast with the
// holder's name, once; "Changes not saved" reads the same sentence.

const TAKEN = "entryMemberService:taken";
const ENTRY = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8c5a01";
const link = (n: number) => `0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8c5b0${n}`;
const HOLDER = "Alex Moreno";
const holder = [{ path: "holder", message: HOLDER }];

const NOT_SAVED = "/app/settings/not-saved";
const ROUTES: DeviceRoute[] = [
  { path: "/app/groups/:groupId/timeline", module: { default: () => <p>Timeline page</p> } },
  { path: NOT_SAVED, module: notSaved },
];

const open = (url: string = appUrls.timeline(TEST_GROUP.id)) =>
  renderWithDevice({ route: ROUTES, url, fixtures: [fx.event({ id: ENTRY })] });
type Device = Awaited<ReturnType<typeof open>>;

/** A server that refuses each op with the code its turn names. */
const refusing =
  (codes: readonly string[], issues?: { path: string; message: string }[]): UploadCall =>
  ({ ops }) =>
    Promise.resolve({
      results: ops.map(({ id }, i) => ({
        id,
        status: "rejected" as const,
        code: codes[i] ?? codes[0]!,
        ...(issues ? { issues } : {}),
      })),
    });

/** Put yourself on the event, in each of these roles, in one save. */
const claim = ({ db }: Device, roles: readonly string[] = ["driver"]) =>
  db.powersync.writeTransaction(async (tx) => {
    for (const [i, role] of roles.entries())
      await tx.execute(
        "INSERT INTO timeline_entry_member (id, group_id, entry_id, role, user_id) VALUES (?, ?, ?, ?, ?)",
        [link(i), TEST_GROUP.id, ENTRY, role, TEST_USER.id],
      );
  });

const upload = async (device: Device, call: UploadCall) => {
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  await uploadQueued(device.db.powersync, call);
};

const words = () => textOf(shellPages);
const takenBy = (name: string) => words()("unsaved.reason.taken", { holder: name });
const takenBySomeone = () => words()("unsaved.reason.takenBySomeone");
const sentence = (reason: string) =>
  words()("unsaved.because", { what: words()("unsaved.added.entryMember"), reason });

const takenToast = () => getByCss("[role=alertdialog][data-taken]");

/** The refusals the uploader told of from here on. */
let stop: (() => void) | undefined;
const heard = () => {
  const told: unknown[] = [];
  stop = onTaken((issues) => told.push(issues));
  return told;
};
afterEach(() => {
  stop?.();
  vi.restoreAllMocks();
});

describe("a change someone else already has", () => {
  test("shows a toast with the holder's name, once", async () => {
    const device = await open();
    const told = heard();
    await claim(device);
    const add = vi.spyOn(queue, "add");
    await upload(device, refusing([TAKEN], holder));
    await expect.element(takenToast().getByText(takenBy(HOLDER))).toBeVisible();
    // Nothing is left to send, so a later upload tells nothing again.
    await upload(device, refusing([TAKEN], holder));
    await device.settle();
    expect(told).toEqual([holder]);
    expect(add).toHaveBeenCalledTimes(1);
  });

  test("with no holder, the toast says someone", async () => {
    const device = await open();
    await claim(device);
    await upload(device, refusing([TAKEN]));
    await expect.element(takenToast().getByText(takenBySomeone())).toBeVisible();
  });

  test("a save of several changes tells of the one taken, not of those refused with it", async () => {
    const device = await open();
    const told = heard();
    await claim(device, ["driver", "with"]);
    await upload(device, refusing([TAKEN, "sync:writeRefused"], holder));
    await expect.element(takenToast()).toBeVisible();
    expect(told).toEqual([holder]);
  });

  test("other refusals (permissions:unauthorized, entryMemberService:notNeeded, tagService:nameTaken) show no toast", async () => {
    const device = await open();
    const told = heard();
    const codes = ["permissions:unauthorized", "entryMemberService:notNeeded", "tagService:nameTaken"];
    await claim(device, ["driver", "with", "also"]);
    const add = vi.spyOn(queue, "add");
    await upload(device, refusing(codes, [{ path: "holder", message: HOLDER }]));
    expect(await device.query("SELECT code FROM unsaved_change ORDER BY code")).toEqual(
      [...codes].sort().map((code) => ({ code })),
    );
    await device.settle();
    expect(told).toEqual([]);
    expect(add).not.toHaveBeenCalled();
  });
});

describe("its line on Changes not saved", () => {
  test.each([
    ["names the holder", holder, () => takenBy(HOLDER)],
    ["falls back with no holder", undefined, takenBySomeone],
    ["falls back with a blank holder", [{ path: "holder", message: " " }], takenBySomeone],
  ])("%s", async (_, issues, reason) => {
    const device = await open(NOT_SAVED);
    await claim(device);
    await upload(device, refusing([TAKEN], issues));
    await expect.element(page.getByText(sentence(reason()))).toBeVisible();
  });

  test("a need's line names it", async () => {
    const device = await open(NOT_SAVED);
    await device.db.powersync.execute(
      `INSERT INTO unsaved_change (id, recorded_at, table_name, row_id, op, code, outcome, line_key)
       VALUES (uuid(), ?, 'timeline_entry_need', ?, 'PUT', 'permissions:unauthorized', 'refused', ?)`,
      ["2027-06-09T12:00:00.000Z", link(1), `timeline_entry_need:${link(1)}`],
    );
    const line = words()("unsaved.because", {
      what: words()("unsaved.added.entryNeed"),
      reason: words()("unsaved.reason.unauthorized"),
    });
    await expect.element(page.getByText(line)).toBeVisible();
  });
});
