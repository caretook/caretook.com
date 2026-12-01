import { BackLink, EmptyState, LINK } from "~/components/ui";
import { AdminCard } from "../AdminCard";
import type { Route } from "./+types/route";
import type { AdminActionResult } from "../adminForms";

import { Link } from "react-router";
import { requireStaff } from "~/.server/admin";
import { adminFailure } from "../adminForms";
import { adminUrls } from "../adminUrls";
import { AuditEntryList } from "../AuditEntryList";
import { auditSearch } from "../auditFilters";
import { AccountAdminActions } from "./AccountAdminActions";
import { AccountSection, GroupsSection, MailSection, SessionsSection } from "./AccountSections";
import { ACCOUNT_ACTION_CAPABILITY, parseAccountActionForm } from "./accountActions";
import { loadAccountPage } from "./accountPage";
import { DeletedAccount } from "./DeletedAccount";
import { helpDoneMessage, parseHelpForm } from "./helpActions";
import { runAccountAction } from "./runAccountAction";

// /admin/users/:userId: one account for staff: how it
// signs in, its sessions, its groups (each linking to the staff group
// page), recent mail by template and status, and its recent audit entries.
// Opening it records `user.view`. Staff with `users.help` (admin and
// support) can resend the confirmation email, send a password reset and
// sign sessions out, each with a reason. Admins can also disable
// and re-enable it, reset its two-factor, change its staff role and delete
// it (not a staff account), never their own. The Groups
// section shows how many groups it started against its limit;
// staff with `users.limits` (admin and support) can change that limit,
// with a reason. A deleted account's id shows admins when it went and
// Delete their records. Never a group's care data.

const pageTitle = (loaded: Route.MetaArgs["loaderData"]) =>
  !loaded ? "Account" : "deletedAt" in loaded ? "Deleted account" : loaded.page.account.email;

export const meta = ({ loaderData }: Route.MetaArgs) => [
  { title: `${pageTitle(loaderData)} · Caretook admin` },
  { name: "robots", content: "noindex" },
];

export async function loader({ request, params }: Route.LoaderArgs) {
  return loadAccountPage(await requireStaff(request, "users.read"), params.userId);
}

export async function action({ request, params }: Route.ActionArgs): Promise<AdminActionResult | Response> {
  const form = await request.formData();
  const admin = parseAccountActionForm(form);
  if (admin) {
    const { api } = await requireStaff(request, ACCOUNT_ACTION_CAPABILITY[admin.intent]);
    return runAccountAction(api.admin.users, params.userId, admin);
  }
  const { api } = await requireStaff(request, "users.help");
  const help = parseHelpForm(form);
  if (!help) return { ok: false, error: "Something went wrong. Reload and try again.", issues: [] };
  const target = { userId: params.userId, reason: help.reason };
  try {
    let revoked: number | undefined;
    if (help.intent === "resendVerification") await api.admin.users.resendVerification(target);
    else if (help.intent === "sendReset") await api.admin.users.sendReset(target);
    else if (help.intent === "revokeSession")
      await api.admin.users.revokeSession({ ...target, sessionId: help.sessionId ?? "" });
    else revoked = (await api.admin.users.revokeAllSessions(target)).revoked;
    return { ok: true, message: helpDoneMessage(help.intent, revoked) };
  } catch (e) {
    return adminFailure(e);
  }
}

export default function UserPage({ loaderData }: Route.ComponentProps) {
  return (
    <>
      <BackLink to={adminUrls.users()} label="All users" />
      {"deletedAt" in loaderData ? <DeletedAccount {...loaderData} /> : <LiveAccount {...loaderData} />}
    </>
  );
}

function LiveAccount({
  page,
  groupLimit,
  canHelp,
  canDisable,
  canSetRole,
  canDelete,
  canSetLimit,
  isSelf,
  history,
}: Exclude<Route.ComponentProps["loaderData"], { deletedAt: string }>) {
  return (
    <>
      <AccountSection page={page} canHelp={canHelp} />
      <AccountAdminActions
        account={page.account}
        twoFactor={page.signIn.twoFactor}
        canDisable={canDisable}
        canSetRole={canSetRole}
        canDelete={canDelete}
        isSelf={isSelf}
      />
      <SessionsSection page={page} canHelp={canHelp} />
      <GroupsSection page={page} groupLimit={groupLimit} canSetLimit={canSetLimit} />
      <MailSection page={page} />
      {history && (
        <AdminCard id="history" titleSize="base" title="Audit log" data-user-section="history">
          {history.entries.length === 0 ? (
            <EmptyState>Nothing yet.</EmptyState>
          ) : (
            <AuditEntryList entries={history.entries} />
          )}
          {history.count > history.entries.length && (
            <Link
              to={adminUrls.audit(auditSearch({ target: page.account.id }))}
              className={`${LINK} text-sm`}
            >
              All {history.count.toLocaleString("en-US")} entries
            </Link>
          )}
        </AdminCard>
      )}
    </>
  );
}
