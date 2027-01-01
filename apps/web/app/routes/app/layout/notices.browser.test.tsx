import { GROUP_TEXT_LIMIT } from "@caretook/data/domain";
import { common, frame, accountSettings } from "@caretook/data/i18n";
import { afterEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { textOf } from "~/lib/i18n/text";
import { stuckDatabase } from "~/lib/sync/stuckDatabase";
import { syncStall } from "~/lib/sync/syncStall";
import { renderWithDevice } from "../../../../test/device";
import type { DeviceRoute } from "../../../../test/device";
import {
  fx,
  type GroupRole,
  newId,
  recipientDocument,
  recipientDocumentText,
  TEST_GROUP,
  TEST_RECIPIENT,
  TEST_USER,
} from "../../../../test/fixtures";
import { PROBE } from "../../../../test/probe";
import { useStuckNotice } from "./useStuckNotice";
import { clearToasts, dismissToast, toast } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import * as settingsLayout from "../settings/layout/route";
import * as notSaved from "../settings/not-saved/route";
import { setUploadFailed } from "../../../../test/database";
import type { ApiOutputs } from "~/lib/core/rpc";
import { Link } from "react-router";
import { ANNOUNCEMENT_REFETCH_MS } from "~/lib/admin/announcement";
import { updateSessionUser } from "~/lib/auth/session";
import { formatDate, localTimeZone } from "~/lib/core/format";
import { apiCalls, refusal } from "../../../../test/api";
import { fixClock } from "../../../../test/found";
import { waitingWorker } from "~/lib/app-shell/serviceWorkerRegister";
import type { WaitingWorker } from "~/lib/app-shell/serviceWorkerRegister";

describe("stuck notice", () => {
  // The stuck notice (a toast from the frame, no time limit): the local database
  // stopped answering after a resume (lib/sync/resumeCheck.ts sets the store).

  const notice = () => page.getByRole("alertdialog", { name: textOf(frame)("stuck.message") });

  /** The hook with the test's own reload. No toast region: the test device has one. */
  function Notice({ reload }: { reload: () => void }) {
    useStuckNotice(reload);
    return null;
  }

  afterEach(() => stuckDatabase.set(null));

  describe("the stuck notice", () => {
    test("the frame shows none while the database answers, one when it is stuck, and closes it when it answers again", async () => {
      await renderWithDevice({
        route: PROBE,
        url: `/app/groups/${TEST_GROUP.id}/timeline`,
        frame: true,
        fixtures: [fx.note({ text: "Slept well" })],
      });
      await expect.element(page.getByText("Slept well")).toBeVisible();
      expect(document.querySelector("[data-stuck-notice]")).toBeNull();
      stuckDatabase.set(1);
      await expect.element(notice()).toBeVisible();
      stuckDatabase.set(null);
      await expect.element(notice()).not.toBeInTheDocument();
    });

    test("dismissed with its x, it shows again for a new stuck time", async () => {
      await renderWithDevice({ element: <Notice reload={vi.fn()} /> });
      stuckDatabase.set(1);
      await expect.element(notice()).toBeVisible();
      await userEvent.click(notice().getByRole("button", { name: textOf(common)("kit.dismiss") }));
      await expect.element(notice()).not.toBeInTheDocument();
      stuckDatabase.set(2);
      await expect.element(notice()).toBeVisible();
    });

    test("Reload reloads once", async () => {
      const reload = vi.fn();
      await renderWithDevice({ element: <Notice reload={reload} /> });
      stuckDatabase.set(1);
      await userEvent.click(notice().getByRole("button", { name: textOf(frame)("update.reload") }));
      await expect.element(notice()).not.toBeInTheDocument();
      expect(reload).toHaveBeenCalledTimes(1);
    });
  });
});

describe("sync warning", () => {
  // On a phone the header's sync warnings are one small badge with the count of
  // changes waiting and not saved (its icon alone at 320), named by the whole text, that opens the
  // details and the not-saved link; the wide header's words are
  // settings/not-saved's tests. The first failed upload shows a toast, once.

  const NOT_SAVED = appUrls.settings("not-saved");
  const ROUTES: DeviceRoute[] = [
    { path: "/app/settings", module: settingsLayout, children: [{ path: NOT_SAVED, module: notSaved }] },
  ];

  const header = () => document.querySelector("body header")!;
  const status = () => header().querySelector('[data-region="status"]')!;
  const searchLink = () => page.getByRole("link", { name: "Search this care group" });
  const failedToast = () => document.querySelector("[data-sync-failed-toast]");

  const open = (width = 420, connected = true) =>
    renderWithDevice({
      route: [PROBE, ...ROUTES],
      url: appUrls.timeline(TEST_GROUP.id),
      frame: true,
      connected,
      width,
    });

  type Device = Awaited<ReturnType<typeof open>>;

  /** Two notes waiting to upload and one change the server refused. */
  const queueAndRefuse = async (device: Device) => {
    for (const title of ["One", "Two"])
      await device.db.powersync.execute(
        `INSERT INTO timeline_entry (id, group_id, recipient_id, kind, occurred_at, title)
       VALUES (uuid(), ?, ?, 'note', '2027-06-09T12:00:00.000000Z', ?)`,
        [TEST_GROUP.id, TEST_RECIPIENT.id, `Fictional note ${title}`],
      );
    await device.db.powersync.execute(
      `INSERT INTO unsaved_change (id, recorded_at, table_name, row_id, op, code, outcome, line_key)
     VALUES (uuid(), '2027-06-09T09:00:00.000Z', 'medication', ?, 'PATCH', 'permissions:unauthorized', 'refused', ?)`,
      ["0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8c0a01", "medication:0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8c0a01"],
    );
  };

  afterEach(() => {
    clearToasts();
    syncStall.setStalled(false);
  });

  describe("the header's sync warning on a phone", () => {
    for (const width of [320, 360])
      test(`at ${width}: failing with changes waiting and not saved, one badge counts them, clear of search, and opens the details`, async () => {
        const device = await open(width);
        await queueAndRefuse(device);
        setUploadFailed(device.db, true);
        await device.settle();
        const warning = page.getByRole("button", { name: "Can't sync, retrying · 2 waiting · 1 not saved" });
        await expect.element(warning).toBeVisible();
        // One control, the badge with the count where it has room: no words, no separate link.
        expect(status().querySelectorAll("button, a")).toHaveLength(1);
        expect(status().querySelector<HTMLElement>("[data-sync-warning]")?.innerText.trim()).toBe(
          width < 360 ? "" : "3",
        );

        const shown = warning.element().getBoundingClientRect();
        const search = searchLink().element().getBoundingClientRect();
        expect(shown.right, "the badge before search").toBeLessThanOrEqual(search.left);
        expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(
          document.documentElement.clientWidth,
        );

        await userEvent.click(warning);
        const details = page.getByRole("dialog", { name: "Sync status" });
        await expect.element(details).toBeVisible();
        const link = details.getByRole("link", { name: "1 not saved" });
        await expect.element(link).toHaveAttribute("href", NOT_SAVED);
        await userEvent.click(link);
        await expect.poll(() => device.location()).toBe(NOT_SAVED);
        await expect.element(details).not.toBeInTheDocument();
      });

    for (const connected of [true, false])
      test(`stuck, ${connected ? "connected" : "not connected"}: the warning says so until it clears`, async () => {
        const t = textOf(frame);
        await open(420, connected);
        await expect.element(searchLink()).toBeVisible();
        const offline = page.getByRole("button", { name: t("sync.offline") });
        if (connected) expect(status().querySelector("[data-sync-warning]")).toBeNull();
        else await expect.element(offline).toBeVisible();

        syncStall.setStalled(true);
        const warning = page.getByRole("button", { name: t("sync.failed") });
        await expect.element(warning).toBeVisible();
        await userEvent.click(warning);
        const details = page.getByRole("dialog", { name: t("sync.details") });
        await expect.element(details.getByText(t("sync.stalledHint"))).toBeVisible();
        // Only a failed upload has the toast.
        expect(failedToast()).toBeNull();

        syncStall.setStalled(false);
        await expect.element(warning).not.toBeInTheDocument();
        if (connected) expect(status().querySelector("[data-sync-warning]")).toBeNull();
        else await expect.element(offline).toBeVisible();
      });

    test("the first failed upload shows a toast; a retry failing again doesn't", async () => {
      const device = await open();
      await expect.element(searchLink()).toBeVisible();
      expect(failedToast()).toBeNull();
      setUploadFailed(device.db, true);
      await expect.poll(failedToast).not.toBeNull();

      clearToasts();
      setUploadFailed(device.db, false);
      await expect.poll(() => status().querySelector("[data-sync-warning]")).toBeNull();
      setUploadFailed(device.db, true);
      await expect.poll(() => status().querySelector("[data-sync-warning]")).not.toBeNull();
      await device.settle();
      expect(failedToast()).toBeNull();
    });
  });
});

describe("two factor notice", () => {
  // The /app notice that two-factor sign-in is needed: what each answer of
  // `me.twoFactor` shows, when it's asked, and that turning it on hides it. Who
  // it applies to is the server's answer (twoFactor.int.test.ts).

  type Answer = ApiOutputs["me"]["twoFactor"];

  const FROM = "2027-07-01T17:00:00Z";
  const GRACE: Answer = { requirement: "grace", requiredFrom: FROM };
  const REQUIRED: Answer = { requirement: "required", requiredFrom: "2027-06-01T17:00:00Z" };
  const NONE: Answer = { requirement: "none", requiredFrom: FROM };

  const ACCOUNT = appUrls.settings("sign-in");
  const TIMELINE = `/app/groups/${TEST_GROUP.id}/timeline`;
  const ROUTES = [
    PROBE,
    { path: ACCOUNT, module: { default: () => <Link to={TIMELINE}>Back to the timeline</Link> } },
  ];

  const open = async (
    answer: () => Answer | Response,
    user = TEST_USER as typeof TEST_USER & { twoFactorEnabled?: boolean },
  ) => {
    const calls = apiCalls();
    const device = await renderWithDevice({
      route: ROUTES,
      url: TIMELINE,
      frame: true,
      user,
      api: calls.record({ "me.twoFactor": answer }),
    });
    const asked = () => calls.of("me.twoFactor").length;
    await expect.poll(asked).toBe(1);
    return { device, asked };
  };

  const notice = () => document.querySelector('[data-region="announcement"] [data-two-factor-notice]');
  const shown = () => notice()?.getAttribute("data-two-factor-notice") ?? null;
  const t = () => textOf(accountSettings);

  /** The browser saying it is back online. */
  const online = () => window.dispatchEvent(new Event("online"));

  describe("the two-factor notice", () => {
    // Each step starts from a notice that shows, so its absence after is the answer's doing.
    test("grace names the date, required says manager actions wait, none or a failed call shows nothing (coming back online asks again), and turning it on hides it at once", async () => {
      let answer: Answer | Response = GRACE;
      const { asked } = await open(() => answer);
      await expect.poll(shown).toBe("grace");
      const date = formatDate(FROM, "weekdayYear", localTimeZone());
      expect(notice()?.textContent).toContain(date);
      expect(notice()?.textContent).toContain(t()("twoFactor.grace", { date }));

      answer = REQUIRED;
      online();
      await expect.poll(asked).toBe(2);
      await expect.poll(shown).toBe("required");
      expect(notice()?.textContent).toContain(t()("twoFactor.required"));

      answer = NONE;
      online();
      await expect.poll(asked).toBe(3);
      await expect.poll(shown).toBeNull();

      answer = GRACE;
      online();
      await expect.poll(shown).toBe("grace");
      answer = refusal("permissions:unauthenticated");
      online();
      await expect.poll(asked).toBe(5);
      await expect.poll(shown).toBeNull();
      answer = REQUIRED;
      online();
      await expect.poll(shown).toBe("required");

      updateSessionUser({ twoFactorEnabled: true });
      await expect.poll(shown).toBeNull();
    });

    test("the link goes to Account settings; navigation asks at most once a minute", async () => {
      fixClock();
      const { device, asked } = await open(() => REQUIRED);
      const link = page.getByRole("link", { name: t()("twoFactor.open") });
      await expect.element(link).toHaveAttribute("href", ACCOUNT);
      await userEvent.click(link);
      const back = page.getByRole("link", { name: "Back to the timeline" });
      await expect.element(back).toBeVisible();
      expect(device.location()).toBe(ACCOUNT);
      expect(asked()).toBe(1);
      expect(shown()).toBe("required");

      vi.setSystemTime(Date.now() + ANNOUNCEMENT_REFETCH_MS);
      await userEvent.click(back);
      await expect.poll(asked).toBe(2);
    });

    test("on already, it never shows, whatever an old answer says", async () => {
      const { device } = await open(() => REQUIRED, { ...TEST_USER, twoFactorEnabled: true });
      await device.settle();
      expect(shown()).toBeNull();
    });
  });
});

describe("search full notice", () => {
  // Told to a group's owners and admins on its pages, from the texts on their device.

  const OTHER = { id: "5d0c7a4e-91b2-4c3f-8e6a-2b7f1d9c0e34", name: "Ellery Family" };
  const paper = fx.paperwork({ title: "Visit report" });
  const file = recipientDocument({ kind: "entry", entryId: paper.id });
  const FULL = [paper, file, recipientDocumentText({ id: file.id, text: "a".repeat(GROUP_TEXT_LIMIT) })];
  const pageOf = (groupId: string) => appUrls.timeline(groupId);
  const Pages = () => (
    <>
      <Link to={pageOf(TEST_GROUP.id)}>First group</Link>
      <Link to={pageOf(OTHER.id)}>Other group</Link>
    </>
  );
  const open = (role: GroupRole) =>
    renderWithDevice({
      route: { ...PROBE, module: { default: Pages } },
      url: pageOf(TEST_GROUP.id),
      frame: true,
      role,
      fixtures: [
        FULL,
        fx.group(OTHER),
        fx.recipient({ id: newId(), groupId: OTHER.id }),
        fx.member({ userId: TEST_USER.id, groupId: OTHER.id, role: "owner" }),
      ],
    });
  const notice = () =>
    document.querySelector<HTMLElement>('[data-region="announcement"] [data-search-full]')?.dataset
      .searchFull;
  const go = (to: "First group" | "Other group") => userEvent.click(page.getByRole("link", { name: to }));
  const write = (device: Awaited<ReturnType<typeof open>>, sql: string, id: string) =>
    device.db.powersync.execute(sql, [id]);
  const DELETED = "2027-06-09T12:00:00.000000Z";

  test("an admin sees it with the way to the files, on that group's pages alone; closed, it stays away until the group had room and filled again", async () => {
    const device = await open("admin");
    await expect.poll(notice).toBe(TEST_GROUP.id);
    await expect
      .element(page.getByRole("link", { name: textOf(frame)("searchFull.files") }))
      .toHaveAttribute("href", appUrls.mostWords(TEST_GROUP.id));
    await go("Other group");
    await expect.poll(notice).toBeUndefined();
    await go("First group");
    await expect.poll(notice).toBe(TEST_GROUP.id);
    await userEvent.click(page.getByRole("button", { name: textOf(common)("kit.dismiss") }));
    expect(notice()).toBeUndefined();
    await go("Other group");
    await go("First group");
    await device.settle();
    expect(notice()).toBeUndefined();
    await write(device, `UPDATE recipient_document SET deleted_at = '${DELETED}' WHERE id = ?`, file.id);
    await device.settle();
    await write(device, "UPDATE recipient_document SET deleted_at = NULL WHERE id = ?", file.id);
    await expect.poll(notice).toBe(TEST_GROUP.id);
  });

  test("an owner's goes by itself as the file's entry is deleted", async () => {
    const device = await open("owner");
    await expect.poll(notice).toBe(TEST_GROUP.id);
    await write(device, `UPDATE timeline_entry SET deleted_at = '${DELETED}' WHERE id = ?`, paper.id);
    await expect.poll(notice).toBeUndefined();
  });

  test("a caretaker isn't told", async () => {
    const device = await open("caretaker");
    await device.settle();
    expect(notice()).toBeUndefined();
  });
});

describe("update notice", () => {
  // The update notice (a toast from the frame, no time limit): a new service
  // worker has installed and waits; Reload asks it to take over
  // (lib/app-shell/serviceWorker.ts).

  const show = (width?: number) =>
    renderWithDevice({
      route: PROBE,
      url: `/app/groups/${TEST_GROUP.id}/timeline`,
      frame: true,
      width,
      fixtures: [fx.note({ text: "Slept well" })],
    });

  const rect = (selector: string) => document.querySelector(selector)?.getBoundingClientRect();

  /** A waiting worker that records what the page posts to it (it never activates). */
  const fakeWaiting = () =>
    Object.assign(new EventTarget(), {
      state: "installed",
      postMessage: vi.fn(),
    }) as unknown as WaitingWorker & {
      postMessage: ReturnType<typeof vi.fn>;
    };

  afterEach(() => waitingWorker.set(null));

  describe("the update notice", () => {
    test("is hidden while no new version waits; shows when one is waiting and goes when it is gone; Reload posts skip-waiting", async () => {
      await show();
      await expect.element(page.getByText("Slept well")).toBeVisible();
      expect(document.querySelector("[data-update-notice]")).toBeNull();
      const notice = page.getByRole("alertdialog", { name: "A new version is ready" });
      waitingWorker.set(fakeWaiting());
      await expect.element(notice).toBeVisible();
      waitingWorker.set(null);
      await expect.element(notice).not.toBeInTheDocument();

      const worker = fakeWaiting();
      waitingWorker.set(worker);
      await expect.element(notice).toBeVisible();
      await userEvent.click(notice.getByRole("button", { name: "Reload" }));
      expect(worker.postMessage).toHaveBeenCalledWith("skip-waiting");
      // Waiting for the new version to take over: the notice goes, so Reload can't post twice.
      await expect.element(notice).not.toBeInTheDocument();
      expect(worker.postMessage).toHaveBeenCalledTimes(1);
    });

    test("shows on a worker that was already waiting when the frame mounted", async () => {
      waitingWorker.set(fakeWaiting());
      await show();
      await expect.element(page.getByRole("alertdialog")).toBeVisible();
    });

    test("at 420 it sits just above the tab bar, clear of the Jot circle", async () => {
      waitingWorker.set(fakeWaiting());
      await show(420);
      const notice = page.getByRole("alertdialog", { name: "A new version is ready" });
      await expect.element(notice).toBeVisible();
      const bar = rect("nav[data-tab-bar]");
      const circle = rect("[data-tab-bar-jot]");
      expect(bar?.height, "the tab bar").toBeGreaterThan(0);
      const t = notice.element().getBoundingClientRect();
      // The circle rises 9.6px over the bar's top; the toast clears it by a small gap.
      expect(t.bottom).toBeLessThanOrEqual(circle?.top ?? 0);
      expect((bar?.top ?? 0) - t.bottom).toBeGreaterThan(0);
      expect((bar?.top ?? 0) - t.bottom).toBeLessThanOrEqual(24);
    });

    test.each([640])(
      "at %i, with no tab bar, it sits near the bottom edge, beside the corner Jot button",
      async (width) => {
        waitingWorker.set(fakeWaiting());
        await show(width);
        const notice = page.getByRole("alertdialog", { name: "A new version is ready" });
        await expect.element(notice).toBeVisible();
        expect(rect("nav[data-tab-bar]")?.height ?? 0, "the tab bar").toBe(0);
        const t = notice.element().getBoundingClientRect();
        expect(innerHeight - t.bottom).toBeGreaterThan(0);
        expect(innerHeight - t.bottom).toBeLessThanOrEqual(24);

        // A toast as wide as the region allows still stops short of the corner button.
        waitingWorker.set(null);
        await expect.element(notice).not.toBeInTheDocument();
        const id = toast({ message: "A long message ".repeat(12), timeout: null });
        const wide = page.getByRole("alertdialog");
        await expect.element(wide).toBeVisible();
        const w = wide.element().getBoundingClientRect();
        const corner = rect("[data-jot-corner]");
        expect(corner?.width, "the corner Jot button").toBeGreaterThan(0);
        expect(w.right).toBeLessThanOrEqual(corner?.left ?? 0);
        expect(innerHeight - w.bottom).toBeLessThanOrEqual(24);
        dismissToast(id);
      },
    );
  });
});
