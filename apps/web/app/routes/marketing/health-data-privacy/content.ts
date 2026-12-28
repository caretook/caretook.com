import type { LegalPageContent } from "../sections/legal";

/**
 * Consumer health data privacy notice (the user approved the text), for Washington's My Health My Data Act and similar state laws:
 * what consumer health data is collected, why, from where, who it's shared
 * with, and how to use the rights. The Spanish one says the same: change both.
 *
 * Keep it true: describe only what the product does today, checked against
 * `ops/data-copies.md`, `ops/data-requests.md` and the code. The company, the
 * providers, calendars, assistants, deletion and changes are worded as on the
 * privacy page (`privacy/content.ts`).
 */
export const content = {
  meta: {
    title: "Consumer health data notice",
    description:
      "What consumer health data Caretook collects, why, who it's shared with, and how to use your rights under Washington's My Health My Data Act.",
  },
  heading: "Consumer health data privacy notice",
  lastUpdated: "2026-12-27",
  draft: false,
  intro: [
    "Caretook is built to hold health information about someone you care for. Washington's My Health My Data Act, and similar laws in other states, give people specific rights over that kind of information. This notice explains how those rights work at Caretook.",
    "It adds to our [Privacy policy](/privacy), which covers everything else. We apply this notice to everyone who uses Caretook, wherever they live.",
  ],
  sections: [
    {
      id: "what-it-covers",
      heading: "What this notice covers",
      summary:
        '"Consumer health data" means information that identifies a person and is about their physical or mental health. In Caretook, that\'s most of what a care group records.',
      formal: [
        'This notice applies to "consumer health data" as defined in the Washington My Health My Data Act (RCW 19.373) and similar laws: personal information that is linked or reasonably linkable to a consumer and that identifies the consumer\'s past, present or future physical or mental health status. It applies to Interrobang Consulting, LLC ("Caretook", "we", "us").',
        "In a care group, consumer health data is usually about the person being cared for, and is entered by the members of the group.",
      ],
    },
    {
      id: "data-we-collect",
      heading: "Health data we collect",
      summary:
        "What your care group records about the person you care for: their profile, symptoms, vital signs, conditions, allergies, medications, notes, events, todos, documents and photos, where they're cared for, and their contacts.",
      formal: [
        "Categories of consumer health data we collect, along with who added or changed each record, and when:",
        {
          list: [
            "The profile of the person being cared for, and the fact that they receive care: name, preferred name, date of birth, pronouns, language, time zone, blood type, code status (their wishes in an emergency), notes for helpers and daily routine; their phone numbers, email and address; and their insurance plans.",
            "Allergies and medical conditions, or that there are none known.",
            "Medications, their schedules, and the doses your group logs.",
            "Symptoms and their severity, as described by the group's members.",
            "Vital signs and body measurements: blood pressure, heart rate, temperature, oxygen saturation, respiratory rate, weight, blood glucose, bowel movements, urine output and sleep.",
            "Notes and events about health and care, such as daily notes, appointments, visits and falls, including the free text written in them.",
            "Todos, and the tags put on any of these records.",
            "Care periods: where the person was cared for, such as at home, in a hospital or in a nursing home, and when.",
            "Documents and photos, such as an ID, an insurance card, a medical directive or a photo on an entry, and the text read from the ones put into Jot or added as Paperwork.",
            "Information about the contacts a group saves, such as clinicians, practices, pharmacies, relatives, friends and neighbors: names, specialties or relationships, phone numbers, emails, addresses, websites and notes about them.",
            "The people around the person being cared for: the group's members, with the contact details they add for themselves, the contact details their group enters for them, and how they are related to that person, and the name, relationship and phone number of emergency contacts outside the group, who may not have an account.",
            "What the app works out from these records, only to show it back to your care group, remind its members or answer an AI assistant a member connects: for example, the latest readings, a reading outside the typical range, or a dose that is due. We do not create health inferences for any other purpose.",
            "What you tell us about someone's health when you write to us or ask to join Caretook.",
            "What you send us when you report a problem: what you write, technical details we show you before you send, and a picture if you add one, which may show health information about the person being cared for. Caretook staff see it. It is deleted with your account, or 90 days after we close the report, whichever comes first.",
          ],
        },
      ],
    },
    {
      id: "sources",
      heading: "Where it comes from",
      summary:
        "From you and the other members of your care group, including through a Google Calendar (coming soon) or an AI assistant a member connects. We don't buy health data or get it from data brokers.",
      formal: [
        "We collect consumer health data from these sources:",
        {
          list: [
            "You and the other members of your care group, who enter it.",
            "A member's connected Google Calendar: changes made in the calendar Caretook keeps there, and events added to it. We never read the member's other calendars.",
            "A member's own AI assistant, if they connect one and allow it to add and change records for them.",
            "Our staff, if they set up a care group for a family: they enter the name of the person being cared for.",
            "Anyone who writes to us or asks to join Caretook.",
          ],
        },
        "We do not obtain consumer health data from data brokers or advertisers.",
      ],
    },
    {
      id: "why",
      heading: "Why we collect and use it",
      summary:
        "Only to give your care group the service it asked for: keeping, showing and syncing its records, sending the reminders and connections its members turn on, keeping it all secure, and answering you when you write to us.",
      formal: [
        "We collect and use consumer health data only with consent, or as necessary to provide the Service you requested, for these purposes:",
        {
          list: [
            "storing care records and showing them to the members of the care group they belong to;",
            "syncing records between members' devices, including for offline use;",
            "sending the reminders a member turns on, and sharing with a calendar or an AI assistant a member connects;",
            "responding to your messages and requests, and to problem reports, which our staff may do with the help of AI tools;",
            "securing the Service, preventing fraud and abuse, and responding to security incidents;",
            "complying with law and enforcing our [Terms](/terms).",
          ],
        },
        "We do not use consumer health data for advertising, and no advertising or analytics tool has access to it.",
      ],
    },
    {
      id: "sharing",
      heading: "Who we share it with",
      summary:
        "With the people in your care group, the service providers that run Caretook for us, the calendars or AI assistants that members choose to connect, and the service that delivers notifications to a device where a member turns them on. Others get it only in the few cases listed here. We never sell health data.",
      formal: [
        "Categories of recipients with whom we share consumer health data:",
        {
          list: [
            "Members of the care group the data belongs to, according to their role, with consent (see [Consent](#consent)). Every member of the group can see the home address of the person being cared for, and the name, relationship and phone number of emergency contacts outside the group. Only owners, admins and caretakers see the phone numbers, email and insurance of the person being cared for, and ID and insurance documents.",
            "People invited to the group or asking to join it: before they agree to anything, the invitation shows them the name of the person being cared for.",
            "Google, or the company behind another calendar app, when a member connects that calendar.",
            "The vendor of an AI assistant, when a member connects it (see [Connecting your own AI assistant](#own-assistant)).",
            "Service providers (processors) that run the Service on our behalf, named below.",
            "Apple, Google or a browser's maker, when a member turns on notifications for a device: each reminder of an event, a todo or a dose goes through the service that delivers that device's notifications. A phone's notification says only that there is an event, that a todo is due, or that something is due or not marked yet, and when: never a medicine or a name. A browser's is encrypted so its push service can't read it. These services also see when each one is sent, dose reminders included. These services are not our processors and work under their own terms (see our [Privacy policy](/privacy#sharing)).",
            "Google Maps, when someone taps an address to see it on a map: their device opens Google Maps with that address.",
            "Government authorities and others, if required by law, subpoena or court order, or when we believe in good faith that it is necessary to protect someone's safety.",
            "Another company, if Caretook is involved in a merger, acquisition or sale of assets, as described in our [Privacy policy](/privacy#sharing).",
          ],
        },
        { subheading: "Service providers" },
        "We use them only to run the Service. Each handles information under its own published terms. Between them they can hold any of the categories listed under [Health data we collect](#data-we-collect). Our current service providers are:",
        {
          list: [
            "Neon: our database.",
            "PowerSync: keeps the copies on your group's devices in sync.",
            "Vercel: runs our website and servers, and stores documents and photos.",
            "Resend: sends our email.",
            "Amazon Web Services: the keys that protect documents and photos.",
            "The company that hosts our email inbox: the messages you send us.",
            "Anthropic: the AI tools our staff may use on support messages, problem reports and account admin.",
          ],
        },
        { subheading: "A calendar a member connects" },
        "Any member can connect their own Google Calendar (coming soon), or follow a care group in another calendar app through a private link (a feed). This is optional. Google, or the company behind the calendar app, then gets the name of the person being cared for and the times of events and of todos with a date. Titles, places and contacts' names are sent only if that member agrees and the group's owners allow it. The text of notes is not sent. These companies are not our service providers: their own terms apply to what they receive. Anyone who has a feed link can read that calendar without signing in, so keep it private. What happens to the calendar when you disconnect, leave or delete is in our [Privacy policy](/privacy#sharing).",
        { subheading: "What we never do" },
        "We do not have affiliates that receive consumer health data. We do not sell consumer health data, and we do not use geofencing around health care facilities.",
      ],
    },
    {
      id: "own-assistant",
      heading: "Connecting your own AI assistant",
      summary:
        "If you connect an AI assistant you already use, the health data you can see in the care groups you connect it to goes to the vendor you chose, under its terms. If you allow it, the assistant can also add and change records for you, and remove some of them. Personal contact details (members', the care recipient's, emergency contacts') are left out. It's off until a group owner turns it on, and you can disconnect it from any group in Settings, Devices.",
      formal: [
        "A care group member can choose to connect an AI assistant (for example Claude or ChatGPT) to one or more of their care groups, but only to a group whose owner has turned this on; it is off by default. The two easier roles can't connect one.",
        { subheading: "What is sent, and to whom" },
        "When the assistant asks, we send it the health data the connecting member can see in the connected group it asks about: the timeline, notes and events, vitals, medications and what is due, todos, care periods, contacts, tags, the names and roles of members, the names and relationships of emergency contacts outside the group, and the care recipient's name, age, pronouns, language, the city and state they live in, code status, blood type, notes for helpers, allergies and medical conditions. We do not send insurance details, the date of birth, the daily routine, or personal contact details: members', the care recipient's (their street address and ZIP code included) or emergency contacts' (the phone number, address and website of a clinician, practice, pharmacy or lab can be sent). If someone typed one of these into a note or other text, the assistant can read it there. The data goes to the AI vendor the member chose, under that vendor's terms, not ours, including whether it keeps the conversation or uses it to train its models.",
        "We do not send documents and photos unless an owner of the group lets assistants see files, which is off by default. With it on, and once the member has agreed to it, the assistant can list the files that member can see (each one's name, kind and date, what it is on, and any warning that it may be disturbing) and look at the pictures. It gets a PDF's name, not what is inside. To show a picture, our servers decrypt it for that one answer and keep no decrypted copy. Files saved as an ID or an insurance card are never sent. Any other picture is sent as it is, so it can show personal details, such as a birthday or an address.",
        { subheading: "What it can change" },
        "If the member allows it, the assistant can also add and change records for them as far as their role allows, such as entries, todos, medications, contacts, conditions, allergies and tags, and remove some of them. An owner can limit a group's assistants to reading.",
        { subheading: "What we keep" },
        "Before connecting, the member agrees to this in a separate statement. We keep a record of that consent and of the connection to each group: the assistant's name, whether it may read or also write, when it was connected and when it was last used. We also keep the sign-in tokens that keep it connected, and the web address it returns to when it connects. We keep these until the care group or the member's account is deleted, also after a disconnect, except the sign-in tokens, which are deleted once they expire. Entries and todos marked as made through the assistant also hold its name. It can stay there, even after the member's account, or the entry or todo itself, is deleted, until the group is deleted. We do not keep a record of what the assistant asked for or read. If a request fails because of a fault on our side, our server log notes which tool it used and the member's id.",
        { subheading: "How to stop" },
        "You can withdraw consent by disconnecting the assistant in Settings, Devices; a group's owners and admins can disconnect any member's assistant, and an owner can turn the feature off for the whole group. Disconnecting from one group leaves the assistant connected to the member's other groups. This stops further access but does not delete what the vendor already received: use the vendor's own controls for that. See [Consent](#consent) and our [Privacy policy](/privacy#own-assistant).",
      ],
    },
    {
      id: "security",
      heading: "How we protect it",
      summary:
        "Care records are encrypted in transit and where we store them, and access is limited by role. Caretook staff don't browse your care information. We look only when you ask for help that needs it, or to investigate a security problem or a bug that may have exposed or damaged your information. We also read the problem reports people send us, which may show it.",
      formal: [
        "We encrypt consumer health data in transit, and at rest in our databases and their backups, our sync copies, the documents and photos you add, and the email the Service sends. That list does not include our email inbox, which holds what you write to us and our replies, or our technical logs. We check access on our servers for every read and every change, so each member gets only what their role allows. The offline copy on your device is protected by your device's own security: we do not encrypt it ourselves, except for documents and photos.",
        "To run the Service, our staff can see the name of the person being cared for, the group's members, how many entries, medications and contacts the group has, and the messages people send us. Caretook staff do not browse care records. We look at them only when someone asks us for help that needs it, or to investigate a security problem or a bug that may have exposed or damaged information. Our rules require us to record that access and to tell the care group's owners afterwards. Problem reports are different: when someone sends us one, we open it, and it may show care information. We record each time we open one, but we don't tell the group's owners. More detail is in the [Privacy policy](/privacy#security).",
      ],
    },
    {
      id: "consent",
      heading: "Consent",
      summary:
        "We ask for your agreement when you sign up and before you join a care group, and we ask again before sharing health data for anything beyond running Caretook for you. You can withdraw consent at any time.",
      formal: [
        "We collect consumer health data with your consent, or where collection is necessary to provide the Service you asked for. When you sign up, we ask you to agree to this notice. By creating a care group or adding care records, you confirm that you have the authority of the person being cared for, or of their legal representative, to record that information and share it with the members of the group.",
        "Sharing data with a new member of a care group happens through an invitation, and the person joining is asked to agree to how the group's information is shared before they can see its records. When you invite someone by email, we ask you to confirm that the person being cared for, or the person who speaks for them, agreed to it. Connecting an AI assistant, and sending titles, places and contacts' names to a calendar or in reminder emails, each need the member's own agreement.",
        "Apart from the legal, safety and business reasons listed under [Who we share it with](#sharing), we will ask for separate consent before sharing consumer health data for any purpose other than providing the Service.",
        "You may withdraw consent at any time by leaving a care group, removing members (if your role allows it), disconnecting a calendar or an assistant, or writing to privacy@caretook.com. Withdrawing consent does not by itself delete what you added to a group (see [Your rights](#your-rights)), and may mean we can no longer provide parts of the Service.",
      ],
    },
    {
      id: "your-rights",
      heading: "Your rights",
      summary:
        "You can ask whether we hold your health data and see it, learn who it's been shared with, have it deleted, and withdraw consent. When an entry is deleted its words go, but a few facts, such as its type and time, stay until the group is deleted. We won't treat you differently for asking.",
      formal: [
        "You have the right to:",
        {
          list: [
            "confirm whether we collect, share or sell your consumer health data, and access that data. You can download what you can see in your care groups yourself, in Settings, Account. Documents and photos are listed in that file, not included; the text read from them is included;",
            "receive a list of all third parties and affiliates with whom we have shared or sold it, and an active email address or other contact for each;",
            "withdraw consent to our collection and sharing of it;",
            "have it deleted, yourself in the app or by asking us (see [How to make a request](#requests)), as described below;",
            "not be discriminated against for exercising these rights.",
          ],
        },
        { subheading: "Deleting your account" },
        "You can delete your account yourself in the app (Settings, Account) while you are online. If you are the only owner of a care group with other members, first make another member an owner or delete the group. The care groups only you belong to are deleted with your account. Entries and other records you added to care groups you shared stay with the group, and show as added by “Former member”. Those records belong to the group, but you can ask us to delete the entries and todos you added there. Before we do, we make sure you know what the other members would lose, and we may let the group's owners know. If you still want them deleted, we delete them, within the time limit for your request. The group's shared lists, such as medications, contacts and conditions, stay, and so do repeating events and the later dates of a repeating todo. Our staff can also delete an account, and those entries and todos, without being asked.",
        { subheading: "Deleting records or a care group" },
        "When an entry is deleted, its words are cleared from our database at once. Some facts stay, hidden from the group, until the group is deleted, such as the entry's type, time and author, a symptom's name, and which medication a dose was for. Deleting another record, such as a medication or a todo, also clears its words and leaves facts such as its dates and status; doses already logged stay whole. A document or photo that is removed, or that is on a deleted entry, contact, medication, todo or care period, is deleted with its name and the text read from it after 30 days. An owner can delete a care group: its records are deleted from our database at once, for every member, and its documents and photos within days. [Deleting your information](/privacy#deletion) in our Privacy policy says more about what stays after each kind of deletion.",
        { subheading: "Copies" },
        "When you ask us to delete your data, we also tell the service providers and others we shared it with. Copies of what was deleted are gone from our database's backups and history within 30 days, and our sync service clears out old versions regularly. Email we sent is kept for 30 days, and up to a week longer in our email provider's own backups. Members' devices clear their copies the next time they sync. We can't reach what a member has downloaded or printed, or what a calendar app or an AI assistant has already received.",
      ],
    },
    {
      id: "requests",
      heading: "How to make a request",
      summary:
        "Email privacy@caretook.com or use our contact page. We'll check who is asking, then answer within 45 days. We never ask for an identity document or health details.",
      formal: [
        "Send requests to privacy@caretook.com or through the [contact page](/contact) (choose the privacy topic). We will respond within 45 days of receiving your request. If we need more time (up to 45 additional days), we will tell you why. Requests are free up to twice a year.",
        "First we check who is asking. A request about your own account must come from the account's email address, or we write to that address and wait for your yes. You may also use an authorized agent: we ask you to confirm from that same address. We never ask for an identity document or for health details.",
        "Because a care group's records describe the person being cared for, requests about those records may come from that person, their legal representative, or an owner of the care group. We check an owner by their own account's email address. For the others, we ask a group owner to confirm, or ask for something that shows their authority to act. We decide each of these requests on its own.",
      ],
    },
    {
      id: "appeals",
      heading: "Appeals",
      summary:
        "If we turn down your request, you can ask us to look again. If you're still not satisfied, you can complain to your state's attorney general.",
      formal: [
        'If we decline to act on your request, we will explain why and how to appeal. To appeal, reply to our decision or write to privacy@caretook.com with "Appeal" in the subject. We will respond in writing within 45 days, explaining any action taken. If your appeal is denied, you may contact the Washington State Attorney General at www.atg.wa.gov/file-complaint, or the attorney general of your state.',
      ],
    },
    {
      id: "changes",
      heading: "Changes to this notice",
      summary:
        "If we change this notice, we'll update the date at the top. Before an important change takes effect, we'll post a notice in the app. A change that needs your agreement doesn't apply to you until you agree.",
      formal: [
        'We may update this notice. The "last updated" date shows when it last changed. Before an important change takes effect, especially one to what health data we collect or how we use or share it, we will post a notice in the app. If a change needs your agreement, it does not apply to you before you agree.',
      ],
    },
    {
      id: "contact",
      heading: "Contact us",
      summary: "Questions about this notice: privacy@caretook.com, or our contact page.",
      formal: [
        "Interrobang Consulting, LLC. For privacy: privacy@caretook.com. For help with Caretook: support@caretook.com. You can also reach us through the [contact page](/contact).",
      ],
    },
  ],
} satisfies LegalPageContent;
