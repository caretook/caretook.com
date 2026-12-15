import type { ChangeResult } from "./emailChangeLink";

import { joining } from "@caretook/data/i18n";
import { Button } from "~/components/ui/plain";
import { appUrls } from "~/lib/app-shell/appUrls";
import { accountUrls } from "~/lib/auth/accountUrls";
import { authMessages } from "~/lib/auth/authMessages";
import { useText } from "~/lib/i18n/useText";
import { AuthCard, ErrorMessage, StatusMessage } from "../AuthCard";

/** What an email change's link did, and what's next. */
export function EmailChangeResult({ result }: { result: ChangeResult }) {
  const t = useText(joining);
  if (result.state === "approved") {
    return (
      <AuthCard title={t("verify.changeApprovedHeading")}>
        <StatusMessage>{authMessages.emailChangeApproved}</StatusMessage>
      </AuthCard>
    );
  }
  if (result.state === "changed") {
    return (
      <AuthCard title={t("verify.changedHeading")}>
        <StatusMessage>{authMessages.emailChanged(result.email)}</StatusMessage>
        {result.signedIn ? (
          <Button to={appUrls.home()} variant="primary" block>
            {t("form.continueHome")}
          </Button>
        ) : (
          <Button to={accountUrls.signIn()} variant="primary" block>
            {t("form.signIn")}
          </Button>
        )}
      </AuthCard>
    );
  }
  return (
    <AuthCard title={t("verify.changeHeading")}>
      <ErrorMessage>
        {result.state === "changeExpired" ? authMessages.emailChangeExpired : result.failure}
      </ErrorMessage>
      <Button to={appUrls.settings("account")} variant="primary" block>
        {t("verify.accountSettings")}
      </Button>
    </AuthCard>
  );
}
