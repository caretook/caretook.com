import { emails } from "@caretook/data/i18n/server";
import { z } from "zod";
import { defineNotification } from "../define";
import { greeting } from "./appPath";
import { ButtonLink, EmailLayout, Muted, Paragraph } from "./layout";

// Someone used an access code (/join/:code) with an address that already has
// an account. The page says "check your email" either way, so it can't be used
// to find out who has an account; the account's owner gets this instead. It
// carries nothing the person typed (no names, no code) and no health details.
export const accessCodeExistingAccount = defineNotification({
  name: "accessCodeExistingAccount",
  data: z.object({}),
  email: (_data, { link, language, words }) => {
    const t = words.of(emails);
    return {
      subject: t("accessCodeExistingAccount.subject"),
      react: (
        <EmailLayout language={language} preview={t("accessCodeExistingAccount.preview")}>
          <Paragraph>{greeting(undefined, words)}</Paragraph>
          <Paragraph>{t("accessCodeExistingAccount.body")}</Paragraph>
          <Paragraph>{t("accessCodeExistingAccount.ifYou")}</Paragraph>
          <ButtonLink href={link("/sign-in", { redirectTo: "/app/groups/new" })}>
            {t("accessCodeExistingAccount.button")}
          </ButtonLink>
          <Muted>{t("accessCodeExistingAccount.footer")}</Muted>
        </EmailLayout>
      ),
    };
  },
});
