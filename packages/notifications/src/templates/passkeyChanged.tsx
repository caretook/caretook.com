import { emails } from "@caretook/data/i18n/server";
import { z } from "zod";
import { defineNotification } from "../define";
import { greeting } from "./appPath";
import { ButtonLink, EmailLayout, Muted, Paragraph } from "./layout";

// A passkey was added to or removed from an account: to the account's own
// address, so its owner hears of a passkey they didn't add. No token (so it
// isn't sensitive), no health details. The support address is text, so the
// button is the one link. Prior art: twoFactorChanged.tsx.

export const passkeyChanged = defineNotification({
  name: "passkeyChanged",
  data: z.object({
    name: z.string().trim().max(100).optional(),
    change: z.enum(["added", "removed"]),
    /** Where to write if it wasn't them (the team's support address). */
    supportEmail: z.email().max(254),
  }),
  email: (data, { link, language, words }) => {
    const t = words.of(emails);
    const sentence = t(`passkeyChanged.${data.change}.sentence`);
    return {
      subject: t(`passkeyChanged.${data.change}.subject`),
      react: (
        <EmailLayout language={language} preview={sentence}>
          <Paragraph>{greeting(data.name, words)}</Paragraph>
          <Paragraph>{sentence}</Paragraph>
          <ButtonLink href={link("/app/settings/account")}>{t("passkeyChanged.button")}</ButtonLink>
          <Muted>{t("passkeyChanged.footer", { support: data.supportEmail })}</Muted>
        </EmailLayout>
      ),
    };
  },
});
