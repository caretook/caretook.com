import type { LegalPageContent } from "../sections/legal";

/**
 * How to delete an account: the steps, asking us instead, and what goes and
 * stays. Rendered by `LegalPage` like the legal pages, but a `site` page: a
 * how-to, not a document people accept.
 *
 * It promises nothing the privacy policy doesn't: its facts are that page's
 * "Deleting your information" and "How long we keep it" (`../privacy/content.ts`),
 * which follow `ops/data-copies.md`. Change them together. The steps use the
 * app's own labels (`legal.test.ts` holds them to the catalogs).
 */
export const content = {
  meta: {
    title: "Delete your account",
    description:
      "How to delete your Caretook account, in the app or by asking us, what is deleted with it, what stays, and for how long.",
  },
  heading: "Delete your account",
  lastUpdated: "2026-12-30",
  draft: false,
  intro: [],
  sections: [
    {
      id: "delete-it-yourself",
      heading: "Delete it yourself",
      formal: [
        {
          steps: [
            "Sign in to Caretook, in the app or in a browser at caretook.com.",
            "Open Settings, then Account.",
            "Open Data.",
            "Under “Delete my account”, choose “Delete account”.",
            "Type your account's email address, then choose “Delete account” again.",
          ],
        },
        "This cannot be undone.",
        { subheading: "What can stop you" },
        {
          list: [
            "You need to be online.",
            "If you are the only owner of a care group that has other members, first make another member an owner, or delete the group.",
          ],
        },
      ],
    },
    {
      id: "ask-us",
      heading: "Ask us to do it",
      formal: [
        "If you can't get into the app, or would rather not do it yourself, write to [privacy@caretook.com](mailto:privacy@caretook.com) or use the [contact page](/contact).",
        "We will verify your request, respond within 45 days, and confirm when the deletion is done. If you are the only owner of a care group that has other members, that has to be settled first here too.",
      ],
    },
    {
      id: "what-goes-and-stays",
      heading: "What goes, what stays, and for how long",
      formal: [
        { subheading: "What is deleted" },
        {
          list: [
            "Your sign-in and your contact details, including the ones care groups have for you.",
            "Care groups only you belong to, with all their records.",
            "Invitations sent to you, and your requests to join a group.",
            "Contact messages sent from your account's exact email address, and problem reports you sent, with any picture.",
            "The calendar we made in your Google account, if one is still connected.",
            "Your phone numbers, email and address on a contact a care group had saved for you. The name, relationship and notes the group wrote stay.",
          ],
        },
        { subheading: "What stays" },
        {
          list: [
            "Entries and other records you added to care groups you shared. They belong to the group, and show as added by “Former member”. You can ask us to delete the entries and todos you added.",
            "Your name where someone typed it or mentioned you with an @, and on todos still assigned to you when you left a group or were removed from it.",
            "The record of what you agreed to, without your name or email address.",
            "If email to your address bounced or was reported as spam, a record of the address, so we don't write to it again.",
            "Our log of staff actions, which can include an email address.",
            "The copy of any message you sent us that is in our support inbox, until we delete it there.",
          ],
        },
        { subheading: "How long copies last" },
        {
          list: [
            "Our database's backups and history: up to 30 days.",
            "Email we sent you: 30 days, and up to a week longer in our email provider's own backups.",
            "Documents and photos of a deleted care group: gone within days.",
            "Other members' devices: until the next time they sync.",
          ],
        },
        "We can't reach what someone has downloaded or printed, or what a calendar app or an AI assistant has already received. We may keep limited information where the law requires it, and we will tell you if we do.",
        "The full text is in our [Privacy policy](/privacy#deletion).",
      ],
    },
  ],
} satisfies LegalPageContent;
