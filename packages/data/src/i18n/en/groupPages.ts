import { defineNamespace } from "../namespace";

// The list of care groups, waiting requests to join, starting a care group, and members' names.
export const groupPages = defineNamespace("groupPages", {
  home: {
    title: "Your care groups",
    lostGroup: "You no longer have access to that care group.",
    empty: "You're not in a care group yet. Ask someone in the group to invite you.",
    opening: "Opening…",
    new: "New care group",
    failed: "Something went wrong.",
  },
  requests: {
    label: "Requests to join",
    pending: "Waiting for approval: {{group}}",
    pendingHelp: "An owner or admin of the group will answer your request. It opens here once they approve.",
    declined: "Not approved: {{group}}",
    declinedHelp:
      "Your request to join wasn't approved. Ask the person who shared the link if you think that's a mistake.",
    withdraw: "Withdraw",
    withdrawing: "Withdrawing…",
    withdrawNamed: "Withdraw your request to join {{group}}",
    confirm: "Withdraw your request to join {{group}}?",
    confirmUnnamed: "Withdraw your request to join this group?",
    confirmHelp: "The group's owners and admins won't see it any more.",
    offline: "Needs a connection",
    offlineError: "Needs a connection to withdraw.",
  },
  new: {
    title: "New care group",
    intro: "Who do you care for? You'll be the group's owner, and can invite others next.",
    offline: "Needs a connection to create a care group.",
    create: "Create care group",
    creating: "Creating…",
    recipient: "Their name",
    recipientHelp: "The person you help care for.",
    preferred: "What you call them",
    preferredHelp: "Grandma, Dad, a nickname.",
    name: "Group name",
    nameHelp: "Leave empty to name it after them.",
    nameHelpNamed: "Leave empty for “{{name}}”.",
  },
  members: {
    you: "you",
    former: "Former member",
    member: "Member",
    // A member's name, for the member that is me.
    nameYou: "{{name}} (you)",
    unassigned: "Unassigned",
  },
});
