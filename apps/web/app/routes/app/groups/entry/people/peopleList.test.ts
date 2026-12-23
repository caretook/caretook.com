import type { EntryMemberLink } from "@caretook/data/domain";

import { peopleOf } from "@caretook/data/domain";
import { describe, expect, test } from "vitest";
import { personRows } from "./peopleList";

const ROSA = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1a31";
const GONE = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1a32";
const link = (id: string, role: string, who: { userId?: string; name?: string }): EntryMemberLink => ({
  id,
  role,
  userId: null,
  name: null,
  contactId: null,
  contact: null,
  ...who,
});
const rowsOf = (links: EntryMemberLink[]) =>
  personRows(peopleOf({ kind: "event", createdBy: ROSA }, links, new Set([ROSA])));

describe("personRows", () => {
  test("nobody, no rows", () => expect(rowsOf([])).toEqual([]));

  test("a member in two roles is one row, the roles in display order, with both rows", () => {
    const rows = rowsOf([link("a", "phoneSupport", { userId: ROSA }), link("b", "driver", { userId: ROSA })]);
    expect(rows).toMatchObject([
      { roles: ["driver", "phoneSupport"], person: { type: "member", linkIds: ["b", "a"] } },
    ]);
  });

  test("a typed name in any case is one row, with every row of theirs", () => {
    const rows = rowsOf([
      link("a", "driver", { name: "Aunt May" }),
      link("b", "driver", { name: "aunt may" }),
      link("c", "going", { name: "AUNT MAY" }),
    ]);
    expect(rows).toMatchObject([{ roles: ["going", "driver"], person: { linkIds: ["c", "a", "b"] } }]);
  });

  test("a typed name, a former member and a blank name are each their own, in role order", () => {
    const rows = rowsOf([
      link("a", "driver", { name: " " }),
      link("b", "driver", { userId: GONE }),
      link("c", "going", { name: "Ivo Marsh" }),
    ]);
    expect(rows.map(({ person }) => person.type)).toEqual(["name", "someone", "former"]);
    expect(new Set(rows.map(({ key }) => key)).size).toBe(3);
  });

  test("a logger by default (no row) has no rows to remove", () => {
    const people = peopleOf({ kind: "vital", createdBy: ROSA }, [], new Set([ROSA]));
    expect(personRows(people)).toMatchObject([{ roles: ["measured"], person: { linkIds: [] } }]);
  });
});
