import { emails } from "@caretook/data/i18n/server";
import { INVITE_TTL_DAYS } from "@caretook/data/schema";
import { z } from "zod";
import { defineNotification } from "../define";
import { greeting, tokenZ } from "./appPath";
import { ButtonLink, EmailLayout, Muted, Paragraph } from "./layout";

// Staff set up a care group for a family (/admin's New group) and invite its
// first owner. Like `groupInvite`, it names the group and nothing else: no
// health details. The link opens /invite/:token, where the person signs up
// or signs in with this address, reads what the group shares and agrees.
export const ownerInvite = defineNotification({
  name: "ownerInvite",
  sensitive: true,
  data: z.object({
    /** The group as its members will see it (the care recipient's name). */
    groupName: z.string().trim().min(1).max(200),
    token: tokenZ,
  }),
  email: (data, { link, language, words }) => {
    const t = words.of(emails);
    const href = link(`/invite/${data.token}`);
    const names = { group: data.groupName };
    return {
      subject: t("ownerInvite.subject", names),
      react: (
        <EmailLayout language={language} preview={t("ownerInvite.preview", names)}>
          <Paragraph>{greeting(undefined, words)}</Paragraph>
          <Paragraph>{t("ownerInvite.body", names)}</Paragraph>
          <ButtonLink href={href}>{t("ownerInvite.button")}</ButtonLink>
          <Muted>{t("ownerInvite.footer", { days: INVITE_TTL_DAYS })}</Muted>
        </EmailLayout>
      ),
    };
  },
});
