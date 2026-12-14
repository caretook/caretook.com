import { z } from "zod";
import { defineNotification } from "../define";
import { ButtonLink, EmailLayout, Paragraph } from "./layout";

// A problem report arrived, to the team's support address (SUPPORT_EMAIL). It
// carries the report's id and nothing else: never the words, the details, the
// picture or who sent it. The team reads the report in /admin.
// Mail to the team stays English.

export const problemReport = defineNotification({
  name: "problemReport",
  data: z.object({ reportId: z.uuid() }),
  email: (data, { link }) => ({
    subject: "A problem report arrived",
    react: (
      <EmailLayout language="en" preview="A problem report arrived">
        <Paragraph>A problem report arrived. Open it in the admin area to read it.</Paragraph>
        <ButtonLink href={link(`/admin/reports/${data.reportId}`)}>Open the report</ButtonLink>
      </EmailLayout>
    ),
  }),
});
