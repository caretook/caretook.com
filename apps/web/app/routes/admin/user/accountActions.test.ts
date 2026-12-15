import { describe, expect, it } from "vitest";
import {
  ACCOUNT_ACTION_CAPABILITY,
  ACCOUNT_ACTION_INTENTS,
  accountActionDoneMessage,
  accountDeletionTerms,
  isAccountEmail,
  isDeleteWord,
  lastOwnerGroups,
  parseAccountActionForm,
  RECORDS_GO,
  RECORDS_NOTES,
  RECORDS_STAY,
  ROLE_OPTIONS,
  setGroupLimitCopy,
  setRoleCopy,
} from "./accountActions";
import { accountDeletedMessage, recordsDeletedMessage } from "../accountDeletion";
import { parseHelpForm } from "./helpActions";

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};

describe("parseAccountActionForm", () => {
  it("reads the intent, the trimmed reason and, for a role change only, the role", () => {
    expect(parseAccountActionForm(form({ intent: "disable", reason: " Abuse ", role: "admin" }))).toEqual({
      intent: "disable",
      reason: "Abuse",
    });
    expect(parseAccountActionForm(form({ intent: "setRole", reason: "Hired", role: " support " }))).toEqual({
      intent: "setRole",
      reason: "Hired",
      role: "support",
    });
  });

  it("reads a care group limit, blank for the default", () => {
    expect(
      parseAccountActionForm(form({ intent: "setGroupLimit", reason: "Two families", limit: " 5 " })),
    ).toEqual({ intent: "setGroupLimit", reason: "Two families", limit: 5 });
    expect(parseAccountActionForm(form({ intent: "setGroupLimit", reason: "Back", limit: "" }))).toEqual({
      intent: "setGroupLimit",
      reason: "Back",
      limit: null,
    });
    expect(
      parseAccountActionForm(form({ intent: "setGroupLimit", reason: "x", limit: "lots" }))?.limit,
    ).toBeNaN();
  });

  it("reads a two-factor reset as the reason alone", () => {
    expect(parseAccountActionForm(form({ intent: "resetTwoFactor", reason: " Lost phone " }))).toEqual({
      intent: "resetTwoFactor",
      reason: "Lost phone",
    });
  });

  it("reads a deletion's typed email, and whether the records go too: only when told so", () => {
    const deletion = { intent: "delete", reason: " Wrote in ", confirmEmail: " robin@example.com " };
    const parsed = { intent: "delete", reason: "Wrote in", confirmEmail: "robin@example.com" };
    expect(parseAccountActionForm(form({ ...deletion, records: "true" }))).toEqual({
      ...parsed,
      records: true,
    });
    for (const records of ["false", "", "on"])
      expect(parseAccountActionForm(form({ ...deletion, records }))).toEqual({ ...parsed, records: false });
    expect(parseAccountActionForm(form({ intent: "delete", reason: "x" }))).toEqual({
      intent: "delete",
      reason: "x",
      confirmEmail: "",
      records: false,
    });
  });

  it("reads the word typed to delete a deleted account's records", () => {
    const req = { intent: "deleteRecords", reason: "Wrote in", confirmWord: "DELETE" };
    expect(parseAccountActionForm(form({ ...req, confirmWord: " DELETE " }))).toEqual(req);
  });

  it("leaves help actions to the help parser, and the other way round", () => {
    expect(parseAccountActionForm(form({ intent: "sendReset", reason: "x" }))).toBeNull();
    expect(parseHelpForm(form({ intent: "enable", reason: "x" }))).toBeNull();
    expect(parseAccountActionForm(form({ reason: "x" }))).toBeNull();
  });
});

