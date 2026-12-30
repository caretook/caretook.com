import { normalizeAccessCode } from "@caretook/data/schema";
import { z } from "zod";
import { defineNotification } from "../define";
import { ButtonLink, EmailLayout, Muted, Paragraph } from "./layout";

// A new environment's one-time access code, to the person setting it up
// (FIRST_ACCOUNT_EMAIL; ops/runbook.md, First deploy). The code stays out of the
// subject and the preview, which the outbox and a lock screen keep or show.
// Mail to the team stays English.

const TEXT = {
  subject: "Make the first Caretook account",
  body: "This Caretook site has no staff yet. Use this access code to make its first account and care group:",
  button: "Make the account",
  next: "Then confirm your email address, add a passkey in Account settings, Sign-in, and run the Grant staff Action for the account.",
  footer:
    "The code works once, for one day, and a newer one replaces it. If you didn't ask for this, tell whoever runs the site.",
};

export const firstAccountCode = defineNotification({
  name: "firstAccountCode",
  sensitive: true,
  data: z.object({ code: z.string().refine((code) => normalizeAccessCode(code) === code, "An access code") }),
  email: (data, { link }) => ({
    subject: TEXT.subject,
    react: (
      <EmailLayout language="en" preview={TEXT.subject}>
        <Paragraph>{TEXT.body}</Paragraph>
        <Paragraph>{data.code}</Paragraph>
        <ButtonLink href={link(`/join/${data.code}`)}>{TEXT.button}</ButtonLink>
        <Paragraph>{TEXT.next}</Paragraph>
        <Muted>{TEXT.footer}</Muted>
      </EmailLayout>
    ),
  }),
});
