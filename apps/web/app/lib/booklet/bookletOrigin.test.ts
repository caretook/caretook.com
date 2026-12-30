import { describe, expect, test } from "vitest";
import {
  carePeriods,
  frame,
  groupSettings,
  medicationPrint,
  medications,
  planner,
  profile,
  search,
  settings,
  setup,
} from "@caretook/data/i18n";
import { activeWords } from "../i18n/useWords";
import { bookletPageState } from "./bookletLink";
import { bookletOriginFromState } from "./bookletOrigin";

const G = "g1";
const HOME = `/app/groups/${G}`;
const from = (url: string) => bookletOriginFromState(G, bookletPageState(url), activeWords());

describe("bookletOriginFromState", () => {
  test.each([
    ["timeline?kind=note", frame.text.sections.timeline],
    ["planner", frame.text.sections.planner],
    ["planner/tags", planner.text.tabs.tags],
    ["todos", planner.text.tabs.todos],
    ["contacts?q=west", frame.text.sections.providers],
    ["medications/list", medications.text.back.list],
    ["medications/schedule", medications.text.back.schedule],
    ["medications/passes", medications.text.back.passes],
    ["medications/print", medicationPrint.text.list.title],
    ["medications/print/week", medicationPrint.text.week.title],
    ["profile", profile.text.print.back],
    ["profile/print", profile.text.print.title],
    ["periods", carePeriods.text.title],
    ["search?q=iron", search.text.title],
    ["setup/contacts", setup.text.meta.setup],
    ["settings", groupSettings.text.title],
  ])("names %s, with its search", (path, label) => {
    expect(from(`${HOME}/${path}`)).toEqual({ url: `${HOME}/${path}`, label });
  });

  test("the account's settings list, whose header has the group menu too", () => {
    for (const url of ["/app/settings", "/app/settings/"])
      expect(from(url)).toEqual({ url, label: settings.text.title });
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
