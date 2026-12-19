import { HELP_PAGES, HELP_SITE } from "@caretook/data/domain";
import { labelWords } from "@caretook/data/i18n";
import { emails } from "@caretook/data/i18n/server";
import { roleInProse } from "@caretook/data/labels/roles";
import { GROUP_ROLE_NAMES } from "@caretook/data/permissions";
import { INVITE_TTL_DAYS } from "@caretook/data/schema";
import { z } from "zod";
import { defineNotification } from "../define";
import { greeting, tokenZ } from "./appPath";
import { ButtonLink, EmailLayout, Muted, Paragraph, TextLink } from "./layout";

// An email invite to a care group (careGroupInviteService.createEmail and
// resend). It names the group and who sent it, and nothing else: no health
// details, ever. The link opens /invite/:token, where the person signs up or
// signs in with this address, reads what the group shares and agrees.
export const groupInvite = defineNotification({
  name: "groupInvite",
  sensitive: true,
  data: z.object({
    /** The group as its members see it (the care recipient's preferred name or name). */
    groupName: z.string().trim().min(1).max(200),
    inviterName: z.string().trim().max(100).optional(),
    role: z.enum(GROUP_ROLE_NAMES),
    token: tokenZ,
  }),
  email: (data, { link, language, words }) => {
    const t = words.of(emails);
    const href = link(`/invite/${data.token}`);
    const inviter = data.inviterName?.trim();
    const role = labelWords({ roleInProse }, data.role, words);
    const names = { group: data.groupName, role };
    return {
      subject: inviter
        ? t("groupInvite.subject", { ...names, inviter })
        : t("groupInvite.subjectNoInviter", names),
      react: (
        <EmailLayout language={language} preview={t("groupInvite.preview", names)}>
          <Paragraph>{greeting(undefined, words)}</Paragraph>
          <Paragraph>
            {inviter ? t("groupInvite.body", { ...names, inviter }) : t("groupInvite.bodyNoInviter", names)}
          </Paragraph>
          <ButtonLink href={href}>{t("groupInvite.button")}</ButtonLink>
          <TextLink href={`${HELP_SITE}${HELP_PAGES.invited}`}>{t("groupInvite.help")}</TextLink>
          <Muted>{t("groupInvite.footer", { days: INVITE_TTL_DAYS })}</Muted>
        </EmailLayout>
      ),
    };
  },
});
