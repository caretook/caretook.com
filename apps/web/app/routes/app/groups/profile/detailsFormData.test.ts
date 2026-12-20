import type { InsurancePlan, InsuranceRank } from "@caretook/data/schema";

import { describe, expect, it } from "vitest";
import {
  checkPlans,
  movedRanks,
  nextRank,
  parsePlan,
  parseRecipientContact,
  planIssues,
  takenAfter,
  startingPlans,
  withoutPlan,
  withPlan,
  withPlanBack,
  withRanksBack,
} from "./detailsFormData";

const form = (entries: [string, string][]) => {
  const data = new FormData();
  for (const [name, value] of entries) data.append(name, value);
  return data;
};

const ids = {
  a: "0b6f3c1e-5d1a-4c2e-9a77-3f1d2bc00001",
  b: "0b6f3c1e-5d1a-4c2e-9a77-3f1d2bc00002",
  c: "0b6f3c1e-5d1a-4c2e-9a77-3f1d2bc00003",
  d: "0b6f3c1e-5d1a-4c2e-9a77-3f1d2bc00004",
};
type Key = keyof typeof ids;
const plan = (key: Key, rank: InsuranceRank): InsurancePlan => ({
  id: ids[key],
  rank,
  insurer: `Insurer ${key}`,
  planName: null,
  memberId: `M-${key}`,
  groupNumber: null,
  phone: null,
});
/** Each plan as "a:primary", in the list's order. */
const said = (plans: readonly InsurancePlan[]) =>
  plans.map((p) => `${Object.entries(ids).find(([, id]) => id === p.id)?.[0]}:${p.rank}`);
const THREE = [plan("a", "primary"), plan("b", "secondary"), plan("c", "other")];

describe("parseRecipientContact", () => {
  it("reads the phones (without blank rows) and email, and no address; empty clears", () => {
    const parsed = parseRecipientContact(
      form([
        ["phoneLabel", "Home"],
        ["phoneNumber", " (555) 010-2231 "],
        ["phoneLabel", ""],
        ["phoneNumber", ""],
        ["email", ""],
      ]),
    );
    expect(parsed).toEqual({
      ok: true,
      data: {
        phones: [{ label: "Home", number: "(555) 010-2231" }],
        email: null,
      },
    });
  });

  it("puts a bad number on its row in the form, and a bad email on the email", () => {
    const parsed = parseRecipientContact(
      form([
        ["phoneLabel", ""],
        ["phoneNumber", ""],
        ["phoneLabel", "Home"],
        ["phoneNumber", "call me"],
        ["email", "not an email"],
      ]),
    );
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.issues.map((i) => i.path).sort()).toEqual(["email", "phones.1.number"]);
  });
});

describe("parsePlan", () => {
  it("reads one plan, trimmed, its empty optional fields null", () => {
    const parsed = parsePlan(
      form([
        ["id", ids.a],
        ["rank", "secondary"],
        ["insurer", " Example Mutual "],
        ["memberId", "EM-2"],
        ["planName", ""],
        ["groupNumber", "G-5"],
        ["phone", ""],
      ]),
    );
    expect(parsed).toEqual({
      ok: true,
      data: {
        id: ids.a,
        rank: "secondary",
        insurer: "Example Mutual",
        planName: null,
        memberId: "EM-2",
        groupNumber: "G-5",
        phone: null,
      },
    });
  });

  it("puts an error on each wrong field, an empty required one too", () => {
    const parsed = parsePlan(
      form([
        ["id", ids.a],
        ["rank", "primary"],
        ["phone", "no digits"],
      ]),
    );
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.issues.map((i) => i.path).sort()).toEqual(["insurer", "memberId", "phone"]);
  });
});

