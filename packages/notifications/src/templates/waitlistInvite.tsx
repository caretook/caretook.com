import { HELP_PAGES, HELP_SITE } from "@caretook/data/domain";
import { emails } from "@caretook/data/i18n/server";
import { normalizeAccessCode, WAITLIST_INVITE_DAYS } from "@caretook/data/schema";
import { z } from "zod";
import { defineNotification } from "../define";
import { greeting } from "./appPath";
import { ButtonLink, EmailLayout, Muted, Paragraph, TextLink } from "./layout";

// A waitlist person's invitation (waitlistService.invite, from
// /admin/waitlist): a one-use access code and its /join link, where they make
// an account and start their care group. Shaped like firstAccountCode; the
// code stays out of the subject and the preview, which the outbox and a lock
// screen keep or show.
export const waitlistInvite = defineNotification({
  name: "waitlistInvite",
  sensitive: true,
  data: z.object({
    code: z.string().refine((code) => normalizeAccessCode(code) === code, "An access code"),
    firstName: z.string().trim().max(100).optional(),
  }),
  email: (data, { link, language, words }) => {
    const t = words.of(emails);
    return {
      subject: t("waitlistInvite.subject"),
      react: (
        <EmailLayout language={language} preview={t("waitlistInvite.preview")}>
          <Paragraph>{greeting(data.firstName, words)}</Paragraph>
          <Paragraph>{t("waitlistInvite.body")}</Paragraph>
          <Paragraph>{t("waitlistInvite.codeIntro")}</Paragraph>
          <Paragraph>{data.code}</Paragraph>
          <ButtonLink href={link(`/join/${data.code}`)}>{t("waitlistInvite.button")}</ButtonLink>
          <TextLink href={`${HELP_SITE}${HELP_PAGES.setup}`}>{t("waitlistInvite.help")}</TextLink>
          <Muted>{t("waitlistInvite.footer", { days: WAITLIST_INVITE_DAYS })}</Muted>
        </EmailLayout>
      ),
    };
  },
});
