import { describe, expect, test } from "vitest";
import { activeWords } from "../i18n/useWords";
import { bookletPageState } from "./bookletLink";
import { bookletOriginFromState } from "./bookletOrigin";

const G = "g1";
const HOME = `/app/groups/${G}`;
const from = (url: string) => bookletOriginFromState(G, bookletPageState(url), activeWords());

describe("bookletOriginFromState", () => {
  test.each([
    ["timeline?kind=note", "Timeline"],
    ["planner", "Planner"],
    ["planner/tags", "Tags"],
    ["todos", "Todos"],
    ["contacts?q=west", "Contacts"],
    ["medications/list", "Medications"],
    ["medications/schedule", "Schedule"],
    ["medications/passes", "Med times"],
    ["medications/print", "Medication list"],
    ["medications/print/week", "Medication chart"],
    ["profile", "Profile"],
    ["profile/print", "Emergency sheet"],
    ["periods", "Care periods"],
    ["search?q=iron", "Search"],
    ["setup/contacts", "Set up"],
    ["settings", "Group settings"],
  ])("names %s, with its search", (path, label) => {
    expect(from(`${HOME}/${path}`)).toEqual({ url: `${HOME}/${path}`, label });
  });

  test("the account's settings list, whose header has the group menu too", () => {
    expect(from("/app/settings")).toEqual({ url: "/app/settings", label: "Settings" });
  });

  test("none for a record's own page, another group's or site's, or a state with no page", () => {
    for (const path of ["contacts/p1", "todos/t1", "medications/m1", "entries/e1", "periods/c1"])
      expect(from(`${HOME}/${path}`), path).toBeNull();
    expect(from("/app/groups/g2/timeline")).toBeNull();
    expect(from("//evil.example/app/groups/g1/timeline")).toBeNull();
    expect(from("https://evil.example/app/groups/g1/timeline")).toBeNull();
    expect(bookletOriginFromState(G, null, activeWords())).toBeNull();
    expect(bookletOriginFromState(G, { bookletFrom: 3 }, activeWords())).toBeNull();
  });
});
