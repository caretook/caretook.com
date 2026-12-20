import { defineNamespace } from "../namespace";

// What the emergency list and member contacts say.
export const careText = defineNamespace("careText", {
  emergency: {
    unnamedMember: "Member",
    unnamedContact: "New contact",
    primaryBadge: "Primary contact",
    listedBadge: "Emergency contact",
    dropped: "{{name}} no longer has a phone number in this group, so they're no longer on the list.",
    moved: "{{name}} moved to {{position}} of {{total}}.",
    withoutPhone_one: "{{names}} has no phone number in this group, so they can't be added.",
    withoutPhone_other: "{{names}} have no phone number in this group, so they can't be added.",
  },
  contact: {
    email: "Email {{name}}",
    map: "Open {{name}}'s address in maps",
  },
});
