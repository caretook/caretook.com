import { AdminCard } from "../AdminCard";
import type { Route } from "./+types/route";
import type { AdminActionResult } from "../adminForms";

import { Form, useNavigation } from "react-router";
import { requireStaff } from "~/.server/admin";
import { useCopyLink } from "~/components/entry";
import { BackLink, Badge, Button, Field, FormFooter, Message, Notice } from "~/components/ui";
import { accountUrls } from "~/lib/auth/accountUrls";
import { formString } from "~/lib/core/form";
import { adminFailure, issueFor, linesOf } from "../adminForms";
import { adminUrls } from "../adminUrls";
import { SecretPanel } from "../apps/SecretPanel";

// /admin/apps/:appId: one app. Staff with `apps.read` see it; admins edit its
// fields, upload its logo, name its admins by email, rotate its secret (shown
// once) and turn it off or on, each with a reason in the audit log. It shows
// the app's invites page address, to hand to its admins.

export const meta = () => [{ title: "App · Caretook admin" }, { name: "robots", content: "noindex" }];

export async function loader({ request, params }: Route.LoaderArgs) {
  const { api, capabilities } = await requireStaff(request, "apps.read");
  const found = await api.admin.app.get({ appId: params.appId });
  const invitesUrl = new URL(accountUrls.appInvites(found.app.slug), request.url).href;
  return { ...found, invitesUrl, canManage: capabilities.includes("apps.manage") };
}

// A rotation returns the new secret only; the page pairs it with the loaded app's client id.
export type AppActionResult = AdminActionResult & { intent?: string; clientSecret?: string };

export async function action({ request, params }: Route.ActionArgs): Promise<AppActionResult> {
  const { api } = await requireStaff(request, "apps.manage");
  const form = await request.formData();
  const field = (name: string) => formString(form, name).trim();
  const intent = field("intent");
  const appId = params.appId;
  const reason = field("reason");
  const done = (message: string, clientSecret?: string): AppActionResult => ({
    ok: true,
    message,
    intent,
    clientSecret,
  });
  try {
    if (intent === "update") {
      await api.admin.app.update({
        appId,
        name: field("name"),
        homeUrl: field("homeUrl"),
        redirectUris: linesOf(formString(form, "redirectUris")),
        termsUrl: field("termsUrl"),
        privacyUrl: field("privacyUrl"),
        termsVersion: Number(field("termsVersion")),
        reason,
      });
      return done("Saved.");
    }
    if (intent === "logo") {
      const file = form.get("logo");
      const logo = file instanceof File && file.size > 0 ? file : null;
      await api.admin.app.setLogo({ appId, logo, reason });
      return done(logo ? "Logo saved." : "Logo removed.");
    }
    if (intent === "admins") {
      await api.admin.app.setAdmins({ appId, emails: linesOf(formString(form, "emails")), reason });
      return done("Admins saved.");
    }
    if (intent === "rotate") {
      const rotated = await api.admin.app.rotateSecret({ appId, reason });
      return done("The secret is replaced. The old one no longer works.", rotated.clientSecret);
    }
    if (intent === "disable") {
      await api.admin.app.disable({ appId, reason });
      return done("The app is off.");
    }
    if (intent === "enable") {
      await api.admin.app.enable({ appId, reason });
      return done("The app is on.");
    }
    return { ok: false, error: "Something went wrong. Reload and try again.", issues: [] };
  } catch (e) {
    return { ...adminFailure(e), intent };
  }
}

const REASON_HELP = "Why you're changing it. Goes in the audit log.";
const HOME_HELP =
  "It must start Sign in with Caretook for someone signed out: people who have just signed up from an invite arrive there signed out.";

/** The app's invites page address, where its admins invite people, with Copy. */
function InvitesAddress({ url }: { url: string }) {
  // Copy copies the address shown, built once by the loader.
  const { copy, feedback } = useCopyLink(url);
  return (
    <>
      <dt className="text-muted">Invites page</dt>
      <dd className="relative flex flex-wrap items-center gap-2">
        <span className="break-all select-all" data-app-invites-url="">
          {url}
        </span>
        <Button size="sm" variant="ghost" onClick={copy}>
          Copy
        </Button>
        {feedback}
      </dd>
    </>
  );
}

