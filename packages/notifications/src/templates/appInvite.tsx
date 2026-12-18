import { emails } from "@caretook/data/i18n/server";
import { INVITE_TTL_DAYS } from "@caretook/data/schema";
import { z } from "zod";
import { defineNotification } from "../define";
import { greeting, tokenZ } from "./appPath";
import { ButtonLink, EmailLayout, Muted, Paragraph } from "./layout";

// An email invite to make an account for a registered app (the app invite
// service's send). The email wears the app's name and logo; Caretook runs the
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
    token: tokenZ,
  }),
  email: (data, { link, language, words }) => {
    const t = words.of(emails);
    const base = `/accounts/${data.appSlug}`;
    const href = link(`${base}/invite/${data.token}`);
    const inviter = data.inviterName?.trim();
    const names = { app: data.appName };
    return {
      subject: inviter
        ? t("appInvite.subject", { ...names, inviter })
        : t("appInvite.subjectNoInviter", names),
      react: (
        <EmailLayout
          language={language}
          preview={t("appInvite.preview", names)}
          app={{ name: data.appName, logoUrl: data.hasLogo ? link(`${base}/logo`) : undefined }}
        >
          <Paragraph>{greeting(undefined, words)}</Paragraph>
          <Paragraph>
            {inviter ? t("appInvite.body", { ...names, inviter }) : t("appInvite.bodyNoInviter", names)}
          </Paragraph>
          <ButtonLink href={href}>{t("appInvite.button")}</ButtonLink>
          <Muted>{t("appInvite.footer", { ...names, days: INVITE_TTL_DAYS })}</Muted>
        </EmailLayout>
      ),
    };
  },
});
