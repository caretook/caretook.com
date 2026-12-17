import { z } from "zod";
import { defineNotification } from "../define";
import { ButtonLink, EmailLayout, Paragraph } from "./layout";

// A problem report arrived, to the team's support address (SUPPORT_EMAIL). It
// carries the report's id and nothing else: never the words, the details, the
// picture or who sent it. The team reads the report in /admin. One from the
// demo says so: it is read in the demo's own /admin, not the real site's.
// Mail to the team stays English.

const REAL = {
  subject: "A problem report arrived",
  body: "A problem report arrived. Open it in the admin area to read it.",
};
const DEMO = {
  subject: "A problem report arrived from the demo",
  body: "A problem report arrived from the demo. Open it in the demo's admin area to read it.",
};
const BUTTON = "Open the report";

export const problemReport = defineNotification({
  name: "problemReport",
  data: z.object({
    reportId: z.uuid(),
    /** Sent from the demo (`APP_ENV=demo`). */
    demo: z.boolean().default(false),
  }),
  email: (data, { link }) => {
    const { subject, body } = data.demo ? DEMO : REAL;
    return {
      subject,
      react: (
        <EmailLayout language="en" preview={subject}>
          <Paragraph>{body}</Paragraph>
          <ButtonLink href={link(`/admin/reports/${data.reportId}`)}>{BUTTON}</ButtonLink>
        </EmailLayout>
      ),
    };
  },
});
