import type { EntryPeopleRead, EntryPerson } from "@caretook/data/domain";
import type { EntryMemberRole } from "@caretook/data/schema";

import { customRole } from "@caretook/data/domain";
import { entryMembers as words } from "@caretook/data/i18n";
import { entryMemberId } from "@caretook/data/schema";
import { expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { toEntryMemberLink } from "~/lib/timeline/entryMembers.sync";
import { PeopleSummary } from "./PeopleSummary";
import { renderWithDevice } from "../../../../test/device";
import { entryMember, fx, hoursAgo, TEST_GROUP, TEST_USER } from "../../../../test/fixtures";
import { getByCss } from "../../../../test/locators";

// A group's own role on the summary: its name on the chips and the claim, and
// giving back a claim of it. The read is given, with the role in it.

const ROLE_ID = "5f2d8c14-7a3b-4e69-9d01-c4b7e2a86f35";
const ROLE = customRole(ROLE_ID);
// Built-ins alone are typed on a row and on who holds a role.
const AS_ROW = ROLE as string as EntryMemberRole;
const VISIT = fx.event({ title: "Dialysis", occurredAt: hoursAgo(-24) });
const MINE = entryMember(VISIT.id, AS_ROW, { userId: TEST_USER.id }, { claimed: 1 });
const MINE_ID = entryMemberId(VISIT.id, ROLE, TEST_USER.id);
const NAMES = new Map([[ROLE_ID, "Interpreter"]]);
const members = [{ user_id: TEST_USER.id, name: TEST_USER.name, role: "viewer", image: null }];

const me: EntryPerson = { type: "member", userId: TEST_USER.id, linkIds: [MINE_ID] };
const read = (held: boolean): EntryPeopleRead => ({
  roles: held ? [{ role: AS_ROW, people: [me] }] : [],
  needed: { read: new Set([ROLE]), stored: new Set([ROLE]) },
  open: held ? [] : [{ role: ROLE, stored: ROLE }],
  holds: () => held,
  openWithout: () => [ROLE],
  links: held ? [toEntryMemberLink(MINE.row as Parameters<typeof toEntryMemberLink>[0])] : [],
  needs: [{ role: ROLE }],
});
const show = (held: boolean, roleNames?: ReadonlyMap<string, string>) =>
  renderWithDevice({
    element: <PeopleSummary entryId={VISIT.id} read={read(held)} members={members} roleNames={roleNames} />,
    url: `/app/groups/${TEST_GROUP.id}/planner`,
    role: "viewer",
    fixtures: held ? [VISIT, MINE] : [VISIT],
  });
const withRole = (text: string, role: string) => text.replace("{{role}}", role);

test.each([
  ["its name", NAMES, "Interpreter"],
  ["Role while its name isn't known", undefined, words.text.roles.unknown],
])("an open one reads %s", async (_, names, word) => {
  await show(false, names);
  await expect.element(page.getByText(withRole(words.text.need.open, word))).toBeVisible();
  const claim = page.getByRole("button", { name: withRole(words.text.claim.label, word) });
  await expect.element(claim).toBeVisible();
});

test("a claim of it is given back, and the toast names it", async () => {
  const device = await show(true, NAMES);
  await expect.element(page.getByRole("list", { name: "Interpreter" })).toBeVisible();
  await userEvent.click(getByCss(`[data-chip="${MINE_ID}"] button`));
  await expect.poll(() => device.query("SELECT id FROM timeline_entry_member")).toEqual([]);
  const said = withRole(words.text.claim.released, "Interpreter");
  await expect.element(page.getByRole("alertdialog", { name: said })).toBeVisible();
});
