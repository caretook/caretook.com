import { emails } from "@caretook/data/i18n/server";
import { z } from "zod";
import { defineNotification } from "../define";
import { appPathZ, greeting, tokenZ } from "./appPath";
import { ButtonLink, EmailLayout, Muted, Paragraph } from "./layout";

// Sent when an unverified account tries to sign in, or asks for a new link.
export const verifyEmail = defineNotification({
  name: "verifyEmail",
  sensitive: true,
  data: z.object({
    name: z.string().trim().max(100).optional(),
    token: tokenZ,
    /** Where to go once verified. */
    next: appPathZ.optional(),
  }),
  email: (data, { link, language, words }) => {
    const t = words.of(emails);
    const href = link("/verify-email", { token: data.token, ...(data.next ? { next: data.next } : {}) });
    return {
      subject: t("verifyEmail.subject"),
      react: (
        <EmailLayout language={language} preview={t("verifyEmail.preview")}>
          <Paragraph>{greeting(data.name, words)}</Paragraph>
          <Paragraph>{t("verifyEmail.body")}</Paragraph>
          <ButtonLink href={href}>{t("verifyEmail.button")}</ButtonLink>
          <Muted>{t("verifyEmail.footer")}</Muted>
        </EmailLayout>
      ),
    };
  },
});
