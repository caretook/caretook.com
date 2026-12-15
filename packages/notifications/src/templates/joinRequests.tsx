import { labelWords } from "@caretook/data/i18n";
import { emails } from "@caretook/data/i18n/server";
import { roleInProse } from "@caretook/data/labels/roles";
import { LINK_ROLES } from "@caretook/data/schema";
import { z } from "zod";
import { defineNotification } from "../define";
import { greeting } from "./appPath";
import { ButtonLink, EmailLayout, Muted, Paragraph } from "./layout";

// The emails around a request to join from an invite link:
// to the group's owners and admins when someone asks, and to the requester
// when it's approved or declined. They name the group (as its members see
// it), the requester and the role, and nothing else: no health details.

const groupNameZ = z.string().trim().min(1).max(200);
const groupIdZ = z.uuid();

export const joinRequested = defineNotification({
  name: "joinRequested",
  data: z.object({
    groupId: groupIdZ,
    groupName: groupNameZ,
    requesterName: z.string().trim().max(100).optional(),
    requesterEmail: z.email().max(254),
    role: z.enum(LINK_ROLES),
  }),
  email: (data, { link, language, words }) => {
    const t = words.of(emails);
    const names = {
      who: data.requesterName?.trim() || data.requesterEmail,
      email: data.requesterEmail,
      group: data.groupName,
      role: labelWords({ roleInProse }, data.role, words),
    };
    return {
      subject: t("joinRequested.subject", names),
      react: (
        <EmailLayout language={language} preview={t("joinRequested.preview", names)}>
          <Paragraph>{greeting(undefined, words)}</Paragraph>
          <Paragraph>{t("joinRequested.body", names)}</Paragraph>
          <ButtonLink href={link(`/app/groups/${data.groupId}/settings/members`)}>
            {t("joinRequested.button")}
          </ButtonLink>
          <Muted>{t("joinRequested.footer")}</Muted>
        </EmailLayout>
      ),
    };
  },
});

export const joinApproved = defineNotification({
  name: "joinApproved",
  data: z.object({
    name: z.string().trim().max(100).optional(),
    groupId: groupIdZ,
    groupName: groupNameZ,
    role: z.enum(LINK_ROLES),
  }),
  email: (data, { link, language, words }) => {
    const t = words.of(emails);
    const names = { group: data.groupName, role: labelWords({ roleInProse }, data.role, words) };
    return {
      subject: t("joinApproved.subject", names),
      react: (
        <EmailLayout language={language} preview={t("joinApproved.preview", names)}>
          <Paragraph>{greeting(data.name, words)}</Paragraph>
          <Paragraph>{t("joinApproved.body", names)}</Paragraph>
          <ButtonLink href={link(`/app/groups/${data.groupId}`)}>{t("joinApproved.button")}</ButtonLink>
        </EmailLayout>
      ),
    };
  },
});

export const joinDeclined = defineNotification({
  name: "joinDeclined",
  data: z.object({
    name: z.string().trim().max(100).optional(),
    groupName: groupNameZ,
  }),
  email: (data, { link, language, words }) => {
    const t = words.of(emails);
    const names = { group: data.groupName };
    return {
      subject: t("joinDeclined.subject", names),
      react: (
        <EmailLayout language={language} preview={t("joinDeclined.preview", names)}>
          <Paragraph>{greeting(data.name, words)}</Paragraph>
          <Paragraph>{t("joinDeclined.body", names)}</Paragraph>
          <ButtonLink href={link("/app")}>{t("joinDeclined.button")}</ButtonLink>
        </EmailLayout>
      ),
    };
  },
});
