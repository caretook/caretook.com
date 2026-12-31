import type { LegalPageContent } from "../sections/legal";

/**
 * Privacy policy (the user approved the text). Written to AGENTS.md's
 * _Compliance_ section. The Spanish one says the same: change both.
 *
 * Keep it true: describe only what the product does today, checked against
 * `ops/data-copies.md` and the code. The marketing site's promises (no ads, no
 * trackers, deletion) live here too, so a change to them, such as adding
 * analytics, updates this page in the same change (`ops/legal-changes.md`).
 */
export const content = {
  meta: {
    title: "Privacy policy",
    description:
      "How Caretook collects, uses and protects your information and your family's health information, and the choices you have.",
  },
  heading: "Privacy policy",
  lastUpdated: "2026-12-31",
  draft: false,
  intro: [
    "Caretook helps a family keep track of someone's care. That means you trust us with health information about a person you love. This policy explains what we collect, why, who can see it, and what you can do about it.",
    "Each section starts with a short summary in plain words, followed by the formal text. If the two ever seem to differ, the formal text applies. If you live in Washington State, or anywhere with a similar health data law, our [Consumer health data notice](/health-data-privacy) also applies to you.",
  ],
  sections: [
    {
      id: "who-we-are",
      heading: "Who we are",
      summary:
        "Caretook is run by Interrobang Consulting, LLC. You can reach us about privacy at privacy@caretook.com or through our [contact page](/contact).",
      formal: [
        'This privacy policy describes how Interrobang Consulting, LLC ("Caretook", "we", "us") collects, uses, discloses and protects personal information through the website at caretook.com, the Caretook web app and any Caretook mobile app (together, the "Service").',
        "Questions about this policy can be sent to privacy@caretook.com or through the [contact page](/contact).",
      ],
    },
    {
      id: "hipaa",
      heading: "Caretook and HIPAA",
      summary:
        "Caretook is a tool for families, not for doctors, hospitals or insurers. HIPAA doesn't apply to us, so we protect your information under this policy, the FTC's rules and state health privacy laws instead.",
      formal: [
        'Caretook is a consumer service. We are not a "covered entity" or a "business associate" under the Health Insurance Portability and Accountability Act (HIPAA). We do not provide the Service on behalf of health care providers, health plans or health care clearinghouses, and we do not enter into business associate agreements.',
        "Because HIPAA does not apply, the information you put into Caretook is protected by this policy, by the Federal Trade Commission Act, by the FTC Health Breach Notification Rule (16 CFR Part 318), and by applicable state laws, including Washington's My Health My Data Act (see our [Consumer health data notice](/health-data-privacy)).",
        "If you copy information from a doctor's records into Caretook, the copy in Caretook is covered by this policy, not by your doctor's HIPAA notice.",
      ],
    },
    {
      id: "what-we-collect",
      heading: "What we collect",
      summary:
        "Your account details, the care information you and your family add (such as notes, symptoms, medications, conditions, documents and contacts), and the technical information needed to sign you in, keep everyone's copy in sync and prevent abuse.",
      formal: [
        { subheading: "Information you give us" },
        {
          list: [
            "Account information: your name, email address, password (stored only as a one-way hash) and the color and icon you choose for your picture. If you turn on two-factor sign-in, also its secret and backup codes, stored encrypted.",
            "Your own contact details, if you add them: phone numbers, a contact email and an address. You choose, for each care group you are in, which of them it sees. Everyone in that group then sees those.",
            "Contact details for you in one care group: a phone number, an email, an address and how you are related to the person being cared for. You can enter them, and so can the group's owners and admins, and its caretakers unless you are an owner or admin, without asking you first. If the group had also saved you as a contact, the details it saved are used too. Everyone in that group sees them, in place of the ones on your account. You can change or remove them.",
            "Settings: your language, preferred units, reminders and display choices.",
            "Care group information: the care group's name, its members and their roles, and the email addresses of people invited to it.",
            "The person being cared for: name, preferred name, date of birth, pronouns, language, time zone, blood type, code status (their wishes in an emergency), allergies, medical conditions, notes for helpers and daily routine; their phone numbers, email and address; and their insurance plans.",
            "Emergency contacts outside the group: the name, relationship and phone number of people who may not have an account.",
            "Care records: timeline entries (notes, symptoms and severity, vital sign readings, events), medications, their schedules and doses, todos, care periods (where the person was cared for, and when), tags, and the contacts you save (names, specialties or relationships, phone numbers, emails, addresses, websites and notes). We keep who added and changed them, and when.",
            "Documents and photos you add, such as an ID, an insurance card, a medical directive or a photo on an entry, and the text read from the ones you put into Jot or add as Paperwork.",
            "If you connect Google Calendar (coming soon): the key Google gives us to your Caretook calendar, stored encrypted; the calendar's id and name; which of its events match which records; and when it last synced, with any error. Within 7 days of a disconnect, all of this is gone except the dates and the last error, which stay until your account or the care group is deleted.",
            "What you agreed to: which version of our legal documents and of each consent, and when.",
            "If you ask to join Caretook or write to us: your email address, first name, who you care for and how you heard about us (all optional except email), with the page and link that brought you; or your name, email, topic and message.",
            "If you report a problem: what you write, and technical details about the app and your device, which we show you before you send. You can also add a picture. A picture may show health information about the person being cared for. You can also tick a box to say we may email you about the problem; it's unticked unless you tick it.",
          ],
        },
        { subheading: "Information collected automatically" },
        {
          list: [
            "Cookies and tokens that keep you signed in, and a cookie that remembers your language if you choose one. These are strictly necessary for the Service.",
            "The IP address and browser of each sign-in session. We keep them until the session ends or the account is deleted, and our staff can see them. We also keep an IP address for about an hour to limit abuse.",
            "Connection logs: our web host and our sync service record technical information when your device connects (such as IP address, browser type and request times), used for security and to keep the Service running. They are kept for up to 30 days.",
            "Visits to our public pages: we count how many times each page is opened each day, in each language, how many of those visits came from outside our site, and the name of the website that sent them (such as google.com, never the full address). We keep only these daily totals. They use no cookies, store nothing on your device and hold nothing that says who you are, such as an IP address. We count them ourselves, with no analytics company.",
            "If you turn on notifications on a device, the address and keys its browser gives us, or the token Apple or Google gives our app on your phone, so we can send that device its reminders. We keep it until you turn them off there, you sign out on that device, or the device's push service tells us it no longer works.",
            "If you point our phone app's scanner at a label, a list or another page, the reading happens on your phone. We keep no picture, and neither it nor the words read are sent to us: we get only what you then save. On an iPhone, Apple counts scans (how many, how long and how much text, never the words), only from people who agreed to share analytics with Apple and app makers. In the Android app the reading is done by Google's text and barcode readers. Google says they never send it the picture or the words read. They do send Google usage numbers: your phone's make and model, its Android version, our app's name and version, an identifier for that installation, and how the reader ran, such as speeds, sizes, error codes and which actions it took. On our website, if you fill in medications, contacts or lab results from a PDF on their own forms, the PDF is read in your browser: we get neither the file nor its words, only what you then save.",
            "On an iPhone that has Apple's on-device model, a photo of a health device's screen (a blood pressure cuff, a pulse oximeter, a thermometer or a scale) is read by that model, on your phone. The photo is kept only until you save or cancel, and neither it nor the numbers are sent to Apple or to us: we get only the reading you then save.",
            "If you speak to Jot in our iPhone app, the listening happens on your phone. We keep no sound, and neither it nor the words heard are sent to us: we get only what you then save.",
            "When you first open our phone app, it asks your phone for your age group, because some states require it. The answer is never sent to us; the app remembers on your phone only whether it may open.",
            "If you put a file into Jot (a PDF, or a photo you choose), or add one as Paperwork, we keep it, encrypted, as that entry's file once the entry is saved, like any document you add. That includes a photo of a medication list or a label. If you switch off \"Keep this document\", or have Jot read the file as a medication list, a label or contacts instead, we keep no file and get only what you then save. The file is read on your phone, or for a PDF on our website, in your browser, and no AI service is used to read it. The text read from a file we keep is stored with it on our servers, as readable text like a note's, so that the people who can see the file can also read and search its words.",
            "On your device, the app keeps a copy of your care groups' records so it works offline, and remembers small things such as your theme and recent searches. Signing out deletes the offline copy from that device, along with any changes not sent yet, after a warning. If your session ends another way while changes are waiting to be sent, the copy stays on the device for you for up to 30 days, and is cleared the next time the app opens after that. The words of a problem report you write without a connection, never a picture, also wait on your device until they are sent or you discard them, and the same rules apply to them.",
          ],
        },
        "We do not use advertising cookies, tracking pixels or cross-site trackers on the website or in the app. We use no third-party analytics, except the numbers about scans described above: Google's in the Android app, and Apple's on an iPhone whose owner agreed to share them.",
      ],
    },
    {
      id: "how-we-use-it",
      heading: "How we use it",
      summary:
        "Only to run Caretook for you and your care group: to show your family the same records, sync them across devices, keep the service secure, and answer you when you write to us. Never for ads.",
      formal: [
        "We use personal information to:",
        {
          list: [
            "provide the Service, including showing care records to the members of the care group they belong to and syncing them between devices;",
            "create and secure accounts, prevent abuse and investigate security incidents;",
            "respond to your messages and requests, and send you service messages (such as sign-in and invitation emails, and reminders if you turn them on);",
            "manage requests to join and tell you when you can start using Caretook, if you asked us to;",
            "comply with law and enforce our [Terms](/terms).",
          ],
        },
        "We do not use health information for advertising, marketing to you on behalf of others, or building profiles for anyone else. To run the Service, our staff can see account details: your name and email address, how you sign in and your sign-in sessions, your care groups and their members, the name of the person being cared for, and which emails we recently sent you and whether they were delivered, but not what they said. For a care group, they can also see how many entries, medications and contacts it has and when it was last active. They can see requests to join, the messages people send us, and the addresses we stopped writing to after a bounce or a spam report. Our staff can see the problem reports people send us, with any picture. They see the sender's email address in full only if the sender ticked that we may email them about it; otherwise most of it is hidden from them. They can also change a member's role or remove a member, and we email the group's owners when they do. Without that email, they can invite an owner to a group that has none, and delete an account, along with the entries and todos that person added to shared groups, for example when that person asks us. Caretook staff do not browse care records. We look at them only when someone asks us for help that needs it, or to investigate a security problem or a bug that may have exposed or damaged information. Our rules require us to record that access and to tell the care group's owners afterwards. Problem reports are different: when someone sends us one, we open it, and it may show care information. We record each time we open one, but we don't tell the group's owners. Disclosures the law requires are described under [Who can see your information](#sharing).",
      ],
    },
    {
      id: "sharing",
      heading: "Who can see your information",
      summary:
        "The people in your care group, the service providers that run Caretook for us, the calendars or AI assistants that members choose to connect, and the service that delivers notifications to a device where you turn them on, and, in our Android app, Google's text reader, which gets usage numbers when you scan something, never the picture or the words. If you give through our Support page, Stripe processes the payment (see [Supporting Caretook](#supporting)). No one else, unless the law requires it. We never sell your information.",
      formal: [
        { subheading: "Your care group" },
        "Care records are shared with the members of the care group they belong to, according to each member's role (owner, admin, caretaker, viewer, or an easier version of the last two). Every member of the group can see the home address of the person being cared for, and the name, relationship and phone number of emergency contacts outside the group. Only owners, admins and caretakers see the phone numbers, email and insurance of the person being cared for, and ID and insurance documents. Co-members can see your name, your picture and your contact details: the ones entered for that group, or else the ones on your account that you chose to show that group; owners and admins can also see whether you confirmed your email address and when you last signed in. If you are invited by email, or ask to join through a link, the group's owners and admins can see your email address; when you ask to join, we also email it to them. Care groups are invitation-only, and an invitation is how information in a group is shared with a new person. Before someone agrees to anything, an invitation shows them the name of the person being cared for. Please see [Consent before sharing](#consent).",
        { subheading: "A calendar a member connects" },
        "Any member can connect their own Google Calendar (coming soon), or follow a care group in another calendar app through a private link (a feed). This is optional. Google, or the company behind the calendar app, then gets the name of the person being cared for and the times of events and of todos with a date. Titles, places and contacts' names are sent only if that member agrees and the group's owners allow it. The text of notes is not sent. These companies are not our service providers: their own terms apply to what they receive. Anyone who has a feed link can read that calendar without signing in, so keep it private. The reminder emails we send follow the same rule about titles, places and contacts' names.",
        "With Google, we make a separate calendar in the member's account and use only that one, never their others. We also read it back: moving an event or a todo there changes its day and time in Caretook, deleting an upcoming event there cancels it, and an event added there becomes one the whole group can see, with its title. A todo deleted there before it's due is put back, and so is a change the member's role doesn't allow. If their role doesn't allow adding events, one they add to that calendar is deleted from Google. Deleting something there that has already started changes nothing in Caretook.",
        "While Google is connected, an event deleted in Caretook is removed there too. Deleting your account or the care group removes Caretook's whole calendar from Google; if Google can't be reached, we keep trying for up to 7 days. Disconnecting, leaving a group or being removed from it leaves the calendar in Google until you delete it there. We can't reach a calendar whose access has already ended, or take back what a calendar app has already fetched from a feed.",
        { subheading: "An AI assistant you connect" },
        "If you choose to connect your own AI assistant, the information you can see in the groups you connect it to is sent to the AI vendor you chose. See [Connecting your own AI assistant](#own-assistant).",
        { subheading: "Notifications on your devices" },
        "Notifications are off unless you turn them on for a device. If you do, each reminder of an event, a todo or a dose goes through the service that delivers notifications to that device: Apple's for an iPhone, Google's (Firebase Cloud Messaging) for an Android phone, or the push service of your browser's maker (such as Google, Apple or Mozilla) for a browser. A browser's message is encrypted, so its push service can't read it. On a phone, Apple or Google can read the notification, so it says only that there is an event, that a todo is due, or that something is due or not marked yet, and when (such as \"Event today at 9:00 AM\", \"Todo due today\" or \"Not marked yet: 8:00 AM\"): never the name of the person being cared for, a medicine, a title, a place or a contact. These services also see the device's address and when each message is sent. They are not our service providers: they work under their own terms, not a contract with us. Notifications stop on a device when you turn them off there or sign out on it.",
        { subheading: "Scanning on Android" },
        "If you scan a label, a list or another page in our Android app, Google's text and barcode readers do the reading on your phone and send Google the usage numbers listed under Information collected automatically. Google doesn't get the picture, the words read or your name from us. Google is not our service provider here: its own terms apply to what it receives.",
        { subheading: "Service providers" },
        "We use service providers to host the Service, store and sync data, send email, and run the AI tools our staff may use. We use them only to run the Service. Each handles information under its own published terms. Our current service providers are:",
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
        { subheading: "Other services" },
        "When you choose a password, we check it against Have I Been Pwned, a public service that is not one of these service providers and is not covered by a contract with us. We send it only the first five characters of a scrambled (hashed) version of the password: never the password itself, your name or your email address, and nothing that identifies you.",
        "If you tap an address to see it on a map, your device opens Google Maps with that address.",
        { subheading: "Legal reasons" },
        "We may disclose information if required by law, subpoena or court order, or when we believe in good faith that disclosure is necessary to protect someone's safety. Where the law allows, we will tell you first.",
        { subheading: "Business transfers" },
        "If Caretook is involved in a merger, acquisition or sale of assets, personal information may be transferred as part of that deal, subject to this policy. We will post a notice in the app before your information becomes subject to a different privacy policy.",
        { subheading: "What we never do" },
        {
          list: [
            "We never sell personal information or health information.",
            "We never share it with advertisers or data brokers.",
            "We never allow advertising or analytics tools to access health information.",
          ],
        },
      ],
    },
    {
      id: "supporting",
      heading: "Supporting Caretook",
      summary:
        "If you give through our [Support Caretook](/support) page, Stripe takes the payment on its own page. We never link a gift to your Caretook account or to anything you record, and we keep its records as long as tax law requires.",
      formal: [
        "If you choose to give through our [Support Caretook](/support) page, you pay on Stripe's page, not ours. Stripe collects your card details, name, email address, and billing postal code and country, under its own privacy policy, and shares your name, email address, billing postal code and country, and your card's brand and last four digits with us so we can keep the records tax law requires, answer receipt and refund questions, and prevent fraud. We never link a gift to a Caretook account or to anything recorded in Caretook, and we never use it for marketing. We keep these records as long as tax law requires, so a deletion request can't remove them.",
      ],
    },
    {
      id: "consent",
      heading: "Consent before sharing",
      summary:
        "A care group holds information about someone else's health. Only invite people the person you care for (or their legal representative) agrees to share with. We ask for your agreement when you sign up and before you join a group.",
      formal: [
        "We collect and share consumer health data only with consent, or where it is necessary to provide the Service you asked for. When you sign up, we ask you to agree to this policy, our [Terms](/terms) and our [Consumer health data notice](/health-data-privacy). By creating a care group or adding care records, you confirm that you have the authority of the person being cared for, or of their legal representative, to record that information and share it with the members of the group.",
        "Inviting someone to a care group shares the group's records with them. When you invite someone by email, we ask you to confirm that the person being cared for, or the person who speaks for them, agreed to it. Before a person joins a care group, they are asked to agree to how the group's information is shared. You can withdraw consent at any time by leaving the group, removing a member (if your role allows), or asking us to delete information (see [Deleting your information](#deletion)).",
      ],
    },
    {
      id: "ai",
      heading: "AI features",
      summary:
        "When Caretook uses AI on your care group's records, it runs on your own device. We get only what you save, and nothing goes to an AI company (connecting your own assistant is your choice: see the next section). Our staff may use AI tools to help answer support messages, sort problem reports and handle account admin. We only use AI companies that don't train on this information and keep it only for a limited time. If we add AI features for care records, we'll only use AI providers that don't keep your data or train on it, and we'll update this policy first.",
      formal: [
        "Our staff may use AI tools to help answer the messages people send us, to process problem reports, with any picture, and to handle account admin, using the account details described under [How we use it](#how-we-use-it). A message or a problem report may show health information. The companies that run these tools act for us, under their terms for business customers. They may not use this information to train their models, and may keep it only for a limited time. We don't give these tools your care group's records, apart from what a message or a report's picture shows.",
        "The Service does not currently send care records to artificial intelligence (AI) providers. The one AI model used on care information, the one on an iPhone that reads a health device's screen, runs on the phone itself and sends nothing. If we offer AI features in the future (for example, summarizing a timeline), we will use only AI providers that are contractually prohibited from retaining the information we send beyond what is needed to process the request and from using it to train or improve their models. We will update this policy, and ask for your consent where the law requires it, before any such feature processes your information.",
      ],
    },
    {
      id: "own-assistant",
      heading: "Connecting your own AI assistant",
      summary:
        "If you choose to connect Claude, ChatGPT or another AI assistant you already use, what you can see in each group you connect it to goes to the vendor you picked, under that vendor's terms. It's off for every group until an owner turns it on. You can disconnect it from any group any time in Settings, Devices.",
      formal: [
        "A member can connect an AI assistant they already use (for example Claude or ChatGPT) to one or more of their care groups, choosing for each whether it may only read or also add entries. This is optional and separate from anything Caretook does itself. It is off for every care group until an owner of the group turns it on, and only groups where it is on can be chosen, and the owner can turn it off again at any time.",
        { subheading: "What is sent, and to whom" },
        "When the assistant asks, we send it the information the connecting member can see in the connected care group it asks about: the group's name and time zone, the member's own preferred units, the timeline, notes and events, vitals, medications and what is due, todos, care periods, contacts (including the phone numbers, addresses and websites of clinicians, practices, pharmacies and labs, but never a contact's email), the group's tags and what each is on, the names and roles of members, the names and relationships of emergency contacts outside the group, and the care recipient's name, age, pronouns, language, the city and state they live in, code status, blood type, notes for helpers, allergies and medical conditions (with the names of the contacts who diagnosed or manage them). We do not send insurance details, the date of birth, or personal contact details: members' email addresses, phone numbers and addresses, the care recipient's (their street address and ZIP code included), emergency contacts', or those of any other contact (such as a neighbor, a relative or a private aide). If someone typed one of these into a note or other text, the assistant can read it there. The information goes to the AI vendor the member chose. Caretook is not that vendor's processor and does not control it: the vendor's own terms and privacy settings apply to what it receives, including whether it keeps the conversation or uses it to train its models. Check those settings before you connect.",
        "We do not send documents and photos unless an owner of the group lets assistants see files, which is off by default. With it on, and once the member has agreed to it, the assistant can list the files that member can see (each one's name, kind and date, what it is on, and any warning that it may be disturbing) and look at the pictures. It gets a PDF's name, not what is inside. To show a picture, our servers decrypt it for that one answer and keep no decrypted copy. Files saved as an ID or an insurance card are never sent. Any other picture is sent as it is, so it can show personal details, such as a birthday or an address.",
        "Before connecting, the member must tick a statement agreeing that the information of the groups they tick goes to their chosen vendor. If the member allows it, the assistant can also add and change records for them as far as their role allows, such as entries, todos, medications, contacts, conditions, allergies and tags, and remove some of them. An owner can limit a group's assistants to reading. Each entry and todo the assistant adds is recorded as the member's own. Entries and todos the assistant adds are marked as made through it. Some other changes, such as moving a medication time, are not marked.",
        { subheading: "What we keep" },
        {
          list: [
            "The member's consent: which statement they agreed to, and when.",
            "The connection, for each group: the assistant's name, the group, whether it may read or also write, when it was connected, and when it was last used.",
            "The sign-in tokens that keep it connected, and the web address it returns to when it connects.",
          ],
        },
        "We keep these until the care group or the member's account is deleted, also after a disconnect, except the sign-in tokens, which are deleted once they expire. We do not keep a record of what the assistant asked for or read. If a request fails because of a fault on our side, our server log notes which tool it used and the member's id.",
        { subheading: "How to stop" },
        "A member can disconnect any of their assistants in Settings, Devices. A group's owners and admins can see the group's connected assistants and disconnect any of them, and an owner can turn the group's switch off, which disconnects every member's assistant at once. Turning the switch back on does not reconnect anyone. A member who leaves the group, or is removed from it, is disconnected from it too. Disconnecting from one group leaves the assistant connected to the member's other groups. Disconnecting stops further access, but cannot recall what the vendor has already received: to have that removed, use the vendor's own controls. See also [Consent before sharing](#consent).",
      ],
    },
    {
      id: "security",
      heading: "How we protect it",
      summary:
        "Care records are encrypted in transit and where we store them, and access is limited by role. Caretook staff don't browse your care information. We look only when you ask for help that needs it, or to investigate a security problem or a bug that may have exposed or damaged your information. We also read the problem reports people send us, which may show it. No system is perfect, so we also plan for what happens if something goes wrong.",
      formal: [
        "We use administrative and technical safeguards appropriate to the sensitivity of health information. They include encryption in transit (TLS); encryption at rest for our databases and their backups, our sync copies, the documents and photos you add, and the email the Service sends; role-based access controls checked on our servers for every read and every change; hashed passwords; and short-lived access tokens. Staff access to care records is limited to the cases described under [How we use it](#how-we-use-it), and our rules require us to record it and to tell the care group's owners afterwards. Problem reports are the exception described there.",
        "Documents and photos are also encrypted on your device before they are sent. The text read from them is not: it is stored like a note's. We hold the keys, so that your group's members can open them: this is not end-to-end encryption.",
        "The offline copy on your device is protected by your device's own security (such as its passcode and storage protections); we do not encrypt it ourselves, except for documents and photos. Signing out deletes it. If your session ends another way while changes are waiting to be sent, it can stay for up to 30 days (see [What we collect](#what-we-collect)). Please keep your device locked and sign out of shared devices.",
        "No method of transmission or storage is completely secure, and we cannot guarantee absolute security.",
      ],
    },
    {
      id: "breach",
      heading: "If there's a breach",
      summary:
        "If health information is accessed or shared without authorization, we'll tell the people affected, and the FTC and others the law requires, quickly and within the legal deadlines.",
      formal: [
        "Caretook complies with the FTC Health Breach Notification Rule. If we discover a breach of security of unsecured personal health records, which includes an unauthorized acquisition or disclosure of identifiable health information, we will notify affected individuals without unreasonable delay and no later than 60 calendar days after discovery, notify the Federal Trade Commission, and notify the media where the Rule requires it. We will also give any notices required by state law.",
        "Notices will describe what happened, what information was involved, what we are doing about it, and what you can do to protect yourself.",
      ],
    },
    {
      id: "deletion",
      heading: "Deleting your information",
      summary:
        "You can delete your account yourself in the app: open Settings, then Account. Any care group only you are in is deleted too, and entries you added to shared groups stay there. If you're the only owner of a care group with other members, make someone else an owner or delete the group first. You can also ask us to do it, at privacy@caretook.com or through the contact page. In the app you can also delete entries, leave a group, or remove members. When you leave a group or are removed, the contact details it had for you are deleted. If the group had also saved you as a contact, it keeps that contact as it was saved. When you delete an entry its words go, but a few facts, such as its type and time, stay.",
      formal: [
        { subheading: "Your account" },
        "You can delete your account yourself in the app (Settings, Account) while you are online. This cannot be undone. You may also ask us to delete your account and personal information by writing to privacy@caretook.com or using the [contact page](/contact). Either way, if you are the only owner of a care group that has other members, you must first make another member an owner or delete the group. If you write to us, we will verify your request, respond within 45 days (see the [Consumer health data notice](/health-data-privacy) for details), and confirm when the deletion is done.",
        "Deleting your account deletes your sign-in, your contact details (the ones care groups have for you too), invitations sent to you, the calendar we made in your Google account if it is still connected (Google Calendar is coming soon), the care groups only you belong to, and any request to join and contact messages under the account's exact email address. Problem reports you sent are deleted too, with any picture. If a care group had also saved you as a contact, your phone numbers, email and address are cleared from it. The name, relationship and notes the group wrote stay.",
        "What stays after your account is deleted:",
        {
          list: [
            "Entries and other records you added to care groups you shared. Care records belong to the care group, which its owners look after for the family, and other members rely on them. They stay with the group and show as added by “Former member”.",
            "Your name, as text, on todos still assigned to you when you left a care group or were removed from it (not ones you took on yourself). If you are still in the group when you delete your account, its todos no longer show your name as the person assigned.",
            "Your name where someone typed it or mentioned you with an @, such as in a note.",
            "If email to your address bounced, or was reported to us as spam, a record of the address that stops us from writing to it again.",
            "The record of what you agreed to, under your account's id, without your name or email address.",
            "Our log of staff actions, which can include an email address.",
            "The copy of any message you sent us that is in our support inbox, until we delete it there.",
          ],
        },
        "Those records belong to the group, but you can ask us to delete the entries and todos you added to care groups you shared. Before we do, we make sure you know what the other members would lose, and we may let the group's owners know. If you still want them deleted, we delete them, within the time limit for your request. The group's shared lists, such as medications, contacts and conditions, stay, and so do repeating events and the later dates of a repeating todo. Our staff can also delete an account, and those entries and todos, without being asked.",
        { subheading: "Entries and other records" },
        "In the app, members whose role allows it can delete entries, and any member can leave a care group. When an entry is deleted, its words are cleared from our database at once. Some facts stay, hidden from the group, until the group is deleted: facts such as the entry's type, time and author, a symptom's name, which medication a dose was for and its status, what kind of change the entry recorded, and its links to tags, contacts and todos.",
        "Deleting another record, such as a medication, a contact, a todo, a care period or a repeating event, also clears its words and leaves facts such as its dates, status and repeat rules. Doses already logged stay whole, and an earlier entry can keep the name of a deleted contact or medication time.",
        "A document or photo that is removed, or that is on a deleted entry, contact, medication, todo or care period, is deleted with its name and the text read from it after 30 days.",
        { subheading: "A care group" },
        "An owner can delete a care group. Its records are deleted from our database at once, for every member, and its documents and photos within days. What stays, without anyone's name, is the record of what people agreed to when they joined the group, asked to join it or invited someone. Our log of staff actions stays too: it notes the deletion, and if our staff set the group up or invited an owner, it can include the group's name and that owner's email address.",
        { subheading: "Copies" },
        "Copies of what was deleted are gone from our database's backups and history within 30 days, and our sync service clears out old versions regularly. Members' devices clear their copies the next time they sync. We can't reach what a member has downloaded or printed, or what a calendar app or an AI assistant has already received (see [Who can see your information](#sharing)).",
        "We may keep limited information where the law requires it, and we will tell you if we do.",
      ],
    },
    {
      id: "retention",
      heading: "How long we keep it",
      summary:
        "Until you delete it, for most things: your account and your care group's records stay until then. Logs, sent email and backups go on their own within weeks.",
      formal: [
        "We keep your account until it is deleted, and a care group's records until the group is deleted. What stays after a deletion is described under [Deleting your information](#deletion). We keep other information for these periods:",
        {
          list: [
            "Our database's backups and history: up to 30 days.",
            "Connection logs at our web host and our sync service: up to 30 days.",
            "The IP address and browser of a sign-in session: until the session ends or the account is deleted. An IP address kept to limit abuse: about an hour.",
            "Email we sent: 30 days, and up to a week longer in our email provider's own backups.",
            "Contact messages: until you ask us to delete them or delete your account. The copy emailed to our support inbox stays until we delete it there.",
            "Requests to join: until you ask us to delete them or delete your account.",
            "Documents and photos that were removed, or whose entry, contact, medication, todo or care period was deleted: 30 days.",
            "Problem reports, with any picture: until you delete your account, or 90 days after we close the report, whichever comes first.",
            "Daily totals of visits to our public pages: with no end date. They say nothing about who visited.",
          ],
        },
      ],
    },
    {
      id: "your-rights",
      heading: "Your rights and choices",
      summary:
        "You can see, correct, download or delete your information, and withdraw consent. We give these rights to everyone, wherever you live, and we won't treat you differently for using them.",
      formal: [
        "Subject to verification, you may ask to access, correct, delete or receive a copy of your personal information, to learn which third parties it has been shared with, and to withdraw consent. Depending on where you live, you may have additional rights under laws such as Washington's My Health My Data Act or the California Consumer Privacy Act. We honor these requests for all users.",
        "You can do most of this yourself in the app. Settings, Account has Download my data: a file with your account and everything you can see in your care groups. Documents and photos are listed in it, not included; the text read from them is.",
        "To make a request, write to privacy@caretook.com or use the [contact page](/contact). If we decline a request, you may appeal (see the [Consumer health data notice](/health-data-privacy#appeals)). We will not discriminate against you for exercising your rights.",
      ],
    },
    {
      id: "demo",
      heading: "The demo",
      summary:
        "The demo at demo.caretook.com has its own short page: [Privacy on the demo](https://demo.caretook.com/privacy).",
      formal: [
        "What you enter in the demo is covered by that page and our [Consumer health data notice](/health-data-privacy). If you ask to join Caretook from the demo, this policy covers your request.",
      ],
    },
    {
      id: "children",
      heading: "Children",
      summary:
        "Accounts are for people 13 and older. A family may keep records about a child they care for, but children under 13 shouldn't sign up themselves.",
      formal: [
        "The Service is not directed to children under 13, and you must be at least 13 years old to create an account. If you are under 18, you need a parent's or legal guardian's permission. A parent or legal guardian may record care information about a child in their care. If you believe a child under 13 has created an account, contact us and we will delete it.",
      ],
    },
    {
      id: "changes",
      heading: "Changes to this policy",
      summary:
        "If we change this policy, we'll update the date at the top. Before an important change takes effect, we'll post a notice in the app. A change that needs your agreement doesn't apply to you until you agree.",
      formal: [
        'We may update this policy. The "last updated" date shows when it last changed. Before an important change takes effect, especially one to how we use or share health information, we will post a notice in the app. If a change needs your agreement, it does not apply to you before you agree.',
      ],
    },
    {
      id: "contact",
      heading: "Contact us",
      summary: "Questions or requests about privacy: privacy@caretook.com, or our contact page.",
      formal: [
        "Interrobang Consulting, LLC. For privacy: privacy@caretook.com. For help with Caretook: support@caretook.com. You can also reach us through the [contact page](/contact).",
      ],
    },
  ],
} satisfies LegalPageContent;
