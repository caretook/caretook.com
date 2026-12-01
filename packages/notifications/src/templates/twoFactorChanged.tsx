import { z } from "zod";
import { defineNotification } from "../define";
import { greeting } from "./appPath";
import { ButtonLink, EmailLayout, Muted, Paragraph } from "./layout";

// Two-factor was turned on or off for an account, or Caretook staff reset it:
// to the account's own address, so its owner hears of a change they didn't
// make. No token (so it isn't sensitive), no health details, and no group or
// staff names. The support address is text, so the button is the one link.

const CHANGES = {
  on: {
    subject: "Two-factor is on for your Caretook account",
    sentence: "Two-factor was turned on for your Caretook account.",
  },
  off: {
    subject: "Two-factor is off for your Caretook account",
    sentence: "Two-factor was turned off for your Caretook account.",
  },
  staffReset: {
    subject: "Caretook staff turned off your two-factor",
    sentence:
      "The Caretook team turned off two-factor for your account and signed out every device, so signing in no longer asks for a code.",
  },
} as const;

export const twoFactorChanged = defineNotification({
  name: "twoFactorChanged",
  data: z.object({
    name: z.string().trim().max(100).optional(),
    change: z.enum(["on", "off", "staffReset"]),
    /** Where to write if it wasn't them (the team's support address). */
    supportEmail: z.email().max(254),
  }),
  email: (data, { link }) => {
    const { subject, sentence } = CHANGES[data.change];
    return {
      subject,
      react: (
        <EmailLayout preview={sentence}>
          <Paragraph>{greeting(data.name)}</Paragraph>
          <Paragraph>{sentence}</Paragraph>
          <ButtonLink href={link("/app/settings/account")}>Open account settings</ButtonLink>
          <Muted>
            If this wasn't you, or you didn't expect it, change your password and write to {data.supportEmail}{" "}
            so we can look into it.
          </Muted>
        </EmailLayout>
      ),
    };
  },
});
