import { emails } from "@caretook/data/i18n/server";
import { z } from "zod";
import { defineNotification } from "../define";
import { greeting, tokenZ } from "./appPath";
import { ButtonLink, EmailLayout, Muted, Paragraph } from "./layout";

// The two emails around changing an account's address: the current inbox
// approves the change, then the new one confirms it. Only the second click
// changes the address.

const nameZ = z.string().trim().max(100).optional();

// To the current address.
export const approveEmailChange = defineNotification({
  name: "approveEmailChange",
  sensitive: true,
  data: z.object({
    name: nameZ,
    newEmail: z.email().max(254),
    token: tokenZ,
  }),
  email: (data, { link, language, words }) => {
    const t = words.of(emails);
    return {
      subject: t("approveEmailChange.subject"),
      react: (
        <EmailLayout language={language} preview={t("approveEmailChange.preview")}>
          <Paragraph>{greeting(data.name, words)}</Paragraph>
          <Paragraph>{t("approveEmailChange.body", { email: data.newEmail })}</Paragraph>
          <ButtonLink href={link("/verify-email", { token: data.token, change: "approve" })}>
            {t("approveEmailChange.button")}
          </ButtonLink>
          <Muted>{t("approveEmailChange.footer")}</Muted>
        </EmailLayout>
      ),
    };
  },
});

// To the new address, once the current one has approved.
export const confirmNewEmail = defineNotification({
  name: "confirmNewEmail",
  sensitive: true,
  data: z.object({
    name: nameZ,
    token: tokenZ,
  }),
  email: (data, { link, language, words }) => {
    const t = words.of(emails);
    return {
      subject: t("confirmNewEmail.subject"),
      react: (
        <EmailLayout language={language} preview={t("confirmNewEmail.preview")}>
          <Paragraph>{greeting(data.name, words)}</Paragraph>
          <Paragraph>{t("confirmNewEmail.body")}</Paragraph>
          <ButtonLink href={link("/verify-email", { token: data.token, change: "confirm" })}>
            {t("confirmNewEmail.button")}
          </ButtonLink>
          <Muted>{t("confirmNewEmail.footer")}</Muted>
        </EmailLayout>
      ),
    };
  },
});
