import type { StaffCapability } from "@caretook/data/schema";
import type { AdminApi } from "~/.server/admin";

import { ORPCError } from "@orpc/client";

// What an account's page loads (for its server loader): the account, or, for
// admins, that it was deleted and when. Anything else is the plain 404.

/** How many of the account's audit entries the page shows. */
const RECENT_ENTRIES = 10;

type Staff = {
  api: { admin: Pick<AdminApi["admin"], "users" | "audit"> };
  authUser: { id: string };
  capabilities: readonly StaffCapability[];
};

const notFound = () => new Response("Not found", { status: 404 });

const failedWith = (e: unknown, code: string) => e instanceof ORPCError && e.code === code;

export const loadAccountPage = async (staff: Staff, userId: string) => {
  try {
    return await liveAccount(staff, userId);
  } catch (e) {
    // Not an id at all.
    if (failedWith(e, "BAD_REQUEST")) throw notFound();
    if (failedWith(e, "NOT_FOUND")) return deletedAccount(staff, userId);
    throw e;
  }
};

const liveAccount = async ({ api, authUser, capabilities }: Staff, userId: string) => {
  const page = await api.admin.users.get({ userId });
  const groupLimit = await api.admin.users.groupLimit({ userId: page.account.id });
  const history = capabilities.includes("audit.read")
    ? await api.admin.audit.list({ target: page.account.id })
    : null;
  return {
    page,
    groupLimit,
    canHelp: capabilities.includes("users.help"),
    canDisable: capabilities.includes("users.disable"),
    canSetRole: capabilities.includes("users.setRole"),
    canDelete: capabilities.includes("users.delete"),
    canSetLimit: capabilities.includes("users.limits"),
    isSelf: authUser.id === page.account.id,
    history: history ? { count: history.count, entries: history.entries.slice(0, RECENT_ENTRIES) } : null,
  };
};

/** That the account was deleted, for staff who can delete its records; everyone else gets the 404 an unknown id gets. */
const deletedAccount = async ({ api, capabilities }: Staff, userId: string) => {
  const deletedAt = capabilities.includes("users.delete")
    ? await api.admin.users.deletedAt({ userId })
    : null;
  if (!deletedAt) throw notFound();
  return { userId, deletedAt };
};
