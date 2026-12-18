import type { AppContinueApp, AppContinueRefusal } from "~/.server/accounts";

import { useState } from "react";
import { Form, useNavigation } from "react-router";
import { auth, common } from "@caretook/data/i18n";
import { Button, CheckField, LINK, Message } from "~/components/ui/plain";
import { useText } from "~/lib/i18n/useText";

/** The app's terms and privacy links, each in a new tab: the continue and invite pages show them alike. */
export function AppTermsLinks({ app }: { app: { termsUrl: string; privacyUrl: string } }) {
  const t = useText(auth);
  return (
    <ul className="space-y-1 text-sm">
      <li>
        <a href={app.termsUrl} target="_blank" rel="noreferrer" className={LINK}>
          {t("appContinue.terms")}
        </a>
      </li>
      <li>
        <a href={app.privacyUrl} target="_blank" rel="noreferrer" className={LINK}>
          {t("appContinue.privacy")}
        </a>
      </li>
    </ul>
  );
}

/**
 * The app's terms: its terms and privacy links, one checkbox, Continue and
 * Cancel. Continue stays disabled until the box is ticked. The form names
 * `userId`, whom the page was loaded for: the server records nothing once
 * someone else is signed in. An expired request's refusal shows the
 * invalid page's words.
 */
export function AppContinueTerms({
  userId,
  app,
  error,
}: {
  userId: string;
  app: AppContinueApp;
  error?: AppContinueRefusal;
}) {
  const t = useText(auth);
  const tc = useText(common);
  const [agreed, setAgreed] = useState(false);
  const busy = useNavigation().state !== "idle";
  return (
    <Form method="post" className="space-y-4" data-app-terms="">
      <input type="hidden" name="forUser" value={userId} />
      <p className="text-sm">{t("appContinue.intro", { app: app.name })}</p>
      <AppTermsLinks app={app} />
      <CheckField
        className="text-sm"
        name="accept"
        checked={agreed}
        onChange={(e) => setAgreed(e.currentTarget.checked)}
        label={t("appContinue.accept", { app: app.name })}
      />
      {error && <Message tone="error">{t(`appContinue.${error}`)}</Message>}
      <div className="flex justify-end gap-2">
        <Button type="submit" name="intent" value="cancel" formNoValidate variant="ghost" disabled={busy}>
          {tc("kit.cancel")}
        </Button>
        <Button
          type="submit"
          name="intent"
          value="continue"
          variant="primary"
          disabled={!agreed}
          busy={busy}
          busyLabel={t("appContinue.continuing")}
        >
          {t("appContinue.continue")}
        </Button>
      </div>
    </Form>
  );
}
