import { defineNamespace } from "../namespace";

// Emails. Only servers read it: no screen imports it. Mail to staff and
// support (the contact form's) stays English and isn't here.
export const emails = defineNamespace("emails", {
  greeting: {
    plain: "Hi,",
    named: "Hi {{name}},",
  },
  testMessage: {
    subject: "A test message for {{name}}",
    button: "Open Caretook",
    footer: "This is a test message from Caretook. You can ignore it.",
  },
  verifyEmail: {
    subject: "Confirm your email for Caretook",
    preview: "Confirm your email address to start using Caretook.",
    body: "Confirm this is your email address to finish setting up your Caretook account.",
    button: "Confirm my email",
    footer: "This link works for one hour. If you didn't ask for it, you can ignore this email.",
  },
  resetPassword: {
    subject: "Reset your Caretook password",
    preview: "Choose a new password for Caretook.",
    body: "Someone asked to reset the password for your Caretook account. Choose a new one here:",
    button: "Choose a new password",
    footer:
      "This link works once, for one hour. If you didn't ask for it, ignore this email: your password stays the same.",
  },
  groupInvite: {
    subject: "{{inviter}} invited you to {{group}}'s care group on Caretook",
    subjectNoInviter: "Someone invited you to {{group}}'s care group on Caretook",
    preview: "Join {{group}}'s care group on Caretook.",
    body: "{{inviter}} invited you to join {{group}}'s care group on Caretook as {{role}}. Caretook helps family and helpers share what's going on with someone's care.",
    bodyNoInviter:
      "Someone invited you to join {{group}}'s care group on Caretook as {{role}}. Caretook helps family and helpers share what's going on with someone's care.",
    button: "See the invitation",
    help: "New to Caretook? Read what happens next.",
    footer:
      "The invitation works for {{days}} days, with this email address only. If you weren't expecting it, you can ignore this email.",
  },
  appInvite: {
    subject: "{{inviter}} invited you to {{app}}",
    subjectNoInviter: "You're invited to {{app}}",
    preview: "Make your account for {{app}}.",
    body: "{{inviter}} invited you to {{app}}. Caretook runs the accounts for {{app}}, so you'll make a Caretook account to use it.",
    bodyNoInviter:
      "You're invited to {{app}}. Caretook runs the accounts for {{app}}, so you'll make a Caretook account to use it.",
    groupSubject: "{{inviter}} invited you to the care group {{group}} on {{app}}",
    groupSubjectNoInviter: "You're invited to the care group {{group}} on {{app}}",
    groupBody:
      "{{inviter}} invited you to the care group {{group}} on {{app}}. Caretook runs the accounts for {{app}}, so you'll make a Caretook account to use it.",
    groupBodyNoInviter:
      "You're invited to the care group {{group}} on {{app}}. Caretook runs the accounts for {{app}}, so you'll make a Caretook account to use it.",
    button: "Accept the invitation",
    footer:
      "Caretook runs the accounts for {{app}}. The invitation works for {{days}} days, with this email address only. If you weren't expecting it, you can ignore this email.",
  },
  joinRequested: {
    subject: "{{who}} asked to join {{group}}'s care group",
    preview: "{{who}} is waiting for your answer.",
    body: "{{who}} ({{email}}) used an invite link to ask to join {{group}}'s care group as {{role}}. They can't see anything in the group until an owner or admin approves.",
    button: "Answer the request",
    footer:
      "If you don't know them, decline the request, and revoke the link if it went further than you meant.",
  },
  joinApproved: {
    subject: "You're in {{group}}'s care group",
    preview: "Your request to join {{group}}'s care group was approved.",
    body: "Your request to join {{group}}'s care group on Caretook was approved. You're in as {{role}}.",
    button: "Open the care group",
  },
  joinDeclined: {
    subject: "Your request to join {{group}}'s care group",
    preview: "Your request to join {{group}}'s care group wasn't approved.",
    body: "Your request to join {{group}}'s care group on Caretook wasn't approved. If you think that's a mistake, ask the person who shared the link.",
    button: "Open Caretook",
  },
  ownerInvite: {
    subject: "Your care group for {{group}} is ready on Caretook",
    preview: "Start {{group}}'s care group on Caretook.",
    body: "The Caretook team set up a care group for {{group}}, with you as its owner. Caretook helps family and helpers share what's going on with someone's care. Once you've joined, you can invite the others who help.",
    button: "Set up your care group",
    footer:
      "The invitation works for {{days}} days, with this email address only. If you weren't expecting it, you can ignore this email.",
  },
  accessCodeExistingAccount: {
    subject: "Starting a care group on Caretook",
    preview: "You already have a Caretook account.",
    body: "Someone tried to start a care group on Caretook with your address. You already have an account, so nothing was created.",
    ifYou: "If it was you, sign in and choose New care group.",
    button: "Sign in to Caretook",
    footer: "If it wasn't you, you can ignore this email: your account hasn't changed.",
  },
  signInEmail: {
    subject: "Your Caretook sign-in link and code",
    preview: "Sign in to Caretook with one tap, or with a code.",
    tap: "Tap the button to sign in to Caretook on this device.",
    button: "Sign in to Caretook",
    orCode: "Or enter this code on the Caretook sign-in screen:",
    footer:
      "The link works once, and the link and code work for five minutes. If you didn't ask for them, you can ignore this email: nobody can sign in without them.",
  },
  // The demo's own sign-in emails: `first` for a new visitor, `back` for one who has signed in before.
  demoLink: {
    first: {
      subject: "Your Caretook demo is ready",
      preview: "Open the demo and look around. No password needed.",
      body: "Here's your link to the Caretook demo. It signs you in, with no password, to made-up families you can look around in and change.",
      footer: "This link works for one hour. If you didn't ask for it, you can ignore this email.",
    },
    back: {
      subject: "Your link back to the Caretook demo",
      preview: "Open the demo again. No password needed.",
      body: "Here's a new link to your Caretook demo. It signs you in with no password.",
      footer: "This link works once, for five minutes. If you didn't ask for it, you can ignore this email.",
    },
    button: "Open the demo",
    deleted:
      "Please don't enter real health information: expect everything in the demo to be deleted every few days.",
  },
  reminder: {
    subject: "{{summary}} · {{when}}",
    place: "At {{place}}",
    openEvent: "Open in Caretook",
    openTodo: "Open the todo",
    why: "You get these because you turned on reminder emails for {{name}}'s care group on Caretook.",
    turnOff: "Turn off reminder emails",
  },
  // The pages a reminder's unsubscribe link opens (plain HTML from the server). `<again>` is a link.
  unsubscribe: {
    ask: {
      title: "Turn off reminder emails?",
      body: "You'll stop getting reminder emails for this care group. You can turn them on again in Caretook, in this group's reminder settings.",
      button: "Turn off reminder emails",
    },
    done: {
      title: "Reminder emails are off",
      body: "You won't get reminder emails for this care group. <again>Turn them on again</again> in this group's reminder settings.",
    },
    notValid: {
      title: "This link isn't valid",
      body: "Turn reminder emails off in Caretook, in this group's reminder settings.",
    },
    failed: {
      title: "Something went wrong",
      body: "Try the link again in a minute.",
    },
  },
  assistantsRequested: {
    subject: "{{member}} asked to turn on assistants for {{group}}'s care group",
    preview: "{{member}} would like to connect their AI assistant.",
    body: "{{member}} would like to connect their own AI assistant, such as Claude or ChatGPT, to {{group}}'s care group on Caretook. Only an owner can allow that, in the group's settings under Assistants.",
    button: "Open Assistants",
    footer:
      "Nothing changes unless you turn it on. You can turn it off again at any time, which disconnects every assistant.",
  },
  staffGroupChange: {
    subject: "Caretook staff changed the members of {{group}}'s care group",
    preview: "A change to {{group}}'s care group members.",
    ownerInvited: "The Caretook team invited {{email}} to be an owner of {{group}}'s care group.",
    madeOwner: "The Caretook team made {{member}} an owner of {{group}}'s care group (they were {{from}}).",
    roleChanged: "The Caretook team changed {{member}} from {{from}} to {{to}} in {{group}}'s care group.",
    removed: "The Caretook team removed {{member}} ({{from}}) from {{group}}'s care group.",
    button: "See the members",
    footer:
      "Staff change a group's members only when a family asks. If you didn't expect this, write to {{support}} and we'll look into it.",
  },
  approveEmailChange: {
    subject: "Approve your new Caretook email",
    preview: "Approve the change to your Caretook email.",
    body: "You asked to change your Caretook email to {{email}}.",
    button: "Approve the change",
    footer: "This link works for one hour. If this wasn't you, ignore this email and change your password.",
  },
  confirmNewEmail: {
    subject: "Confirm your new Caretook email",
    preview: "Confirm this address to finish changing your Caretook email.",
    body: "Confirm this is your new Caretook email.",
    button: "Confirm my new email",
    footer: "This link works for one hour. If you didn't ask for it, you can ignore this email.",
  },
  twoFactorChanged: {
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
    button: "Open account settings",
    footer:
      "If this wasn't you, or you didn't expect it, change your password and write to {{support}} so we can look into it.",
  },
  passkeyChanged: {
    added: {
      subject: "A passkey was added to your Caretook account",
      sentence:
        "A passkey was added to your Caretook account. It can now sign in with Face ID, Touch ID or the device's screen lock.",
      password: "Your password alone doesn't sign you in while the account has a passkey.",
      // Instead, for Caretook staff whom only a passkey signs in.
      passkeyOnly:
        "Only a passkey signs you in now. Add one on a second device too, in case you lose the first.",
      footer:
        "If this wasn't you, or you didn't expect it, remove the passkey in Account settings, change your password and write to {{support}} so we can look into it.",
    },
    removed: {
      subject: "A passkey was removed from your Caretook account",
      sentence: "A passkey was removed from your Caretook account. It can no longer sign in.",
      // Only when it does: no passkey left, no two-factor, and a password on the account.
      password: "Your password signs you in again.",
      // Instead, for Caretook staff who had only a passkey to sign in with: every other way is back.
      passkeyOnly: "Your password or an emailed link or code signs you in again.",
      footer:
        "If this wasn't you, or you didn't expect it, change your password and write to {{support}} so we can look into it.",
    },
    // Staff took them all off for someone who lost theirs; no word of the password, which may need a code or not exist.
    staffRemoved: {
      subject: "Caretook staff removed your passkeys",
      sentence:
        "Caretook staff removed the passkeys from your account and signed it out on every device. Sign in with an emailed link or code, then add a new passkey in Account settings.",
      footer: "If you didn't ask for this, write to {{support}} so we can look into it.",
    },
    button: "Open account settings",
  },
  // To Caretook staff whom only a passkey signs in, who asked for a sign-in email.
  passkeyOnlySignIn: {
    subject: "Sign in to Caretook with your passkey",
    only: "This account signs in with a passkey only.",
    lost: "If you lost it, ask another Caretook admin to take it off your account.",
    footer: "If you didn't ask to sign in, you can ignore this email.",
  },
  waitlistInvite: {
    subject: "Your invitation to Caretook",
    preview: "Your spot on Caretook is ready.",
    body: "Thanks for asking to join Caretook: your spot is ready. Caretook helps family and helpers share what's going on with someone's care.",
    codeIntro: "Use this access code to make your account and start your care group:",
    button: "Start your care group",
    help: "New to Caretook? Read how to set up your care group, step by step.",
    footer: "The code works once, for {{days}} days. If you didn't ask to join, you can ignore this email.",
  },
});