describe("planIssues and checkPlans", () => {
  it("an issue on the sheet's plan goes to its field; one on another plan or the list is the sheet's", () => {
    const issues = [
      { path: "insurance.0.insurer", message: "theirs" },
      { path: "insurance.1.memberId", message: "ours" },
    ];
    expect(planIssues(issues, THREE, ids.b)).toEqual({
      own: [{ path: "memberId", message: "ours" }],
      general: "theirs",
    });
    expect(planIssues([{ path: "insurance", message: "Too many" }], THREE, ids.b)).toEqual({
      own: [],
      general: "Too many",
    });
  });

  it("a seventh plan is refused with the list's message", () => {
    const seven = Array.from({ length: 7 }, (_, i) => ({
      ...plan("a", "other"),
      id: ids.a.replace(/.$/, String(i)),
    }));
    const checked = checkPlans(seven, seven[6]!.id);
    expect(checked).toMatchObject({ ok: false, issues: [] });
    if (!checked.ok) expect(checked.error).toContain("6");
  });
});

describe("the list's rules", () => {
  it("a new plan starts primary, then secondary, then other", () => {
    expect(nextRank([])).toBe("primary");
    expect(nextRank([plan("a", "primary")])).toBe("secondary");
    expect(nextRank([plan("a", "secondary")])).toBe("primary");
    expect(nextRank(THREE)).toBe("other");
  });

  it.each<[string, InsurancePlan[], InsurancePlan, string[]]>([
    ["a changed plan swaps ranks", THREE, plan("b", "primary"), ["a:secondary", "b:primary", "c:other"]],
    ["an other plan made primary", THREE, plan("c", "primary"), ["a:other", "b:secondary", "c:primary"]],
    ["a plan made other moves none", THREE, plan("a", "other"), ["a:other", "b:secondary", "c:other"]],
    [
      "a new primary moves the old one to the next free rank",
      [plan("a", "primary")],
      plan("d", "primary"),
      ["a:secondary", "d:primary"],
    ],
    [
      "a new primary with secondary taken",
      THREE,
      plan("d", "primary"),
      ["a:other", "b:secondary", "c:other", "d:primary"],
    ],
    [
      "a new secondary never moves the old one up",
      [plan("b", "secondary")],
      plan("d", "secondary"),
      ["b:other", "d:secondary"],
    ],
  ])("withPlan: %s", (_, plans, changed, after) => {
    expect(said(withPlan(plans, changed))).toEqual(after);
  });

  it("a removed plan comes back at its own rank, or the next one down that's free", () => {
    const rest = withoutPlan(THREE, ids.a);
    expect(said(rest)).toEqual(["b:secondary", "c:other"]);
    expect(said(withPlanBack(rest, THREE[0]!))).toEqual(["b:secondary", "c:other", "a:primary"]);
    const taken = withPlan(rest, plan("d", "primary"));
    expect(said(withPlanBack(taken, THREE[0]!))).toContain("a:other");
    expect(said(withPlanBack([plan("d", "primary")], THREE[0]!))).toEqual(["d:primary", "a:secondary"]);
  });

  it("a swap's ranks go back, around a rank another plan took since", () => {
    const after = withPlan(THREE, plan("b", "primary"));
    const moved = movedRanks(THREE, after);
    expect(moved).toEqual({ [ids.a]: "primary", [ids.b]: "secondary" });
    expect(said(withRanksBack(after, moved))).toEqual(said(THREE));
    // D is primary by now and keeps it, so A can't be; both others still have a rank of their own.
    const since = withPlan(after, plan("d", "primary"));
    const back = withRanksBack(since, moved);
    expect(said(back)).toContain("d:primary");
    expect(checkPlans(back, ids.a).ok).toBe(true);
  });
});

describe("startingPlans and takenAfter", () => {
  it("starts from the newest list the server took while the device shows one on the way to it, else from the device's", () => {
    const before = [plan("a", "primary")];
    const withB = [...before, plan("b", "secondary")];
    const withC = [...withB, plan("c", "other")];
    // B and then C were taken, neither shown in time.
    const afterB = takenAfter(undefined, before, withB);
    const afterC = takenAfter(afterB, before, withC);
    expect(startingPlans(before, afterC)).toBe(withC);
    // B arrives on its own: still on the way to C.
    expect(startingPlans(withB, afterC)).toBe(withC);
    // C arrives, or another member's change does.
    expect(startingPlans(withC, afterC)).toBe(withC);
    const theirs = [plan("d", "primary")];
    expect(startingPlans(theirs, afterC)).toBe(theirs);
    expect(startingPlans(before, undefined)).toBe(before);
  });
});
