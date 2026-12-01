export const role = {
  owner: "Owner",
  admin: "Admin",
  caretaker: "Caretaker",
  viewer: "Viewer",
  easy_helper: "Easy helper",
  easy_viewer: "Easy viewer",
} as const;

export const roleDescription = {
  owner: "Runs the group: can change everything, owners included, and can delete the group.",
  admin: "Helps run the group: invites and manages members, but can't change owners or delete the group.",
  caretaker: "Adds and changes care information, but doesn't manage the group or its members.",
  viewer: "Sees care information but can't change it, apart from ticking off todos assigned to them.",
  easy_helper:
    "For someone who isn't comfortable with apps or who has memory or thinking difficulties. Large type, one screen, a few big buttons: they log care and tick off todos assigned to them.",
  easy_viewer:
    "For someone who isn't comfortable with apps or who has memory or thinking difficulties. Large type, one screen: they read and tick off todos assigned to them.",
} as const;

export const roleGroup = { regular: "Regular roles", easier: "Easier to use" } as const;

/** The role in a sentence, with its article. */
export const roleInProse = {
  owner: "an owner",
  admin: "an admin",
  caretaker: "a caretaker",
  viewer: "a viewer",
  easy_helper: "an Easy helper",
  easy_viewer: "an Easy viewer",
} as const;

/** What the role can see. */
export const roleSees = {
  owner:
    "Everything in the group, including the care recipient's contact details, insurance and outside contacts.",
  admin:
    "Everything in the group, including the care recipient's contact details, insurance and outside contacts.",
  caretaker:
    "Everything about the care, including the care recipient's contact details, insurance and outside contacts.",
  viewer:
    "The timeline, medications, providers, events, todos and the care recipient's basic profile. Not the recipient's phone numbers, email, address, insurance or outside contacts.",
  easy_helper:
    "The group's care in the easy view. Not the care recipient's phone numbers, email, address, insurance or outside contacts.",
  easy_viewer:
    "The group's care in the easy view. Not the care recipient's phone numbers, email, address, insurance or outside contacts.",
} as const;

/** What the role can change. */
export const roleChanges = {
  owner:
    "All care information, the group's details and settings, and every member and invitation, other owners included. Only an owner can turn on assistants or delete the group. A group always keeps at least one owner.",
  admin:
    "All care information, the group's name and settings, invitations, requests to join, and the roles of members who aren't owners. Can't add, change or remove an owner, change the assistants settings or delete the group.",
  caretaker:
    "The timeline, medications and doses, providers, events, todos and the care recipient's profile. Can't change the emergency contacts, rename the group, or change who is in it.",
  viewer: "Nothing about the care, except ticking off todos assigned to them.",
  easy_helper:
    "Logs care (notes, symptoms, doses) and can fix or remove only what they logged; ticks off todos assigned to them. Can't change medications, providers, events or settings.",
  easy_viewer: "Nothing, except ticking off todos assigned to them.",
} as const;
