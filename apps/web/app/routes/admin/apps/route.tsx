import { AdminCard } from "../AdminCard";
import type { Route } from "./+types/route";
import type { AdminActionResult } from "../adminForms";
import type { AppSecret } from "./SecretPanel";

import { Form, Link, useNavigation } from "react-router";
import { requireStaff } from "~/.server/admin";
import { Badge, EmptyState, Field, FormFooter, LINK, Message, Notice } from "~/components/ui";
import { formString } from "~/lib/core/form";
import { useSaveOnce } from "~/lib/core/useSaveOnce";
import { adminFailure, issueFor, linesOf } from "../adminForms";
import { adminUrls } from "../adminUrls";
import { SecretPanel } from "./SecretPanel";

// /admin/apps: the apps that sign people in with their Caretook account (name,
// slug, on or off), and (admins) a form to register one. Its client id and
// secret come back once, in a panel that says so. Support reads the list.

export const meta = () => [{ title: "Apps · Caretook admin" }, { name: "robots", content: "noindex" }];

export async function loader({ request }: Route.LoaderArgs) {
  const { api, capabilities } = await requireStaff(request, "apps.read");
  return { apps: await api.admin.app.list(), canManage: capabilities.includes("apps.manage") };
}

export type CreateAppResult = AdminActionResult & { secret?: AppSecret };

export async function action({ request }: Route.ActionArgs): Promise<CreateAppResult> {
  const { api } = await requireStaff(request, "apps.manage");
  const form = await request.formData();
  const field = (name: string) => formString(form, name).trim();
  try {
    const created = await api.admin.app.create({
      name: field("name"),
      slug: field("slug"),
      homeUrl: field("homeUrl"),
      redirectUris: linesOf(formString(form, "redirectUris")),
      termsUrl: field("termsUrl"),
      privacyUrl: field("privacyUrl"),
      termsVersion: Number(field("termsVersion")),
      reason: field("reason"),
    });
    return {
      ok: true,
      message: `${created.app.name} is registered.`,
      secret: { clientId: created.app.clientId, clientSecret: created.clientSecret },
    };
  } catch (e) {
    return adminFailure(e);
  }
}

export default function Apps({ loaderData, actionData }: Route.ComponentProps) {
  const { apps, canManage } = loaderData;
  const { state } = useNavigation();
  const busy = state !== "idle";
  const { submitOnce } = useSaveOnce(state, actionData);
  const issue = (path: string) => issueFor(actionData, path);
  return (
    <>
      <AdminCard id="apps" level={1} title="Apps">
        {apps.length === 0 ? (
          <EmptyState>No apps yet.</EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="table" data-apps="">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Slug</th>
                  <th>State</th>
                </tr>
              </thead>
              <tbody>
                {apps.map((a) => (
                  <tr key={a.id} data-app={a.slug} data-state={a.disabledAt ? "off" : "on"}>
                    <td>
                      <Link to={adminUrls.app(a.id)} className={LINK}>
                        {a.name}
                      </Link>
                    </td>
                    <td className="font-mono">{a.slug}</td>
                    <td>
                      <Badge tone={a.disabledAt ? "warning" : "success"}>{a.disabledAt ? "Off" : "On"}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </AdminCard>

      {actionData?.ok && actionData.secret && <SecretPanel secret={actionData.secret} />}

      {canManage && (
        <AdminCard id="new-app" title="Register an app">
          <Form
            method="post"
            className="flex flex-col gap-1"
            data-admin-form="newApp"
            onSubmit={submitOnce()}
          >
            <div className="grid gap-x-4 sm:grid-cols-2">
              <Field kind="input" label="Name" error={issue("name")}>
                {(control) => <input {...control} name="name" maxLength={100} required />}
              </Field>
              <Field
                kind="input"
                label="Slug"
                help="Lower-case letters, digits and hyphens. It can't change."
                error={issue("slug")}
              >
                {(control) => <input {...control} name="slug" maxLength={60} required />}
              </Field>
              <Field kind="input" label="Home address" error={issue("homeUrl")}>
                {(control) => <input {...control} name="homeUrl" type="url" required />}
              </Field>
              <Field kind="input" label="Terms link" error={issue("termsUrl")}>
                {(control) => <input {...control} name="termsUrl" type="url" required />}
              </Field>
              <Field kind="input" label="Privacy link" error={issue("privacyUrl")}>
                {(control) => <input {...control} name="privacyUrl" type="url" required />}
              </Field>
              <Field
                kind="input"
                label="Terms version"
                help="People accept each version. Raise it later to ask again."
                error={issue("termsVersion")}
              >
                {(control) => (
                  <input
                    {...control}
                    name="termsVersion"
                    type="number"
                    min={1}
                    step={1}
                    defaultValue={1}
                    required
                  />
                )}
              </Field>
            </div>
            <Field
              kind="textarea"
              label="Redirect addresses"
              help="One per line. Where people may be sent back after signing in."
              error={issue("redirectUris")}
            >
              {(control) => <textarea {...control} name="redirectUris" rows={3} required />}
            </Field>
            <Field
              kind="input"
              label="Reason"
              help="Why you're registering it. Goes in the audit log."
              error={issue("reason")}
            >
              {(control) => <input {...control} name="reason" maxLength={500} required />}
            </Field>
            {actionData && !actionData.ok && !actionData.issues.length && (
              <Message tone="error">{actionData.error}</Message>
            )}
            {actionData?.ok && <Notice tone="success">{actionData.message}</Notice>}
            <FormFooter align="start" submitLabel="Register app" busy={busy} />
          </Form>
        </AdminCard>
      )}
    </>
  );
}
