import { defineNamespace } from "../namespace";

// Calendars, connectors and their pages: Group settings' Calendar & reminders and Assistants, the connect
// guide and the "Remind me" line. The consent texts are `consents`'; the connector's own text stays English.
// What an assistant may do (its scope) and asking the owners are `connectPage`'s, their one home.
export const connections = defineNamespace("connections", {
  meta: { calendar: "Calendar & reminders", assistants: "Assistants", section: "Group settings" },
  unknownAction: "Unknown action.",
  calendar: {
    title: "Calendar & reminders",
    // The save line under a card that saves as it's changed.
    save: {
      saving: "Saving…",
      failed: "Couldn't save that. Try again.",
      reload: "Reload",
      reloading: "Reloading…",
    },
    reminders: {
      title: "Reminders",
      explained: "Reminders for this group, by email or as notifications on your devices.",
      todosNote: "Todos assigned to you remind you the morning they're due, or 1 h before a due time.",
      cap: "Pick up to {{max}}.",
      unknown: "Needs a connection to show your reminders.",
      on: "Email me reminders",
      when: "When",
      doses: {
        note: "Dose reminders come only to devices with notifications on. With no signal they can come late or not at all, so don't rely on them as an alarm.",
        due: "When doses are due",
        unmarked: "When doses aren't marked an hour later",
      },
      push: {
        on: "Also notify me on this device",
        note: "For every care group you have reminders on in. It says when, not what.",
        blocked: "Notifications are off for Caretook in this device's settings.",
        dismissed: "Notifications weren't allowed. Turn this on again and choose Allow.",
        unsupported: "This browser can't get notifications. They come to the Caretook phone app.",
        failed: "This device couldn't turn notifications on. Try again later.",
        notSaved: "Couldn't change this. Check your connection and try again.",
      },
    },
    feed: {
      title: "Calendar feed",
      explained:
        "A private link that shows this group's events and todos with a due day in your own calendar app (Apple, Google, Outlook), from 90 days back to 90 days ahead.",
      secret:
        "Anyone with the link can see the calendar, so keep it private. It's shown only now: if you lose it, regenerate one.",
      says: {
        generic: 'It says only "Event for …", the time and a link back to Caretook.',
        details: "It includes titles, places and providers, as you chose under Details outside Caretook.",
      },
      unknown: "Needs a connection to show your feed.",
      create: "Create calendar feed",
      creating: "Creating…",
      linkLabel: "Your feed link",
      copy: "Copy link",
      copied: "Link copied.",
      copyFailed: "Couldn't copy the link. Select it above and copy it by hand.",
      addApple: "Add to Apple",
      addGoogle: "Add to Google",
      addOutlook: "Add to Outlook",
      active:
        "Your feed is on. For safety the link is shown only when it's made. Regenerate it to get a new one.",
      activeMade:
        "Your feed is on (link made {{date}}). For safety the link is shown only when it's made. Regenerate it to get a new one.",
      regenerate: "Regenerate",
      revoke: "Revoke",
      working: "Working…",
      regenerateTitle: "Regenerate the feed link?",
      regenerateWarning:
        "The old link stops working: calendars using it stop updating until you add the new one.",
    },
    google: {
      title: "Google Calendar",
      explained:
        "Caretook makes a calendar of its own in your Google account and keeps it current. Your other calendars are never read or changed.",
      offline: "Needs a connection to show Google Calendar.",
      unavailable: "Google Calendar is coming soon.",
      loadFailed: "Couldn't load Google Calendar. Try again later.",
      loading: "Loading…",
      connect: "Connect Google Calendar",
      reconnect: "Reconnect Google",
      // <name> holds the calendar's name.
      syncing: "Syncing to <name>{{name}}</name> in your Google account.",
      lastSynced: "Last synced {{when}}.",
      notSynced: "Not synced yet.",
      disconnect: "Disconnect",
      disconnecting: "Disconnecting…",
      disconnectTitle: "Disconnect Google Calendar?",
      disconnectMessage: "The calendar stays in Google but stops updating.",
      // What the callback came back with (?google=).
      outcome: {
        connected: "Google Calendar is connected. Your calendar fills in over the next minute.",
        expired: "That Google sign-in expired. Try Connect again.",
        denied: "Google Calendar wasn't connected: access wasn't given.",
        otherAccount:
          "That Google account isn't the one connected here, or its calendar is gone. Disconnect, then connect again.",
        failed: "Couldn't connect Google Calendar. Try again.",
      },
      // Why syncing stopped.
      error: {
        revoked: "Google stopped Caretook's access. Reconnect Google to keep your calendar current.",
        calendarGone:
          "The Caretook calendar is gone from your Google account. Disconnect, then connect again.",
      },
    },
    details: {
      title: "Details outside Caretook",
      explained:
        'Emails, your calendar feed and Google Calendar say only "Event for {{recipient}}", the time and a link back to Caretook.',
      // Where this server has no Google set up.
      explainedGoogleSoon:
        'Emails, your calendar feed and Google Calendar (coming soon) say only "Event for {{recipient}}", the time and a link back to Caretook.',
      unknown: "Needs a connection to show your choice.",
      toggle: "Include titles, places and providers",
      forbidden: "Your group's owners keep details private.",
      stale: "The wording has changed since you agreed on {{date}}. Turn this on to agree again.",
      agreed: "You agreed on {{date}}.",
    },
  },
  // The "Remind me" sheet's line: what will be sent.
  remind: {
    muted: "No reminders for this one.",
    off: "Your reminder emails are off, so nothing is sent for this one. Turn them on in Calendar & reminders.",
    nothing: "Nothing is sent: pick at least one time.",
    email: "Email: {{when}}",
  },
  assistants: {
    title: "Assistants",
    card: "AI assistants",
    offline: "Needs a connection to change Assistants or see who's connected.",
    explained:
      "Members can connect their own AI assistant, such as Claude or ChatGPT, to read this care group and add entries for them. What an assistant reads goes to the company that makes it, under that company's terms.",
    explainedReadOnly:
      "Members can connect their own AI assistant, such as Claude or ChatGPT, to read this care group. What an assistant reads goes to the company that makes it, under that company's terms.",
    readOnlyHelp:
      "Assistants can read this care group but not add to it. No one is disconnected, and turning this off lets connections approved for writing write again.",
    status: {
      on: "Assistants are on for this care group.",
      offOwner: "Assistants are off for this care group.",
      off: "Assistants are off for this care group. Only an owner can turn them on.",
    },
    // For someone who can't manage connections: <devices> is the link to their own.
    devicesLink: "Your own connected assistants are in <devices>Settings → Devices</devices>.",
    switch: {
      label: "Allow members to connect assistants",
      saving: "Saving…",
      on: "Assistants are on.",
      off: "Assistants are off.",
      turnOffTitle: "Turn off assistants?",
      turnOff: "Turn off",
    },
    readOnly: {
      label: "Read only",
      saved: "Assistants can only read.",
      savedOff: "Assistants can read and add entries.",
    },
    files: {
      label: "Let assistants see files",
      help: "Assistants can list the photos and documents their member can see, and look at the pictures. ID and insurance cards are never sent. An assistant connected before this was offered gets no files until its member disconnects it and connects it again.",
      saved: "Assistants can see files.",
      savedOff: "Assistants can't see files.",
      statusOn: "Assistants can see files, except ID and insurance cards. An owner chose this.",
      statusOff: "Assistants can't see files. Only an owner can change this.",
    },
    // The confirm before turning the switch off, by how many it disconnects.
    turnOffMessage: {
      none: "No assistants are connected now. Turning it back on reconnects no one: each member connects and agrees again.",
      some_one:
        "Disconnects 1 assistant. Turning it back on reconnects no one: each member connects and agrees again.",
      some_other:
        "Disconnects {{count}} assistants. Turning it back on reconnects no one: each member connects and agrees again.",
    },
    connections: {
      title: "Connected assistants",
      none: "No one has connected an assistant to this care group.",
      who: "{{who}} · {{client}}",
      connected: "Connected {{when}}",
      lastUsed: "Last used {{when}}",
      notUsed: "Not used yet",
      disconnect: "Disconnect",
      disconnectLabel: "Disconnect {{who}}'s {{client}}",
      disconnecting: "Disconnecting…",
      disconnected: "Disconnected {{who}}'s {{client}}.",
      confirmTitle: "Disconnect {{who}}'s {{client}}?",
      confirmTitleClosing: "Disconnect?",
      confirmMessage:
        "It stops reaching this care group at once. They can connect it again while assistants are on.",
    },
  },
  // The connect guide, shared by Group settings → Assistants and Settings → Devices.
  guide: {
    title: "Connect your assistant",
    intro:
      "Give your assistant this address, then follow the steps for yours. Menus change now and then: each help page has the current steps.",
    address: "Address",
    copy: "Copy",
    copied: "Copied",
    copyFailed: "Couldn't copy. Select the address above and copy it by hand.",
    off: {
      owner: "Assistants are off for this care group. Turn them on above, then connect yours.",
      member:
        "Assistants are off for this care group, so a connection won't work yet. Only an owner can turn them on.",
      account:
        "None of your care groups allows assistants yet, so a connection won't work. An owner turns them on in Group settings → Assistants.",
    },
    viewer: {
      group: "You're a viewer here, so your assistant can read this care group but can't add anything to it.",
      // Every group that allows assistants has the member as a viewer.
      account:
        "You're a viewer in the care groups that allow assistants, so your assistant can read but can't add anything.",
      // Some of those groups have the member as a viewer.
      some: "Where you're a viewer, your assistant can read but can't add anything.",
    },
    claude: {
      help: "Claude's help on custom connectors",
      steps: {
        open: "In Claude, open Customize, then Connectors.",
        add: "Choose Add, then Add custom connector. Paste the address above, choose Continue, name it Caretook and choose Add.",
        connect: "Choose Connect, sign in to Caretook, pick the care group and agree.",
        ask: "In a chat, press the plus button, choose Connectors, turn Caretook on and ask away.",
      },
    },
    chatgpt: {
      help: "ChatGPT's help on connectors",
      steps: {
        add: "In ChatGPT on the web, open Plugins, press the plus button and choose Add custom MCP server.",
        create:
          "Name it Caretook, paste the address above, choose OAuth, tick the box that you understand and choose Create as a plugin.",
        install: "Install the plugin, sign in to Caretook when asked, pick the care group and agree.",
        ask: "In a new chat, type @ and pick Caretook. Do it again for each message that needs it.",
      },
    },
  },
});
