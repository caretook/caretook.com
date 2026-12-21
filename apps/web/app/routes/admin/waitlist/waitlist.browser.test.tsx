import type { ApiOutputs } from "~/lib/core/rpc";
import type { LoaderArgs } from "../../../../test/device";

import { describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { openAdmin, postedForms } from "../adminWorld";
import * as waitlist from "./route";
import { pageCount, parseWaitlistSearch } from "./waitlistFilters";

// /admin/waitlist (groups.mjs step 8, on loader data): the filters live in
// the URL, the count says how many match, rows are as the API orders them
// (newest first) with what each visitor typed, and Export CSV carries
// exactly the list's filters. Staff who make access codes get Send invite
// on each row, then Invited with the date and Send again. Which rows match, the order, paging and the
// export holding exactly those rows are
// packages/api/src/waitlistAdmin.int.test.ts's; the CSV's escaping,
// formula defusing and file name are waitlistCsv.test.ts's; the filters'
// parsing is waitlistFilters.test.ts's; what an invite makes and mails is
// waitlistAdmin.int.test.ts's.

type Entry = ApiOutputs["admin"]["waitlist"]["list"]["entries"][number];

let n = 0;
const entry = (v: Partial<Entry> & Pick<Entry, "email">): Entry => ({
  id: `5a7d0c00-0000-4000-8000-0000000a${String(++n).padStart(4, "0")}`,
  firstName: "Robin",
  caringFor: "parent",
  heardFrom: null,
  source: { page: "/", utmSource: "flyer" },
  createdAt: "2026-10-01T12:00:00.000Z",
  invitedAt: null,
  invite: null,
  ...v,
});

const ENTRIES = [
  entry({ email: "wl3@example.com", createdAt: "2026-11-05T12:00:00.000Z", heardFrom: "=1+1" }),
  entry({
    email: "wl2.example@example.com",
    caringFor: "spouse",
    source: { page: "/features", utmSource: "flyer" },
    createdAt: "2026-10-20T12:00:00.000Z",
  }),
  entry({ email: "wl1.someone@example.com", heardFrom: 'A friend, "Jo"\nat church' }),
];

/** This test's rows: ENTRIES, which an invite marks. */
let rows: Entry[] = [];

/** The API's answer for the URL's filters: by who they care for and the date range. */
const waitlistData = ({ url }: LoaderArgs, canInvite: boolean) => {
  const { filter, page: at } = parseWaitlistSearch(url.search);
  const found = rows.filter(
    (e) =>
      (!filter.caringFor || e.caringFor === filter.caringFor) &&
      (!filter.from || e.createdAt.slice(0, 10) >= filter.from) &&
      (!filter.to || e.createdAt.slice(0, 10) <= filter.to),
  );
  return {
    entries: found,
    count: found.length,
    page: at,
    pageSize: 50,
    filter,
    pages: pageCount(found.length, 50),
    canInvite,
  };
};

const INVITED_AT = "2026-12-17T10:00:00.000Z";

/** The action as the API answers it: the posted entry is now invited. */
const invited = () =>
  postedForms((form) => {
    const id = form.get("id");
    rows = rows.map((e) => (e.id === id ? { ...e, invitedAt: INVITED_AT, invite: "unused" as const } : e));
    const sent = rows.find((e) => e.id === id);
    return { ok: true, message: `Sent an invite to ${sent?.email}.` };
  });

const open = (
  url = "/admin/waitlist",
  {
    canInvite = false,
    actionResult,
    entries = ENTRIES,
  }: { canInvite?: boolean; actionResult?: unknown; entries?: Entry[] } = {},
) => {
  rows = entries.map((e) => ({ ...e }));
  return openAdmin({
    routes: {
      path: "/admin/waitlist",
      module: waitlist,
      loaderData: (args: LoaderArgs) => waitlistData(args, canInvite),
      actionResult,
    },
    url,
  });
};

const shown = () =>
  [...document.querySelectorAll<HTMLElement>("[data-waitlist] tbody tr")].map((tr) => tr.dataset.entry);

describe("/admin/waitlist", () => {
  test("everyone, newest first, with what they typed; filters go in the URL and narrow the count and the export", async () => {
    const device = await open();
    await expect.element(page.getByRole("status")).toHaveTextContent("3 people on the waitlist.");
    expect(shown()).toEqual(["wl3@example.com", "wl2.example@example.com", "wl1.someone@example.com"]);
    const first = document.querySelector('[data-entry="wl1.someone@example.com"]')!;
    expect([...first.querySelectorAll("td")].map((td) => td.textContent)).toEqual([
      "Oct 1, 2026, 12:00 PM UTC",
      "wl1.someone@example.com",
      "Robin",
      "A parent",
      'A friend, "Jo"\nat church',
      "/ · flyer",
    ]);
    await expect
      .element(page.getByRole("link", { name: "Export CSV" }))
      .toHaveAttribute("href", "/admin/waitlist/export");

    await userEvent.selectOptions(page.getByLabelText("Cares for"), "parent");
    await userEvent.fill(page.getByLabelText("Joined from"), "2026-10-01");
    await userEvent.fill(page.getByLabelText("Joined to"), "2026-10-31");
    await userEvent.click(page.getByRole("button", { name: "Filter" }));
    await expect.element(page.getByRole("status")).toHaveTextContent("1 person matches.");
    expect(new URLSearchParams(device.location().split("?")[1]).get("caringFor")).toBe("parent");
    expect(shown()).toEqual(["wl1.someone@example.com"]);
    await expect
      .element(page.getByRole("link", { name: "Export CSV" }))
      .toHaveAttribute("href", "/admin/waitlist/export?from=2026-10-01&to=2026-10-31&caringFor=parent");

    // Clear goes back to everyone.
    await userEvent.click(page.getByRole("link", { name: "Clear" }));
    await expect.element(page.getByRole("status")).toHaveTextContent("3 people on the waitlist.");
  });

  test("nothing matching: no table, and the export is disabled", async () => {
    await open("/admin/waitlist?caringFor=child");
    await expect.element(page.getByRole("status")).toHaveTextContent("0 people match.");
    expect(document.querySelector("[data-waitlist]")).toBeNull();
    await expect
      .element(page.getByRole("link", { name: "Export CSV" }))
      .toHaveAttribute("aria-disabled", "true");
    const link = page.getByRole("link", { name: "Export CSV" }).element();
    expect(getComputedStyle(link).pointerEvents).toBe("none");
    const pressed = vi.fn();
    link.addEventListener("pointerdown", pressed);
    await userEvent.click(link, { force: true });
    expect(pressed).not.toHaveBeenCalled();
  });
});

describe("/admin/waitlist invites", () => {
  test("a writer sends an invite; the row then shows Invited with the date and Send again", async () => {
    const { posts, actionResult } = invited();
    await open("/admin/waitlist", { canInvite: true, actionResult });
    const email = "wl2.example@example.com";
    const row = page.getByRole("row").filter({ hasText: email });
    await expect.element(row.getByRole("button", { name: `Send again to ${email}` })).not.toBeInTheDocument();
    await userEvent.click(row.getByRole("button", { name: `Send invite to ${email}` }));

    await expect.element(row.getByRole("button", { name: `Send again to ${email}` })).toBeVisible();
    expect(row.element().querySelector("[data-invited]")?.getAttribute("data-invited")).toBe(INVITED_AT);
    await expect.element(row.getByText("Not used yet")).toBeVisible();
    await expect.element(row.getByText("Dec 17, 2026", { exact: false })).toBeVisible();
    expect(posts).toEqual([{ id: rows.find((e) => e.email === email)?.id }]);
    // Only that row changed.
    await expect.element(page.getByRole("button", { name: "Send invite to wl3@example.com" })).toBeVisible();
  });

  test("each invited row says whether its invite was used, expired or revoked", async () => {
    const states = ["used", "expired", "revoked"] as const;
    const entries = ENTRIES.map((e, i) => ({ ...e, invitedAt: INVITED_AT, invite: states[i] ?? null }));
    await open("/admin/waitlist", { canInvite: true, entries });

    const badge = (email: string) =>
      page
        .getByRole("row")
        .filter({ hasText: email })
        .getByText(/^(Used|Expired|Revoked|Not used yet)$/);
    await expect.element(badge("wl3@example.com")).toHaveTextContent("Used");
    await expect.element(badge("wl2.example@example.com")).toHaveTextContent("Expired");
    await expect.element(badge("wl1.someone@example.com")).toHaveTextContent("Revoked");
  });

  test("a reader sees no invite control", async () => {
    await open("/admin/waitlist", { canInvite: false });
    await expect.element(page.getByRole("status")).toHaveTextContent("3 people on the waitlist.");
    expect(page.getByRole("button", { name: /Send (invite|again)/ }).elements()).toEqual([]);
  });
});
