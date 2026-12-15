import type { AdminApi } from "~/.server/admin";
import type { AdminActionResult } from "../adminForms";
import type { AccountActionRequest } from "./accountActions";

import { redirect } from "react-router";
import { deletedSearch } from "../accountDeletion";
import { adminFailure } from "../adminForms";
import { adminUrls } from "../adminUrls";
import {
  accountActionDoneMessage,
  DELETE_RECORDS_WORD,
  isDeleteWord,
  LAST_OWNER_MESSAGE,
  lastOwnerGroups,
} from "./accountActions";

/** Run a posted account action (for the page's server action): what the page says, or where it goes. */
export const runAccountAction = async (
  users: AdminApi["admin"]["users"],
  userId: string,
  req: AccountActionRequest,
): Promise<AdminActionResult | Response> => {
  const target = { userId, reason: req.reason };
  try {
    switch (req.intent) {
      case "disable": {
        const { revoked } = await users.disable(target);
        return { ok: true, message: accountActionDoneMessage("disable", { revoked }) };
      }
      case "enable":
        await users.enable(target);
        return { ok: true, message: accountActionDoneMessage("enable") };
      case "resetTwoFactor": {
        const { revoked } = await users.resetTwoFactor(target);
        return { ok: true, message: accountActionDoneMessage("resetTwoFactor", { revoked }) };
      }
      case "setGroupLimit": {
        const result = await users.setGroupLimit({ ...target, limit: req.limit ?? null });
        return { ok: true, message: accountActionDoneMessage("setGroupLimit", result) };
      }
      case "setRole": {
        const { role } = await users.setRole({ ...target, role: req.role ?? "" });
        return { ok: true, message: accountActionDoneMessage("setRole", { role }) };
      }
      case "delete": {
        const { confirmEmail = "", records = false } = req;
        const deleted = await users.delete({ ...target, confirmEmail, records });
        // The page is gone with the account.
        return redirect(adminUrls.users(deletedSearch(deleted.records)));
      }
      case "deleteRecords": {
        if (!isDeleteWord(req.confirmWord ?? ""))
          return { ok: false, error: `Type ${DELETE_RECORDS_WORD} to delete their records.`, issues: [] };
        const records = await users.deleteRecords(target);
        return { ok: true, message: accountActionDoneMessage("deleteRecords", { records }) };
      }
    }
  } catch (e) {
    const groups = lastOwnerGroups(e);
    if (groups) return { ok: false, error: LAST_OWNER_MESSAGE, issues: [], groups };
    return adminFailure(e);
  }
};
