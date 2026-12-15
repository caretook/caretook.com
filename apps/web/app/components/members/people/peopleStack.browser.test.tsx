import type { EntryMemberRole } from "@caretook/data/schema";
import type { MemberRow } from "~/lib/timeline/timeline.sync";

import { readEntryPeople } from "@caretook/data/domain";
import { entryMembers as words } from "@caretook/data/i18n";
import { describe, expect, test } from "vitest";
import { toEntryMemberLink } from "~/lib/timeline/entryMembers.sync";
import { PeopleStack } from "./PeopleStack";
import { renderWithDevice } from "../../../../test/device";
import { entryMember, fx, hoursAgo, TEST_GROUP, TEST_USER } from "../../../../test/fixtures";
import { found } from "../../../../test/found";

// The roles count of an event's people: a role counts once, as filled only
// while a current member or a typed name holds it. Every name is made up.

const MARK = fx.user({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1c62", name: "Mark Delgado" });
const GONE = "3b8d2f61-9c4e-4a7b-b5d0-1e6f8a2c9d43";
const VISIT = fx.event({ title: "Dialysis", occurredAt: hoursAgo(-24) });
const ENTRY = { id: VISIT.id, kind: "event", details: null, createdBy: TEST_USER.id };
const NEEDS: EntryMemberRole[] = ["driver", "phoneSupport"];

const { stack } = words.text;
const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => values[key] ?? "");

const members = [
  { user_id: TEST_USER.id, name: TEST_USER.name, role: "caretaker", image: null },
  { user_id: MARK.id, name: "Mark Delgado", role: "caretaker", image: null },
] satisfies MemberRow[];

type Link = ReturnType<typeof entryMember>;
/** The count and what's needed, for these rows and both roles needed. */
const countOf = async (links: Link[]) => {
  const read = readEntryPeople({
    entry: ENTRY,
    links: links.map(({ row }) => toEntryMemberLink(row as Parameters<typeof toEntryMemberLink>[0])),
    needs: NEEDS.map((role) => ({ role })),
    memberIds: new Set([TEST_USER.id, MARK.id]),
    canNeed: true,
  });
  const device = await renderWithDevice({
    element: <PeopleStack read={read} members={members} count="roles" />,
    url: `/app/groups/${TEST_GROUP.id}/planner`,
    role: "caretaker",
  });
  const count = await found(() => document.querySelector("[data-people-count]"));
  await device.settle();
  return {
    count: count.textContent,
    needed: document.querySelector("[data-people-needed]")?.textContent ?? null,
  };
};
const reads = (filled: number, total: number, needed: number | null) => ({
  count: fill(stack.filled, { filled: `${filled}`, total: `${total}` }),
  needed: needed === null ? null : fill(stack.needed_one, { count: `${needed}` }),
});

describe("the roles count", () => {
  test("a role held only by a former member: open, not filled, and counted once", async () => {
    expect(
      await countOf([
        entryMember(VISIT.id, "driver", { userId: MARK.id }),
        entryMember(VISIT.id, "phoneSupport", { userId: GONE }),
      ]),
    ).toEqual(reads(1, 2, 1));
  });

  test("a role whose typed name is blanked: open, not filled", async () => {
    expect(
      await countOf([
        entryMember(VISIT.id, "driver", { userId: MARK.id }),
        entryMember(VISIT.id, "phoneSupport", { name: "  " }),
      ]),
    ).toEqual(reads(1, 2, 1));
  });

  test("every role filled: all of them, none needed", async () => {
    expect(
      await countOf([
        entryMember(VISIT.id, "driver", { userId: MARK.id }),
        entryMember(VISIT.id, "phoneSupport", { userId: TEST_USER.id }),
      ]),
    ).toEqual(reads(2, 2, null));
  });
});
