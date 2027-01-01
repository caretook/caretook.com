import { RESET_PASSWORD_PATH } from "@caretook/data/domain";
import { emails } from "@caretook/data/i18n/server";
import { z } from "zod";
import { defineNotification } from "../define";
import { greeting, tokenZ } from "./appPath";
import { ButtonLink, EmailLayout, Muted, Paragraph } from "./layout";

// "Forgot password?": only sent when the account exists, but the screen
// says the same thing either way.
export const resetPassword = defineNotification({
  name: "resetPassword",
  sensitive: true,
  data: z.object({
    name: z.string().trim().max(100).optional(),
    token: tokenZ,
  }),
  email: (data, { link, language, words }) => {
    const t = words.of(emails);
    return {
      subject: t("resetPassword.subject"),
      react: (
        <EmailLayout language={language} preview={t("resetPassword.preview")}>
          <Paragraph>{greeting(data.name, words)}</Paragraph>
          <Paragraph>{t("resetPassword.body")}</Paragraph>
          <ButtonLink href={link(RESET_PASSWORD_PATH, { token: data.token })}>
            {t("resetPassword.button")}
          </ButtonLink>
          <Muted>{t("resetPassword.footer")}</Muted>
        </EmailLayout>
      ),
    };
  },
});
