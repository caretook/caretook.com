import { emails } from "@caretook/data/i18n/server";
import { z } from "zod";
import { defineNotification } from "../define";
import { greeting } from "./appPath";
import { ButtonLink, EmailLayout, Muted, Paragraph } from "./layout";

// A passkey was added to or removed from an account, or staff took a lost one
// off (removePasskeys.ts): to the account's own
// address, so its owner hears of a passkey they didn't add. No token (so it
// isn't sensitive), no health details. The support address is text, so the
// button is the one link. Prior art: twoFactorChanged.tsx.

/** The longest name it takes. A sender cuts a longer one, or notify refuses the data and the notice is lost. */
export const NOTICE_NAME_MAX = 100;

export const passkeyChanged = defineNotification({
  name: "passkeyChanged",
  data: z.object({
    name: z.string().trim().max(NOTICE_NAME_MAX).optional(),
    change: z.enum(["added", "removed", "staffRemoved"]),
    /**
     * Removed, and the password signs in again by itself. Optional: mail queued
     * before the field existed lacks it, and then says nothing of the password.
     */
    passwordBack: z.boolean().optional(),
    /**
     * Caretook staff, while the server's switch is on. Added: only a passkey signs
     * the account in now. Removed: it was the last, so every other way in is back.
     */
    passkeyOnly: z.boolean().optional(),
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
          {data.change === "added" && (
            <Paragraph>
              {t(data.passkeyOnly ? "passkeyChanged.added.passkeyOnly" : "passkeyChanged.added.password")}
            </Paragraph>
          )}
          {data.change === "removed" && (data.passkeyOnly || data.passwordBack) && (
            <Paragraph>
              {t(data.passkeyOnly ? "passkeyChanged.removed.passkeyOnly" : "passkeyChanged.removed.password")}
            </Paragraph>
          )}
          <ButtonLink href={link("/app/settings/sign-in")}>{t("passkeyChanged.button")}</ButtonLink>
          <Muted>{t(`passkeyChanged.${data.change}.footer`, { support: data.supportEmail })}</Muted>
        </EmailLayout>
      ),
    };
  },
});
