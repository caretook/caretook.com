import type { EmailContext } from "../define";

import { emails } from "@caretook/data/i18n/server";
import { z } from "zod";
import { defineNotification } from "../define";
import { appPathZ, greeting, tokenZ } from "./appPath";
import { ButtonLink, EmailLayout, Muted, Paragraph, Warning } from "./layout";

// The demo's two sign-in emails (`APP_ENV=demo` only), in place of `verifyEmail`
// and `signInEmail`: the same links, worded as a way into the demo. No code in
// the second: the demo's sign-in page has nowhere to type one.

const demoEmail = (visit: "first" | "back", href: string, { language, words }: EmailContext) => {
  const t = words.of(emails);
  return {
    subject: t(`demoLink.${visit}.subject`),
    react: (
      <EmailLayout language={language} preview={t(`demoLink.${visit}.preview`)}>
        <Paragraph>{greeting(undefined, words)}</Paragraph>
        <Paragraph>{t(`demoLink.${visit}.body`)}</Paragraph>
        <ButtonLink href={href}>{t("demoLink.button")}</ButtonLink>
        <Warning>{t("demoLink.deleted")}</Warning>
        <Muted>{t(`demoLink.${visit}.footer`)}</Muted>
      </EmailLayout>
    ),
  };
};

// To an unconfirmed account: the link confirms the address and signs in.
export const demoFirstLink = defineNotification({
  name: "demoFirstLink",
  sensitive: true,
  data: z.object({
    token: tokenZ,
    /** Where to go once signed in. */
    next: appPathZ.default("/app"),
  }),
  email: (data, ctx) =>
    demoEmail("first", ctx.link("/verify-email", { token: data.token, next: data.next }), ctx),
});

// To a confirmed account: the one-time sign-in link.
export const demoBackLink = defineNotification({
  name: "demoBackLink",
  sensitive: true,
  data: z.object({
    token: tokenZ,
    /** Where the link lands once signed in. */
    next: appPathZ.default("/app"),
  }),
  email: (data, ctx) =>
    demoEmail(
      "back",
      // As signInEmail's: a used or expired link goes back to sign-in to say so.
      ctx.link("/api/auth/magic-link/verify", {
        token: data.token,
        callbackURL: data.next,
        errorCallbackURL: "/sign-in?with=email&expired=1",
      }),
      ctx,
    ),
});
