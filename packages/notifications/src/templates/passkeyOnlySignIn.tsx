import { emails } from "@caretook/data/i18n/server";
import { z } from "zod";
import { defineNotification } from "../define";
import { greeting } from "./appPath";
import { EmailLayout, Muted, Paragraph } from "./layout";

// In place of the sign-in email (signInEmail.tsx), for a Caretook staff account
// that only a passkey signs in: no link and no code. The sign-in page says the
// same thing for every address, so this is where its owner learns why.
export const passkeyOnlySignIn = defineNotification({
  name: "passkeyOnlySignIn",
  data: z.object({}),
  email: (_data, { language, words }) => {
    const t = words.of(emails);
    return {
      subject: t("passkeyOnlySignIn.subject"),
      react: (
        <EmailLayout language={language} preview={t("passkeyOnlySignIn.only")}>
          <Paragraph>{greeting(undefined, words)}</Paragraph>
          <Paragraph>{t("passkeyOnlySignIn.only")}</Paragraph>
          <Paragraph>{t("passkeyOnlySignIn.lost")}</Paragraph>
          <Muted>{t("passkeyOnlySignIn.footer")}</Muted>
        </EmailLayout>
      ),
    };
  },
});