describe("the admin actions' words", () => {
  it("need their own capability each: admins' for access, users.limits for the group limit", () => {
    for (const intent of ACCOUNT_ACTION_INTENTS) {
      expect(["users.disable", "users.setRole", "users.limits", "users.delete"]).toContain(
        ACCOUNT_ACTION_CAPABILITY[intent],
      );
    }
    expect(ACCOUNT_ACTION_CAPABILITY.setGroupLimit).toBe("users.limits");
    expect(ACCOUNT_ACTION_CAPABILITY.delete).toBe("users.delete");
    expect(ACCOUNT_ACTION_CAPABILITY.deleteRecords).toBe("users.delete");
    expect(ACCOUNT_ACTION_CAPABILITY.resetTwoFactor).toBe("users.disable");
  });

  it("say what happened", () => {
    expect(accountActionDoneMessage("disable", { revoked: 1 })).toBe("Disabled. Signed out of 1 session.");
    expect(accountActionDoneMessage("disable", { revoked: 0 })).toBe("Disabled. Signed out of 0 sessions.");
    expect(accountActionDoneMessage("resetTwoFactor", { revoked: 1 })).toBe(
      "Two-factor is off. Signed out of 1 session.",
    );
    expect(accountActionDoneMessage("resetTwoFactor", { revoked: 3 })).toBe(
      "Two-factor is off. Signed out of 3 sessions.",
    );
    expect(accountActionDoneMessage("enable")).toBe("Re-enabled. They can sign in again.");
    expect(accountActionDoneMessage("setRole", { role: "admin" })).toBe("They're an admin now.");
    expect(accountActionDoneMessage("setRole", { role: "member" })).toBe("They're a member now.");
    expect(accountActionDoneMessage("setGroupLimit", { limit: 5, override: 5 })).toBe(
      "They can start 5 care groups now.",
    );
    expect(accountActionDoneMessage("setGroupLimit", { limit: 1, override: null })).toBe(
      "Back to the default: 1 care group.",
    );
  });

  it("offer Admin, Support and Member, and confirm each", () => {
    expect(ROLE_OPTIONS.map((o) => o.label)).toEqual(["Admin", "Support", "Member"]);
    expect(setRoleCopy("support").title).toBe("Make them Support?");
    expect(setRoleCopy("member").title).toBe("Remove their staff role?");
    expect(setRoleCopy("owner").title).toBe("Remove their staff role?");
  });

  it("confirm a care group limit, or going back to the default", () => {
    expect(setGroupLimitCopy(5).title).toBe("Let them start 5 care groups?");
    expect(setGroupLimitCopy(null)).toMatchObject({
      title: "Use the default limit?",
      confirm: "Use default",
    });
  });
});

describe("deleting an account", () => {
  it("says it's done, with what went", () => {
    const records = { entries: 4, todos: 2, emptied: 1 };
    expect(accountActionDoneMessage("delete", { records })).toBe(accountDeletedMessage(records));
    expect(accountActionDoneMessage("deleteRecords", { records })).toBe(recordsDeletedMessage(records));
    expect(accountActionDoneMessage("delete", { records: null })).toBe(accountDeletedMessage(null));
  });

  it("takes and leaves more with the records, and only then has the notes about them", () => {
    const alone = accountDeletionTerms(false);
    const both = accountDeletionTerms(true);
    expect(both.goes).toEqual([...alone.goes, ...RECORDS_GO]);
    expect(both.stays).toEqual(RECORDS_STAY);
    expect(both.notes).toEqual(RECORDS_NOTES);
    expect(alone.notes).toEqual([]);
    expect(alone.stays).not.toEqual(both.stays);
  });

  it("takes the email with spaces or capitals, and nothing else", () => {
    expect(isAccountEmail(" Robin@Example.com ", "robin@example.com")).toBe(true);
    expect(isAccountEmail("robin@example.co", "robin@example.com")).toBe(false);
    expect(isAccountEmail("", "robin@example.com")).toBe(false);
  });

  it("takes the word DELETE as it is, spaces aside", () => {
    expect(isDeleteWord(" DELETE ")).toBe(true);
    for (const typed of ["", "delete", "DELETED"]) expect(isDeleteWord(typed)).toBe(false);
  });

  it("finds the groups in a last owner's refusal, and in no other error", () => {
    const groups = [{ id: "5a7d0c00-0000-4000-8000-000000000009", name: "Grandma June" }];
    expect(lastOwnerGroups({ data: { code: "accountDeletionService:lastOwner", groups } })).toEqual(groups);
    expect(lastOwnerGroups({ data: { code: "accountAdmin:self", groups } })).toBeUndefined();
    expect(lastOwnerGroups(new Error("down"))).toBeUndefined();
    expect(lastOwnerGroups(null)).toBeUndefined();
  });
});
