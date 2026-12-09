import { emails } from "@caretook/data/i18n/server";
import { z } from "zod";
import { defineNotification } from "../define";
import { greeting } from "./appPath";
import { ButtonLink, EmailLayout, Muted, Paragraph } from "./layout";

// Two-factor was turned on or off for an account, or Caretook staff reset it:
// to the account's own address, so its owner hears of a change they didn't
// make. No token (so it isn't sensitive), no health details, and no group or
// staff names. The support address is text, so the button is the one link.

export const twoFactorChanged = defineNotification({
  name: "twoFactorChanged",
  data: z.object({
    name: z.string().trim().max(100).optional(),
    change: z.enum(["on", "off", "staffReset"]),
    /** Where to write if it wasn't them (the team's support address). */
    supportEmail: z.email().max(254),
  }),
  email: (data, { link, language, words }) => {
    const t = words.of(emails);
    const sentence = t(`twoFactorChanged.${data.change}.sentence`);
    return {
      subject: t(`twoFactorChanged.${data.change}.subject`),
      react: (
        <EmailLayout language={language} preview={sentence}>
          <Paragraph>{greeting(data.name, words)}</Paragraph>
          <Paragraph>{sentence}</Paragraph>
          <ButtonLink href={link("/app/settings/account")}>{t("twoFactorChanged.button")}</ButtonLink>
          <Muted>{t("twoFactorChanged.footer", { support: data.supportEmail })}</Muted>
        </EmailLayout>
      ),
    };
  },
});
