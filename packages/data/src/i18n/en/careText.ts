import { defineNamespace } from "../namespace";

// What the emergency list and member contacts say.
export const careText = defineNamespace("careText", {
  emergency: {
    unnamedMember: "Member",
    unnamedContact: "New contact",
    primaryBadge: "Primary contact",
    listedBadge: "Emergency contact",
    dropped: "{{name}} stopped sharing a phone number with the group, so they're no longer on the list.",
    moved: "{{name}} moved to {{position}} of {{total}}.",
    withoutPhone_one: "{{names}} doesn't share a phone number with the group, so they can't be added.",
    withoutPhone_other: "{{names}} don't share a phone number with the group, so they can't be added.",
  },
  contact: {
    email: "Email {{name}}",
    map: "Open {{name}}'s address in maps",
  },
  sharing: {
    help: "Only what you tick is shown to this group. Your sign-in email is never shown.",
    noContactYet: "You haven't added any contact details yet.",
    nothing: "You share nothing with this group.",
    // What `summary` lists.
    yours: { phones: "phone numbers", email: "contact email", address: "address" },
    summary: "You share your {{fields}} with this group.",
  },
});
