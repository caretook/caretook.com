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
  // What the assistant may do in a group: the same words as Settings › Assistants (`settings.assistants.scope`).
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
  // No group allows assistants.
  none: {
    notice:
      "None of your care groups allow assistants yet. Ask a group’s owner to turn on Assistants in the group’s settings, then connect again.",
    owner: "You’re an owner: <turnOn>turn on Assistants</turnOn>, then connect again.",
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
