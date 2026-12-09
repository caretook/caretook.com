import { emails } from "@caretook/data/i18n/server";
import { z } from "zod";
import { defineNotification } from "../define";
import { greeting } from "./appPath";
import { ButtonLink, EmailLayout, Muted, Paragraph } from "./layout";

// A member asked the group's owners to turn assistants on
// (B-194): to every owner, at most once a week per member and group. It
// names the member and the group (as its members see it) and nothing else:
// no health details. The link opens the group's Assistants settings.
export const assistantsRequested = defineNotification({
  name: "assistantsRequested",
  data: z.object({
    groupId: z.uuid(),
    groupName: z.string().trim().min(1).max(200),
    memberName: z.string().trim().min(1).max(254),
  }),
  email: (data, { link, language, words }) => {
    const t = words.of(emails);
    const names = { member: data.memberName, group: data.groupName };
    return {
      subject: t("assistantsRequested.subject", names),
      react: (
        <EmailLayout language={language} preview={t("assistantsRequested.preview", names)}>
          <Paragraph>{greeting(undefined, words)}</Paragraph>
          <Paragraph>{t("assistantsRequested.body", names)}</Paragraph>
          <ButtonLink href={link(`/app/groups/${data.groupId}/settings/assistants`)}>
            {t("assistantsRequested.button")}
          </ButtonLink>
          <Muted>{t("assistantsRequested.footer")}</Muted>
        </EmailLayout>
      ),
    };
  },
});
