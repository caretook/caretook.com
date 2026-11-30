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
