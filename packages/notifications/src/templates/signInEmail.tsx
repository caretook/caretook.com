import { emails } from "@caretook/data/i18n/server";
import { z } from "zod";
import { defineNotification } from "../define";
import { appPathZ, greeting, tokenZ } from "./appPath";
import { ButtonLink, Code, EmailLayout, Muted, Paragraph } from "./layout";

// "Send email" (B-96): one email with both a one-tap link and a
// 6-digit code, so the code works when the email is read on another device
// (or in the app, where a link would open the browser instead). Only sent to
// existing accounts, but the screen says the same thing either way.
export const signInEmail = defineNotification({
  name: "signInEmail",
  sensitive: true,
  data: z.object({
    token: tokenZ,
    code: z.string().regex(/^\d{6}$/, "Six digits"),
    /** Where the link lands once signed in. */
    next: appPathZ.default("/app"),
  }),
  email: (data, { link, language, words }) => {
    const t = words.of(emails);
    // Better Auth's endpoint checks the token, sets the session and
    // redirects; a used or expired link goes back to sign-in to say so.
    const href = link("/api/auth/magic-link/verify", {
      token: data.token,
      callbackURL: data.next,
      errorCallbackURL: "/sign-in?with=email&expired=1",
    });
    return {
      // The code stays out of the subject and the preview, which a lock
      // screen shows (and the outbox keeps the subject after delivery).
      subject: t("signInEmail.subject"),
      react: (
        <EmailLayout language={language} preview={t("signInEmail.preview")}>
          <Paragraph>{greeting(undefined, words)}</Paragraph>
          <Paragraph>{t("signInEmail.tap")}</Paragraph>
          <ButtonLink href={href}>{t("signInEmail.button")}</ButtonLink>
          <Paragraph>{t("signInEmail.orCode")}</Paragraph>
          <Code>{data.code}</Code>
          <Muted>{t("signInEmail.footer")}</Muted>
        </EmailLayout>
      ),
    };
  },
});
