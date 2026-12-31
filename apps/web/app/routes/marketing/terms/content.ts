import type { LegalPageContent } from "../sections/legal";

/**
 * Terms of use (the user approved the text). The Spanish one says the same: change both.
 *
 * Keep it true: describe only what the product does today, checked against the
 * code and `ops/data-copies.md`. The company, the addresses, deletion and
 * changes are worded as on the privacy page (`privacy/content.ts`).
 */
export const content = {
  meta: {
    title: "Terms",
    description:
      "The terms for using Caretook: your account, your care group's records, what Caretook is and isn't, and early access.",
  },
  heading: "Terms of use",
  lastUpdated: "2026-12-31",
  draft: false,
  intro: [
    "These terms are the agreement between you and Caretook when you use the website or the app. Each section starts with a short summary in plain words, followed by the formal text. If the two ever seem to differ, the formal text applies.",
    "How we handle your information is in our [Privacy policy](/privacy) and our [Consumer health data notice](/health-data-privacy).",
  ],
  sections: [
    {
      id: "agreement",
      heading: "The agreement",
      summary: "By using Caretook, you agree to these terms. If you don't agree, please don't use it.",
      formal: [
        'These Terms of Use ("Terms") are an agreement between you and Interrobang Consulting, LLC ("Caretook", "we", "us") governing your use of the website at caretook.com, the Caretook web app and any Caretook mobile app (the "Service"). By creating an account or using the Service, you agree to these Terms and acknowledge our [Privacy policy](/privacy).',
      ],
    },
    {
      id: "not-medical-advice",
      heading: "Caretook isn't medical care",
      summary:
        "Caretook is a place to keep notes and records. It doesn't give medical advice, doesn't watch for emergencies, and isn't a substitute for a doctor. In an emergency, call 911.",
      formal: [
        'The Service is a record-keeping and coordination tool. It does not provide medical advice, diagnosis or treatment, is not a medical device, and does not monitor entries or alert anyone to health conditions. The app marks a reading outside a typical range, with messages such as "That\'s unusual. Double-check it before saving", and warns when a dose does not fit the schedule or limits your group entered. These marks and warnings only compare what was typed. They are not medical advice, and they can be missing or wrong.',
        "Always seek the advice of a qualified health care provider about a medical condition. Never rely on the Service in an emergency: call 911 or your local emergency number.",
      ],
    },
    {
      id: "accounts",
      heading: "Your account",
      summary:
        "You must be 13 or older. If you're under 18, a parent or guardian must agree to these terms for you. Keep your sign-in details safe, and tell us if you think someone else has used your account.",
      formal: [
        "You must be at least 13 years old to use the Service. If you are under 18, or not yet an adult where you live, you may use it only if your parent or legal guardian has read these terms and agrees to them on your behalf. Access is currently by invitation or access code. You are responsible for the accuracy of your account information, for keeping your credentials confidential, and for activity under your account. Notify us promptly at support@caretook.com if you suspect unauthorized use.",
      ],
    },
    {
      id: "care-groups",
      heading: "Care groups and consent",
      summary:
        "A care group holds someone else's health information. Only record and share it with that person's permission (or their legal representative's), and only invite people they'd want to see it.",
      formal: [
        "When you create a care group, add records to one, or invite someone to one, you represent that you have the authority of the person being cared for, or of their legal representative, to record their information and share it with the group's members.",
        "Care group owners and admins decide who belongs to a group and what role each member has. Only an owner can add, change or remove another owner, or delete the group. Our staff can also change a member's role or remove a member, and we email the group's owners when they do. Without that email, they can invite an owner to a group that has none, and delete an account. They can also delete the entries and todos a person added to shared groups, for example when that person asks us to. Those records belong to the group, so before we delete them at a person's request we make sure they know what the group would lose, and we may let the group's owners know, but the choice stays theirs (see [Deleting your information](/privacy#deletion)). Members with the caretaker role or above can add, change and delete most care records. Some things, such as changing emergency contacts or deleting a tag, are only for owners, or for owners and admins. Easy helpers can add entries, and change or delete only their own. Viewers can read most records but not change them. Any member can take an open todo or event role, and tick off their own todos. You are responsible for choosing members and roles carefully.",
      ],
    },
    {
      id: "your-content",
      heading: "Your content",
      summary:
        "What you add to a care group belongs to the group, and its owners look after it for the family, not you alone and not us. You let us store and show it only so we can run Caretook for the group.",
      formal: [
        "Content you add to a care group belongs to that care group, and the group's owners control it on the group's behalf: they decide who belongs to the group, and only they can delete the group and everything in it. You keep ownership of anything else you submit to the Service, such as your account details. For all of it (\"Your Content\"), you grant Caretook a limited, non-exclusive, worldwide, royalty-free license to host, store, copy, transmit and display Your Content solely to provide the Service to you and the members of the care groups it is in, including the calendars and AI assistants those members choose to connect, and for no other purpose. This license ends when Your Content is deleted from the Service, except for what stays for a time after that: facts a deleted record leaves, such as its type and time, until the care group is deleted; removed documents and photos, for 30 days; copies in the backups and history of our database, for up to 30 days; and old versions in our sync service, which clears them out regularly. [Deleting your information](/privacy#deletion) in our Privacy policy says what stays.",
        "Records in a care group are shared with that group's members, and other members may rely on them. Records you add stay with the group if you leave it or delete your account. You can still ask us to delete them, as described in [Deleting your information](/privacy#deletion).",
      ],
    },
    {
      id: "acceptable-use",
      heading: "Using Caretook fairly",
      summary: "Use Caretook to care for someone, not to harm, spy on, or harass anyone, or to break it.",
      formal: [
        "You agree not to:",
        {
          list: [
            "use the Service to record information about a person without the authority described in [Care groups and consent](#care-groups);",
            "harass, threaten or harm anyone, or upload unlawful content;",
            "try to access accounts, care groups or data that you are not authorized to access;",
            "interfere with, overload or reverse engineer the Service, except where the law allows;",
            "use automated means to scrape or collect data from the Service, other than a calendar or an AI assistant connected in the way the app offers;",
            "resell or provide the Service to others as a commercial offering.",
          ],
        },
      ],
    },
    {
      id: "early-access",
      heading: "Early access",
      summary:
        "Caretook is free for families, and what's free today stays free. We'd only ever charge for something new that costs more to run. It's still being built, so features may change, and it may sometimes be unavailable.",
      formal: [
        "The Service is free of charge for families, and what's free today stays free. We'd only ever charge for something new that costs more to run. This is a promise about price: the Service is still being built, and features may change, be added or be removed. If we ever offer something paid, we will tell you in advance, and you will not be charged without agreeing to pay.",
        "Much of the Service works offline, for up to 3 days at a time, and syncs when you reconnect. Some things, such as inviting people, need a connection. When two people change the same record while apart, the last change to reach us may replace the other. The text of notes and events is merged instead. Please don't rely on Caretook as the only copy of information that matters.",
      ],
    },
    {
      id: "ending",
      heading: "Ending your use",
      summary:
        "You can stop using Caretook and delete your account at any time. If you're the only owner of a care group with other members, make someone else an owner or delete the group first. Any care group only you are in is deleted with your account, and what you added to shared groups stays there. We may close accounts that seriously break these terms, or if the law requires it or we stop offering Caretook.",
      formal: [
        "You may stop using the Service at any time, and delete your account in the app or ask us to delete it, as described in the [Privacy policy](/privacy#deletion). If you are the only owner of a care group that has other members, you must first make another member an owner or delete the group. Deleting your account also deletes the care groups only you belong to. Records you added to care groups you shared stay with the group. We may suspend or terminate access to the Service if you materially breach these Terms, if required by law, or if we stop offering the Service, in which case we will give reasonable notice where we can and a way to request a copy of your care records.",
      ],
    },
    {
      id: "disclaimers",
      heading: "Disclaimers",
      summary:
        "We work hard to keep Caretook reliable and safe, but we can't promise it will never fail or be wrong.",
      formal: [
        'TO THE FULLEST EXTENT PERMITTED BY LAW, THE SERVICE IS PROVIDED "AS IS" AND "AS AVAILABLE", WITHOUT WARRANTIES OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NON-INFRINGEMENT. WE DO NOT WARRANT THAT THE SERVICE WILL BE UNINTERRUPTED, ERROR-FREE OR SECURE, OR THAT CONTENT ENTERED BY USERS IS ACCURATE.',
      ],
    },
    {
      id: "liability",
      heading: "Limits on liability",
      summary:
        "If something goes wrong, our responsibility is limited, as far as the law allows. We aren't responsible for indirect losses or lost data, and the most we would owe you for a claim is US $100 or what you paid us in the 12 months before it, whichever is more.",
      formal: [
        "TO THE FULLEST EXTENT PERMITTED BY LAW, CARETOOK WILL NOT BE LIABLE FOR ANY INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL OR PUNITIVE DAMAGES, OR FOR ANY LOSS OF DATA, ARISING FROM YOUR USE OF THE SERVICE. OUR TOTAL LIABILITY FOR ANY CLAIM RELATING TO THE SERVICE WILL NOT EXCEED THE GREATER OF US $100 OR THE AMOUNT YOU PAID US IN THE 12 MONTHS BEFORE THE CLAIM AROSE. Some jurisdictions do not allow these limitations, so they may not apply to you.",
      ],
    },
    {
      id: "law",
      heading: "Governing law and disputes",
      summary:
        "These terms follow the laws of North Carolina. If you have a dispute with us, write to us first so we can try to settle it. If we can't, it goes to the courts in North Carolina, not to arbitration. You keep the consumer rights that can't be waived.",
      formal: [
        "These Terms are governed by the laws of the State of North Carolina, without regard to its conflict of laws rules. If you have a dispute with us, you agree to write to us first, at support@caretook.com, so that we can try to settle it together. If we cannot settle it, the dispute will be decided by the state or federal courts in North Carolina, and you and we accept the authority of those courts. These Terms do not require arbitration. Nothing in these Terms limits rights you have under consumer protection laws that cannot be waived.",
      ],
    },
    {
      id: "changes",
      heading: "Changes to these terms",
      summary:
        "If we change these terms, we'll update the date at the top. Before an important change takes effect, we'll post a notice in the app. A change that needs your agreement doesn't apply to you until you agree.",
      formal: [
        'We may update these Terms. The "last updated" date shows when they last changed. Before an important change takes effect, we will post a notice in the app. If a change needs your agreement, it does not apply to you before you agree, and using the Service does not count as agreeing.',
      ],
    },
    {
      id: "contact",
      heading: "Contact us",
      summary: "Questions about these terms: support@caretook.com, or our contact page.",
      formal: [
        "Interrobang Consulting, LLC. For help with Caretook: support@caretook.com. For privacy: privacy@caretook.com. You can also reach us through the [contact page](/contact).",
      ],
    },
  ],
} satisfies LegalPageContent;
