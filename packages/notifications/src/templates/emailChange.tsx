import { z } from "zod";
import { defineNotification } from "../define";
import { greeting, tokenZ } from "./appPath";
import { ButtonLink, EmailLayout, Muted, Paragraph } from "./layout";

// The two emails around changing an account's address: the current inbox
// approves the change, then the new one confirms it. Only the second click
// changes the address.

const nameZ = z.string().trim().max(100).optional();

// To the current address.
export const approveEmailChange = defineNotification({
  name: "approveEmailChange",
  sensitive: true,
  data: z.object({
    name: nameZ,
    newEmail: z.email().max(254),
    token: tokenZ,
  }),
  email: (data, { link }) => ({
    subject: "Approve your new Caretook email",
    react: (
      <EmailLayout preview="Approve the change to your Caretook email.">
        <Paragraph>{greeting(data.name)}</Paragraph>
        <Paragraph>You asked to change your Caretook email to {data.newEmail}.</Paragraph>
        <ButtonLink href={link("/verify-email", { token: data.token, change: "approve" })}>
          Approve the change
        </ButtonLink>
        <Muted>
          This link works for one hour. If this wasn't you, ignore this email and change your password.
        </Muted>
      </EmailLayout>
    ),
  }),
});

// To the new address, once the current one has approved.
export const confirmNewEmail = defineNotification({
  name: "confirmNewEmail",
  sensitive: true,
  data: z.object({
    name: nameZ,
    token: tokenZ,
  }),
  email: (data, { link }) => ({
    subject: "Confirm your new Caretook email",
    react: (
      <EmailLayout preview="Confirm this address to finish changing your Caretook email.">
        <Paragraph>{greeting(data.name)}</Paragraph>
        <Paragraph>Confirm this is your new Caretook email.</Paragraph>
        <ButtonLink href={link("/verify-email", { token: data.token, change: "confirm" })}>
          Confirm my new email
        </ButtonLink>
        <Muted>This link works for one hour. If you didn't ask for it, you can ignore this email.</Muted>
      </EmailLayout>
    ),
  }),
});
