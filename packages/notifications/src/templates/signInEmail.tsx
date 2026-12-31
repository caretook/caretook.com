import { signInLinkPath } from "@caretook/data/domain";
import { emails } from "@caretook/data/i18n/server";
import { z } from "zod";
import { defineNotification } from "../define";
import { appPathZ, greeting, tokenZ } from "./appPath";
import { ButtonLink, Code, EmailLayout, Muted, Paragraph } from "./layout";

// "Send email" (B-96): one email with both a one-tap link and a
// 6-digit code, so the code works when the email is read on another device.
// On a phone with the app the link opens the app, unless the sign-in is headed
// where the app has no page (`signInLinkPath`). Only sent to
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
    // A page of ours, whose button goes on to Better Auth's endpoint (it
    // checks the token, sets the session and redirects): a link preview
    // fetches the link but never taps, so it can't use it up (B-3109).
    const href = link(signInLinkPath(data.next), { token: data.token, next: data.next });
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
