import { emails } from "@caretook/data/i18n/server";
import { INVITE_TTL_DAYS } from "@caretook/data/schema";
import { z } from "zod";
import { defineNotification } from "../define";
import { greeting, tokenZ } from "./appPath";
import { ButtonLink, EmailLayout, Muted, Paragraph } from "./layout";

// An email invite to make an account for a registered app (the app invite
// service's send), alone or to a care group in it, which the email then
// names. The email wears the app's name and logo; Caretook runs the
// accounts. The link opens /accounts/<slug>/invite/<token>; the logo is the
// app's /accounts/<slug>/logo on our own address.
export const appInvite = defineNotification({
  name: "appInvite",
  sensitive: true,
  data: z.object({
    appName: z.string().trim().min(1).max(200),
    appSlug: z.string().regex(/^[a-z0-9][a-z0-9-]*$/, "An app slug"),
    hasLogo: z.boolean(),
    inviterName: z.string().trim().max(100).optional(),
    /** To a care group: its name as its members see it. */
    groupName: z.string().trim().min(1).max(200).optional(),
    token: tokenZ,
  }),
  email: (data, { link, language, words }) => {
    const t = words.of(emails);
    const base = `/accounts/${data.appSlug}`;
    const href = link(`${base}/invite/${data.token}`);
    const inviter = data.inviterName?.trim();
    const group = data.groupName?.trim();
    const names = { app: data.appName };
    const subject = group
      ? inviter
        ? t("appInvite.groupSubject", { ...names, group, inviter })
        : t("appInvite.groupSubjectNoInviter", { ...names, group })
      : inviter
        ? t("appInvite.subject", { ...names, inviter })
        : t("appInvite.subjectNoInviter", names);
    const body = group
      ? inviter
        ? t("appInvite.groupBody", { ...names, group, inviter })
        : t("appInvite.groupBodyNoInviter", { ...names, group })
      : inviter
        ? t("appInvite.body", { ...names, inviter })
        : t("appInvite.bodyNoInviter", names);
    return {
      subject,
      react: (
        <EmailLayout
          language={language}
          preview={t("appInvite.preview", names)}
          app={{ name: data.appName, logoUrl: data.hasLogo ? link(`${base}/logo`) : undefined }}
        >
          <Paragraph>{greeting(undefined, words)}</Paragraph>
          <Paragraph>{body}</Paragraph>
          <ButtonLink href={href}>{t("appInvite.button")}</ButtonLink>
          <Muted>{t("appInvite.footer", { ...names, days: INVITE_TTL_DAYS })}</Muted>
        </EmailLayout>
      ),
    };
  },
});
