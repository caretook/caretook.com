import type { UsableAppInvite } from "./appInviteView";

import { auth, consents, joining } from "@caretook/data/i18n";
import { Form, Link, useNavigation } from "react-router";
import { Button, CheckField, Field, LINK } from "~/components/ui/plain";
import { MIN_PASSWORD_LENGTH } from "~/lib/auth/authMessages";
import { useSubmitOnce } from "~/lib/auth/useSubmitOnce";
import { RichText } from "~/lib/i18n/RichText";
import { useText } from "~/lib/i18n/useText";
import { ErrorMessage } from "../../account/AuthCard";
import { AppTermsLinks } from "../continue/AppContinueTerms";
import { needsConsent } from "./appInviteView";

/**
 * The sign-up form: the invite's address (read only), a name, the password
 * twice, the app's terms and privacy links with one checkbox, and for an
 * `admin` invite the consent to what the group shares; then
 * "Sign in" (`signIn`, back to this page) for an address with an account.
 */
export function AppInviteSignUp({
  invite,
  signIn,
  error,
}: {
  invite: UsableAppInvite;
  signIn: string;
  error?: string;
}) {
  const submitOnce = useSubmitOnce();
  const t = useText(auth);
  const tj = useText(joining);
  const busy = useNavigation().state !== "idle";
  const { app } = invite;
  return (
    <>
      <Form method="post" onSubmit={submitOnce} className="space-y-1" data-invite-form="signUp">
        <input type="hidden" name="intent" value="signUp" />
        <Field kind="input" label={tj("form.email")} help={t("appInvite.addressHelp", { app: app.name })}>
          {(control) => (
            <input
              {...control}
              type="email"
              name="email"
              autoComplete="username"
              value={invite.email}
              readOnly
              aria-readonly="true"
            />
          )}
        </Field>
        <Field kind="input" label={tj("form.name")} required>
          {(control) => <input {...control} name="name" autoComplete="name" maxLength={100} required />}
        </Field>
        <Field
          kind="input"
          label={tj("form.password")}
          required
          help={tj("form.passwordHelp", { min: MIN_PASSWORD_LENGTH })}
        >
          {(control) => (
            <input
              {...control}
              type="password"
              name="password"
              autoComplete="new-password"
              minLength={MIN_PASSWORD_LENGTH}
              required
            />
          )}
        </Field>
        <Field kind="input" label={tj("form.passwordAgain")} required>
          {(control) => (
            <input {...control} type="password" name="confirm" autoComplete="new-password" required />
          )}
        </Field>
        <div className="space-y-2 pt-2">
          <AppTermsLinks app={app} />
          <CheckField
            className="text-sm"
            name="appTerms"
            required
            nativeRequired
            label={t("appContinue.accept", { app: app.name })}
          />
          {needsConsent(invite) && <ConsentBox />}
        </div>
        {error && <ErrorMessage>{error}</ErrorMessage>}
        <Button
          type="submit"
          variant="primary"
          block
          className="mt-2"
          busy={busy}
          busyLabel={t("appInvite.creatingAccount")}
        >
          {t("appInvite.createAccount")}
        </Button>
      </Form>
      <p className="text-center text-sm">
        <RichText
          of={joining}
          k="form.haveAccount"
          parts={{ signIn: <Link to={signIn} className={LINK} /> }}
        />
      </p>
    </>
  );
}

/** The person's consent to what a care group shares, in Caretook's own words, as its invite page asks it. */
export function ConsentBox() {
  const tc = useText(consents);
  return <CheckField className="text-sm" name="consent" required nativeRequired label={tc("join")} />;
}
