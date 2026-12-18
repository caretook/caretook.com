import { defineNamespace } from "../namespace";

// /connect: the screen a member's own AI assistant sends them to, to choose the care groups it may reach.
// The consent they agree to is `consents.connector`, shown there in the language in use.
export const connectPage = defineNamespace("connectPage", {
  title: "Connect an assistant",
  heading: "Connect {{client}}",
  intro:
    "<client>{{client}}</client> wants to use your Caretook account. When you’re done, it sends you back to <host>{{host}}</host>.",
  groups: "Care groups",
  // A care group and the person it cares for, when their names differ.
  groupWithRecipient: "{{name}} ({{recipient}})",
  scopeLabel: "The assistant may",
  // What an assistant may do in a group: the one home of these words, for /connect and the app's settings
  // (Settings › Devices, a group's Assistants). The connector's own English is CONNECTOR_SCOPE_LABELS.
  scope: {
    read: "Read only",
    readWrite: "Read and add entries",
    readOnlyByOwner: "Read only, set by the group owner",
  },
  readOnly: {
    viewer: "As a viewer in this group, you can connect for reading only.",
    asked: "This assistant asked only to read.",
  },
  connect: "Connect",
  connecting: "Connecting…",
  invalid: {
    title: "This link has expired",
    message: "Start connecting again from your assistant. The request is good for 10 minutes.",
  },
  // Why Connect connected nothing: the server answers with the key (and, signed in as another, their name).
  refused: {
    expired: "This request has expired. Start connecting again from your assistant.",
    termsOwed: "Agree to Caretook's terms first, then connect again from your assistant.",
    otherUser:
      "You’re signed in as {{name}} now, so nothing was connected. Choose from your own care groups, or cancel.",
    otherUserUnnamed:
      "You’re signed in as someone else now, so nothing was connected. Choose from your own care groups, or cancel.",
    chooseGroup: "Choose a care group.",
    chooseScope: "Choose what the assistant may do.",
    tickConsent: "Tick the box to agree first.",
    noRead: "This assistant didn't ask to read a care group.",
    invalid: "This assistant's request isn't valid.",
  },
  // No group allows assistants.
  none: {
    notice:
      "None of your care groups allow assistants yet. Ask a group’s owner to turn on Assistants in the group’s settings, then connect again.",
    owner: "You’re an owner: <turnOn>turn on Assistants</turnOn>, then connect again.",
  },
  // Asking a group's owners to turn assistants on: on /connect and on a group's Assistants page.
  ask: {
    button: "Ask owners to turn this on",
    asking: "Asking…",
    asked: "Asked on {{date}}",
    note: "The owners got an email. You can ask again after a week.",
    offline: "Needs a connection to ask the owners.",
    failed: "Couldn't ask the owners. Try again in a moment.",
  },
  success: {
    title: "Connected to {{group}}",
    tryAsking: "Try asking {{client}}:",
    // Three reads, in order.
    examples: {
      catchUp: "Catch me up on today.",
      dosesDue: "What doses are still due today?",
      comingUp: "What’s coming up this week?",
    },
    returning: "Returning to {{client}}…",
    returningIn_one: "Taking you back to {{client}} in {{count}} second.",
    returningIn_other: "Taking you back to {{client}} in {{count}} seconds.",
    return: "Return to {{client}}",
  },
});
