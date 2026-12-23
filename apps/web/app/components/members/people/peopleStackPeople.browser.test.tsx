import type { EntryPeopleRead, EntryPerson } from "@caretook/data/domain";
import type { MemberRow } from "~/lib/timeline/timeline.sync";

import { describe, expect, test } from "vitest";
import { PeopleStack } from "./PeopleStack";
import { renderWithDevice } from "../../../../test/device";
import { TEST_GROUP } from "../../../../test/fixtures";
import { found } from "../../../../test/found";

// A collapsed section's people: each person once, however many roles they
// hold. Every name is made up.

const MARK = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1c62";
const members = [
  { user_id: MARK, name: "Mark Delgado", role: "caretaker", image: null },
] satisfies MemberRow[];

let next = 0;
const typed = (name: string): EntryPerson => ({ type: "name", name, linkIds: [`l${++next}`] });
const member = (userId: string): EntryPerson => ({ type: "member", userId, linkIds: [`l${++next}`] });

const STACK = () => document.querySelector<HTMLElement>("[data-people-stack]");
/** The stack's avatars by person, and its count. */
const show = async (roles: EntryPeopleRead["roles"]) => {
  await renderWithDevice({
    element: <PeopleStack read={{ roles, open: [] }} members={members} />,
    url: `/app/groups/${TEST_GROUP.id}/planner`,
    role: "viewer",
  });
  const stack = await found(STACK);
  return {
    avatars: stack.querySelectorAll("[data-person]").length,
    count: stack.querySelector("[data-people-count]")?.textContent,
  };
};

describe("PeopleStack", () => {
  test.each([
    [
      "a typed name in two roles, in any case, shows and counts once",
      typed("Aunt May"),
      typed("aunt may"),
      1,
    ],
    ["two typed names count twice", typed("Aunt May"), typed("Ann Reed"), 2],
    ["a member in two roles shows and counts once", member(MARK), member(MARK), 1],
  ])("%s", async (_, going, driver, people) => {
    expect(
      await show([
        { role: "going", people: [going] },
        { role: "driver", people: [driver] },
      ]),
    ).toEqual({ avatars: people, count: String(people) });
  });

  test("a saved person is named beside the avatars, once, and counts; a deleted one reads Removed provider", async () => {
    const dee = (contactId: string, live: boolean): EntryPerson => ({
      type: "contact",
      contactId,
      contact: live ? { name: "Dee Marsh", type: "neighbor", memberId: null } : null,
      linkIds: [`l${++next}`],
    });
    expect(
      await show([
        { role: "going", people: [member(MARK), dee("c-dee", true)] },
        { role: "driver", people: [dee("c-dee", true), dee("c-gone", false)] },
      ]),
    ).toEqual({ avatars: 1, count: "3" });
    const saved = [...(STACK()?.querySelectorAll("[data-person-saved]") ?? [])];
    expect(saved.map((mark) => mark.getAttribute("aria-label"))).toEqual(["Dee Marsh", "Removed provider"]);
    expect(saved[0]?.textContent).toBe("Dee");
  });
});
