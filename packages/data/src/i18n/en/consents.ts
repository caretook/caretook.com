import { defineNamespace } from "../namespace";

// The consents and attestations people agree to, word for word the versioned constants (inviteRules,
// calendarRules, connectorRules, legalRules), which the server and records keep. Change both together, with
// the constant's version: consents.test.ts holds them equal. A translation renders that same version, so a
// change to the English means translating and reviewing it again.
export const consents = defineNamespace("consents", {
  // CONSENT_TEXT
  join: "I understand this care group shares the care recipient's health information with me: their timeline, notes, vitals, medications and contacts. I'll keep it private and use it only to help with their care.",
  // ATTESTATION_TEXT. The inviter reads it as their own words, the person invited as a quote.
  attestation:
    "The care recipient (or the person who speaks for them) agreed to share their health information with this person.",
  // DETAILS_CONSENT_TEXT
  calendarDetails:
    "Include titles, places and contacts' names in my reminder emails, calendar feed and Google Calendar. They then go to my inbox and my calendar provider, under their terms. Notes never leave Caretook.",
  // CONNECTOR_CONSENT_TEXT
  connector:
    "I understand that connecting sends the information I can see in the care groups I tick to the AI assistant I chose, under that company's terms: each group's timeline, notes, vitals, medications, events, todos, care periods and tags; contacts, with the phone numbers, addresses and websites of clinicians, practices, pharmacies and labs; members' names and roles; the names of emergency contacts outside the group and how they are related; and the care recipient's name, age, pronouns, language, the city and state they live in, and medical profile, including allergies, conditions, blood type, code status and notes for helpers; and, where a group's owner allows it, a list of the files I can see and the pictures among them, but never files saved as an ID or insurance card. Contact details of members, the care recipient and emergency contacts are not sent, unless someone typed them into a note or other text, or they show in a picture. I can disconnect it from any of them at any time.",
  legal: {
    // LEGAL_CHECKBOX_PARTS: a tag per document, holding its LEGAL_DOCUMENTS label.
    agree:
      "I'm 13 or older, and if I'm under 18 my parent or guardian agrees too. I agree to the <terms>Terms</terms>, the <privacy>Privacy Policy</privacy> and the <healthDataPrivacy>Consumer Health Data Privacy Policy</healthDataPrivacy>.",
    // LEGAL_DOCUMENTS' labels, where a page is named on its own.
    documents: {
      terms: "Terms",
      privacy: "Privacy Policy",
      healthDataPrivacy: "Consumer Health Data Privacy Policy",
    },
  },
});
