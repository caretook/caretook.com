import { emails } from "@caretook/data/i18n/server";
import { z } from "zod";
import { defineNotification } from "../define";
import { greeting } from "./appPath";
import { ButtonLink, EmailLayout, Muted, Paragraph } from "./layout";

// A harmless message for tests and the dev mailbox (`/dev/mail`).
export const testMessage = defineNotification({
  name: "testMessage",
  data: z.object({
    name: z.string().trim().min(1).max(100),
    message: z.string().trim().min(1).max(1000),
    /** Where the button goes: an app path. */
    path: z
      .string()
      .regex(/^\/(?!\/)/, "An app path starting with /")
      .default("/app"),
  }),
  email: (data, { link, language, words }) => {
    const t = words.of(emails);
    const href = link(data.path);
    return {
      subject: t("testMessage.subject", { name: data.name }),
      react: (
        <EmailLayout language={language} preview={data.message}>
          <Paragraph>{greeting(data.name, words)}</Paragraph>
          <Paragraph>{data.message}</Paragraph>
          <ButtonLink href={href}>{t("testMessage.button")}</ButtonLink>
          <Muted>{t("testMessage.footer")}</Muted>
        </EmailLayout>
      ),
    };
  },
});