export default function AppPage({ loaderData, actionData }: Route.ComponentProps) {
  const { app, redirectUris, admins, invitesUrl, canManage } = loaderData;
  const { state, formData } = useNavigation();
  const sending = (intent: string) => state !== "idle" && formData?.get("intent") === intent;
  const result = (intent: string) => (actionData?.intent === intent ? actionData : undefined);
  const issue = (intent: string, path: string) => issueFor(result(intent), path);
  const feedback = (intent: string) => {
    const r = result(intent);
    if (!r) return null;
    if (!r.ok) return r.issues.length ? null : <Message tone="error">{r.error}</Message>;
    return <Notice tone="success">{r.message}</Notice>;
  };
  const reasonField = (intent: string) => (
    <Field kind="input" label="Reason" help={REASON_HELP} error={issue(intent, "reason")}>
      {(control) => <input {...control} name="reason" maxLength={500} required />}
    </Field>
  );
  const clientSecret = actionData?.ok ? actionData.clientSecret : undefined;
  return (
    <>
      <BackLink to={adminUrls.apps()} label="Apps" />
      <AdminCard
        id="app"
        level={1}
        title={app.name}
        actions={
          <Badge tone={app.disabledAt ? "warning" : "success"} data-app-state={app.disabledAt ? "off" : "on"}>
            {app.disabledAt ? "Off" : "On"}
          </Badge>
        }
      >
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 text-sm">
          <dt className="text-muted">Slug</dt>
          <dd className="font-mono">{app.slug}</dd>
          <dt className="text-muted">Client id</dt>
          <dd className="font-mono break-all">{app.clientId}</dd>
          <dt className="text-muted">Terms version</dt>
          <dd>{app.termsVersion}</dd>
          <InvitesAddress url={invitesUrl} />
        </dl>
      </AdminCard>

      {clientSecret && <SecretPanel secret={{ clientId: app.clientId, clientSecret }} />}

      <AdminCard id="app-details" title="Details">
        {canManage ? (
          <Form
            key={app.updatedAt}
            method="post"
            className="flex flex-col gap-1"
            data-admin-form="appDetails"
          >
            <input type="hidden" name="intent" value="update" />
            <div className="grid gap-x-4 sm:grid-cols-2">
              <Field kind="input" label="Name" error={issue("update", "name")}>
                {(control) => (
                  <input {...control} name="name" maxLength={100} defaultValue={app.name} required />
                )}
              </Field>
              <Field kind="input" label="Home address" help={HOME_HELP} error={issue("update", "homeUrl")}>
                {(control) => (
                  <input {...control} name="homeUrl" type="url" defaultValue={app.homeUrl} required />
                )}
              </Field>
              <Field kind="input" label="Terms link" error={issue("update", "termsUrl")}>
                {(control) => (
                  <input {...control} name="termsUrl" type="url" defaultValue={app.termsUrl} required />
                )}
              </Field>
              <Field kind="input" label="Privacy link" error={issue("update", "privacyUrl")}>
                {(control) => (
                  <input {...control} name="privacyUrl" type="url" defaultValue={app.privacyUrl} required />
                )}
              </Field>
              <Field
                kind="input"
                label="Terms version"
                help="Raising it asks everyone to accept the terms again."
                error={issue("update", "termsVersion")}
              >
                {(control) => (
                  <input
                    {...control}
                    name="termsVersion"
                    type="number"
                    min={app.termsVersion}
                    defaultValue={app.termsVersion}
                    required
                  />
                )}
              </Field>
            </div>
            <Field
              kind="textarea"
              label="Redirect addresses"
              help="One per line."
              error={issue("update", "redirectUris")}
            >
              {(control) => (
                <textarea
                  {...control}
                  name="redirectUris"
                  rows={3}
                  defaultValue={redirectUris.join("\n")}
                  required
                />
              )}
            </Field>
            {reasonField("update")}
            {feedback("update")}
            <FormFooter align="start" submitLabel="Save" busy={sending("update")} busyLabel="Saving…" />
          </Form>
        ) : (
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 text-sm" data-app-details="">
            <dt className="text-muted">Home address</dt>
            <dd className="break-all">
              {app.homeUrl}
              <span className="text-muted block">{HOME_HELP}</span>
            </dd>
            <dt className="text-muted">Terms link</dt>
            <dd className="break-all">{app.termsUrl}</dd>
            <dt className="text-muted">Privacy link</dt>
            <dd className="break-all">{app.privacyUrl}</dd>
            <dt className="text-muted">Redirect addresses</dt>
            <dd className="break-all whitespace-pre-line">{redirectUris.join("\n")}</dd>
          </dl>
        )}
      </AdminCard>

      <AdminCard id="app-logo" title="Logo">
        {app.hasLogo && (
          <img
            src={`/accounts/${encodeURIComponent(app.slug)}/logo`}
            alt={`${app.name} logo`}
            className="max-h-16 w-auto self-start"
          />
        )}
        {!app.hasLogo && <p className="text-muted text-sm">No logo yet.</p>}
        {canManage && (
          <Form
            method="post"
            encType="multipart/form-data"
            className="flex flex-col gap-1"
            data-admin-form="appLogo"
          >
            <input type="hidden" name="intent" value="logo" />
            <Field
              kind="input"
              label="Logo file"
              help="PNG, JPEG or WebP, at most 256 KB. Empty removes the logo."
              error={issue("logo", "logo")}
            >
              {(control) => (
                <input {...control} name="logo" type="file" accept="image/png,image/jpeg,image/webp" />
              )}
            </Field>
            {reasonField("logo")}
            {feedback("logo")}
            <FormFooter align="start" submitLabel="Save logo" busy={sending("logo")} busyLabel="Saving…" />
          </Form>
        )}
      </AdminCard>

      <AdminCard id="app-admins" title="Admins">
        {canManage ? (
          <Form
            method="post"
            className="flex flex-col gap-1"
            data-admin-form="appAdmins"
            key={admins.map((a) => a.id).join()}
          >
            <input type="hidden" name="intent" value="admins" />
            <Field
              kind="textarea"
              label="Admin emails"
              help="One account email per line. They can invite people to the app."
              error={issue("admins", "emails")}
            >
              {(control) => (
                <textarea
                  {...control}
                  name="emails"
                  rows={3}
                  defaultValue={admins.map((a) => a.email).join("\n")}
                />
              )}
            </Field>
            {reasonField("admins")}
            {feedback("admins")}
            <FormFooter
              align="start"
              submitLabel="Save admins"
              busy={sending("admins")}
              busyLabel="Saving…"
            />
          </Form>
        ) : admins.length === 0 ? (
          <p className="text-muted text-sm">No admins yet.</p>
        ) : (
          <ul className="text-sm" data-app-admins="">
            {admins.map((a) => (
              <li key={a.id}>{a.email}</li>
            ))}
          </ul>
        )}
      </AdminCard>

      {canManage && (
        <>
          <AdminCard id="app-secret" title="Secret">
            <Form method="post" className="flex flex-col gap-1" data-admin-form="appRotate">
              <input type="hidden" name="intent" value="rotate" />
              <p className="text-muted text-sm">A new secret replaces the old one at once.</p>
              {reasonField("rotate")}
              {feedback("rotate")}
              <FormFooter
                align="start"
                submitLabel="Rotate secret"
                busy={sending("rotate")}
                busyLabel="Rotating…"
              />
            </Form>
          </AdminCard>

          <AdminCard id="app-power" title={app.disabledAt ? "Turn on" : "Turn off"}>
            <Form method="post" className="flex flex-col gap-1" data-admin-form="appPower">
              <input type="hidden" name="intent" value={app.disabledAt ? "enable" : "disable"} />
              <p className="text-muted text-sm">
                {app.disabledAt ? "Its sign-ins work again." : "Its sign-ins stop and its tokens end."}
              </p>
              {reasonField(app.disabledAt ? "enable" : "disable")}
              {feedback(app.disabledAt ? "enable" : "disable")}
              <div>
                <Button
                  type="submit"
                  variant={app.disabledAt ? "primary" : "dangerQuiet"}
                  busy={sending("enable") || sending("disable")}
                >
                  {app.disabledAt ? "Turn on" : "Turn off"}
                </Button>
              </div>
            </Form>
          </AdminCard>
        </>
      )}
    </>
  );
}
