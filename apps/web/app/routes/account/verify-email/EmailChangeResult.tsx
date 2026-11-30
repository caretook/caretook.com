import type { ChangeResult } from "./emailChangeLink";

import { Button } from "~/components/ui/plain";
import { appUrls } from "~/lib/app-shell/appUrls";
import { accountUrls } from "~/lib/auth/accountUrls";
import { authMessages } from "~/lib/auth/authMessages";
import { AuthCard, ErrorMessage, StatusMessage } from "../AuthCard";

/** What an email change's link did, and what's next. */
export function EmailChangeResult({ result }: { result: ChangeResult }) {
  if (result.state === "approved") {
    return (
      <AuthCard title="Change approved">
        <StatusMessage>{authMessages.emailChangeApproved}</StatusMessage>
      </AuthCard>
    );
  }
  if (result.state === "changed") {
    return (
      <AuthCard title="Email changed">
        <StatusMessage>{authMessages.emailChanged(result.email)}</StatusMessage>
        {result.signedIn ? (
          <Button to={appUrls.home()} variant="primary" block>
            Continue to Caretook
          </Button>
        ) : (
          <Button to={accountUrls.signIn()} variant="primary" block>
            Sign in
          </Button>
        )}
      </AuthCard>
    );
  }
  return (
    <AuthCard title="Change your email">
      <ErrorMessage>
        {result.state === "changeExpired" ? authMessages.emailChangeExpired : result.failure}
      </ErrorMessage>
      <Button to={appUrls.settings("account")} variant="primary" block>
        Account settings
      </Button>
    </AuthCard>
  );
}
