import type { MemberDetailRow } from "../care-groups/members.sync";
import type { ListedProvider } from "./providerDirectory";

import { ENGLISH } from "@caretook/data/i18n";
import { parseSearch } from "@caretook/data/domain";
import { memberContactId } from "@caretook/data/schema";
import { describe, expect, it } from "vitest";
import { groupPeople, peopleList, savedNames, searchPeople, tagsOfPerson } from "./peopleList";
import { directoryChoices, directoryList } from "./providerDirectory";

const contact = (id: string, name: string, over: Partial<ListedProvider> = {}): ListedProvider => ({
  id,
  name,
  type: "person",
  specialty: null,
  placeIds: [],
  status: "current",
  isPrimary: false,
  ...over,
});

const member = (
  userId: string,
  name: string | null,
  over: Partial<MemberDetailRow> & { linked?: ListedProvider[] } = {},
): MemberDetailRow => {
  const { linked = [], ...row } = over;
  return {
    user_id: userId,
    name,
    image: null,
    role: "caretaker",
    created_at: null,
    invited_by: null,
    invited_by_name: null,
    relationship: null,
    contact_phones: null,
    contact_email: null,
    contact_address: null,
    emergency_rank: null,
    is_primary_contact: 0,
    emergency_dropped_at: null,
    share_phones: null,
    share_email: null,
    share_address: null,
    contacts: JSON.stringify(linked.map(({ id, name, type, specialty }) => ({ id, name, type, specialty }))),
    ...row,
  };
};

const GROUP = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1b01";

const clinic = contact("clinic", "Westside Clinic", { type: "practice" });
const doctor = contact("doctor", "Dr. J. Ellis", {
  type: "clinician",
  specialty: "Cardiology",
  placeIds: ["clinic"],
  status: "past",
});
const jordy = contact("jordy", "Jordy", { type: "relative", specialty: "Nephew" });
const bob = contact("bob", "Bob Kowalski", { type: "neighbor" });
const contacts = [clinic, doctor, jordy, bob];
const rows = [
  member("maya", "Maya Chen", { role: "owner", relationship: "Son" }),
  member("jordan", "Jordan Ellis", { linked: [doctor, jordy] }),
  member("new", null, { role: "viewer" }),
];
const people = groupPeople(rows, contacts, { userId: "maya", words: ENGLISH });
const listed = peopleList(people, contacts);
const all = { side: null, q: "", types: [], tags: [] } as const;
const names = (filters: Partial<Parameters<typeof directoryList>[1]>, tags = new Map()) =>
  directoryList(listed, { ...all, side: "people", ...filters }, { tags }).current.map((item) => item.name);

const HEART = { id: "heart", name: "Heart" };
const MOVE = { id: "move", name: "Move" };
const tags = new Map([
  ["doctor", [HEART]],
  ["jordy", [HEART, MOVE]],
]);

describe("the People list", () => {
  it("has members and contacts A to Z, someone with two contacts once and current though one is past", () => {
    expect(names({})).toEqual(["Bob Kowalski", "Jordan Ellis", "Maya Chen", "Member"]);
    expect(directoryList(listed, all)).toMatchObject({ past: [], count: 5 });
  });

  it("finds a member by their name, role, relationship, a contact's name or specialty, and where a contact works", () => {
    for (const q of ["jordan", "jordy", "dr. ellis", "cardio", "nephew", "westside", "caretaker jordy"])
      expect(names({ q }), q).toEqual(["Jordan Ellis"]);
    expect(names({ q: "son owner" })).toEqual(["Maya Chen"]);
  });

  it("narrows by Members, by a linked contact's own kind, and by their tags", () => {
    expect(names({ types: ["member"] })).toEqual(["Jordan Ellis", "Maya Chen", "Member"]);
    expect(names({ types: ["clinician"] })).toEqual(["Jordan Ellis"]);
    expect(names({ types: ["neighbor"] })).toEqual(["Bob Kowalski"]);
    expect(names({ tags: ["move"] }, tags)).toEqual(["Jordan Ellis"]);
    const { type, tag } = directoryChoices(listed, { ...all, side: "people" }, { tags });
    expect([...type].sort()).toEqual(["clinician", "member", "neighbor", "relative"]);
    expect([...tag].sort()).toEqual(["heart", "move"]);
  });

  it("gives a member each of their contacts' tags once, and the names they were saved under", () => {
    const jordan = people[1]!;
    expect(tagsOfPerson(jordan, tags)).toEqual([HEART, MOVE]);
    expect(savedNames(GROUP, jordan)).toEqual(["Dr. J. Ellis", "Jordy"]);
    expect(savedNames(GROUP, { id: "u-jordy", name: "Jordy", contacts: [jordy] })).toEqual([]);
    // One the app made for their notes isn't a name the group saved.
    const made = contact(memberContactId(GROUP, "u-jordy"), "Jordan");
    expect(savedNames(GROUP, { id: "u-jordy", name: "Jordy", contacts: [made] })).toEqual([]);
  });
});

describe("the members a search finds", () => {
  const found = (q: string, { tag = null, matched = [] }: { tag?: string | null; matched?: string[] } = {}) =>
    searchPeople(people, { parsed: parseSearch(q), tag, matched: new Set(matched) }, tags).map((p) => p.id);

  it("are those named, or whose contact the index found", () => {
    expect(found("maya")).toEqual(["maya"]);
    expect(found("jordy")).toEqual(["jordan"]);
    expect(found("parking", { matched: ["doctor"] })).toEqual(["jordan"]);
    expect(found("parking")).toEqual([]);
    expect(found("")).toEqual([]);
  });

  it("with a tag, are only those whose contact carries it", () => {
    expect(found("caretaker", { tag: "move" })).toEqual(["jordan"]);
    expect(found("maya", { tag: "move" })).toEqual([]);
  });
});
