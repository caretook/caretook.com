import { z } from "zod";
import { defineNotification } from "../define";
import { ButtonLink, EmailLayout, Paragraph } from "./layout";

// A problem report arrived, to the team's support address (SUPPORT_EMAIL). It
// carries the report's id and nothing else: never the words, the details, the
// picture or who sent it. The team reads the report in /admin.
// Mail to the team stays English.

const SUBJECT = "A problem report arrived";
const BODY = "A problem report arrived. Open it in the admin area to read it.";
const BUTTON = "Open the report";

export const problemReport = defineNotification({
  name: "problemReport",
  data: z.object({ reportId: z.uuid() }),
  email: (data, { link }) => ({
    subject: SUBJECT,
    react: (
      <EmailLayout language="en" preview={SUBJECT}>
        <Paragraph>{BODY}</Paragraph>
        <ButtonLink href={link(`/admin/reports/${data.reportId}`)}>{BUTTON}</ButtonLink>
      </EmailLayout>
    ),
  }),
});
