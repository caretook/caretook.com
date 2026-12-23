import { defineNamespace } from "../namespace";

// The people on an entry.
export const entryMembers = defineNamespace("entryMembers", {
  // A role's name, on its chips and in the role choice. "unknown" is a group's own role whose name isn't here yet.
  roles: {
    // Stored as `going`: on the event, with nothing more said. Only a choice of roles names it (`noRole` elsewhere).
    going: "No role",
    driver: "Driver",
    with: "With",
    phoneSupport: "Phone support",
    gave: "Gave",
    assisted: "Assisted",
    measured: "Measured",
    unknown: "Role",
  },
  // Who someone is, when they aren't simply a member by name.
  person: {
    you: "{{name}} (you)",
    unnamed: "Member",
    former: "Former member",
    someone: "Someone",
  },
  // The timeline's line, a part per role: "Mark · Driver Judy". Gave and Measured read as a sentence.
  line: {
    role: "{{role}} {{names}}",
    gave: "Given by {{names}}",
    measured: "Measured by {{names}}",
  },
  // The sheet's row for "Add a person" when no Gave or Measured row holds it.
  people: { title: "People", none: "None" },
  // The box that gives someone a todo or a role: members, saved people, a new person.
  assign: {
    placeholder: "Name",
    members: "Members",
    helped: "Helped before",
    others: "Other people",
    kind: "{{kind}} · not in this group",
    notInGroup: "Not in this group",
    add: "Add “{{name}}”",
    none: "Type a name to add someone",
    done: "Assigned to {{name}}",
    saved: "{{name}} saved to Contacts and assigned",
    wontSee: "{{name}} isn't in this group and won't see this.",
    addPhone: "Add a phone number",
  },
  add: {
    label: "Add a person",
    roles: "Add as",
    find: "Find a person: {{role}}",
    notSaved: "Couldn't save this entry, so no one was added.",
    // A member mentioned in the text, added to the entry: what a failed write says.
    failed: "Couldn't add them. Try again.",
  },
  // A role an event needs someone in: its badge, and what marking one says when it fails.
  need: {
    open: "{{role}} needed",
    notSaved: "Couldn't save this event, so nothing was marked as needed.",
    // Marking or unmarking a role on a visit of a repeating event asks which visits.
    scope: {
      markTitle: "Needed on which visits?",
      unmarkTitle: "No longer needed on which visits?",
      message:
        "Only this visit, or every upcoming visit and the ones still to come? Past visits stay as they were.",
      only: "Only this visit",
      every: "Every visit",
    },
    // The toast after an every-visit change (with Undo).
    everyMarked: "{{role}} needed on every visit",
    everyUnmarked: "{{role}} no longer needed on every visit",
    // The unmark ended another member's standing claim (Undo doesn't put it back).
    everyUnmarkedHolder: "{{role}} no longer needed on every visit. {{name}} no longer takes every visit",
  },
  // Taking a role an event needs someone in, and giving it back (each with Undo).
  claim: {
    button: "I'll take it",
    label: "I'll take it: {{role}}",
    claimed: "You've got it: {{role}}",
    released: "You gave it up: {{role}}",
    failed: "Couldn't save that. Try again.",
    // A card's one open role, taken in one tap.
    one: "{{role}} needed · I'll take it",
    // Taking a role on a visit of a repeating event asks which visits.
    scope: "Take it on which visits?",
    // Taking a role on every visit (a standing claim), and stopping (each with Undo).
    every: {
      taken_one: "Taken for {{count}} visit",
      taken_other: "Taken for {{count}} visits",
      // Some visits were someone else's already: they stay theirs.
      takenHeld_one: "Taken for {{count}} visit. {{name}} has {{held}} of them",
      takenHeld_other: "Taken for {{count}} visits. {{name}} has {{held}} of them",
      takenHeldOthers_one: "Taken for {{count}} visit. Others have {{held}} of them",
      takenHeldOthers_other: "Taken for {{count}} visits. Others have {{held}} of them",
      holder: "{{name}} already has this",
      stop: "Stop taking every visit",
      // A standing claim of theirs on a visit they don't hold.
      yours: "You take {{role}} on every visit",
      stopped: "You stopped taking every visit: {{role}}",
    },
  },
  // A writer putting someone in a role on a visit of a repeating event.
  fill: {
    // Which visits (the choices and the message are need.scope's).
    scope: "Put {{name}} on which visits?",
    // Someone else has the role on every visit already.
    held: "{{name}} already has {{role}} on every visit, so that role is for this visit only.",
    // The toast after putting them on every visit (with Undo).
    every: {
      put_one: "{{name}} is on {{count}} visit: {{roles}}",
      put_other: "{{name}} is on {{count}} visits: {{roles}}",
      // Some visits were someone else's already: they stay theirs.
      putHeld_one: "{{name}} is on {{count}} visit: {{roles}}. {{holder}} keeps {{held}}",
      putHeld_other: "{{name}} is on {{count}} visits: {{roles}}. {{holder}} keeps {{held}}",
      putHeldOthers_one: "{{name}} is on {{count}} visit: {{roles}}. Others keep {{held}}",
      putHeldOthers_other: "{{name}} is on {{count}} visits: {{roles}}. Others keep {{held}}",
      // The same, for a new person saved on the way.
      new: {
        put_one: "{{name}} saved to Contacts and is on {{count}} visit: {{roles}}",
        put_other: "{{name}} saved to Contacts and is on {{count}} visits: {{roles}}",
        putHeld_one:
          "{{name}} saved to Contacts and is on {{count}} visit: {{roles}}. {{holder}} keeps {{held}}",
        putHeld_other:
          "{{name}} saved to Contacts and is on {{count}} visits: {{roles}}. {{holder}} keeps {{held}}",
        putHeldOthers_one:
          "{{name}} saved to Contacts and is on {{count}} visit: {{roles}}. Others keep {{held}}",
        putHeldOthers_other:
          "{{name}} saved to Contacts and is on {{count}} visits: {{roles}}. Others keep {{held}}",
      },
      // Who has a role on every visit, beside the role; and a writer stopping it.
      holds: "{{name}}: every visit",
      stop: "Stop for every visit",
      stopLabel: "Stop {{name}} for every visit: {{role}}",
      stopped: "{{name}} no longer has every visit: {{role}}",
      // A saved person's: it also takes them off visits they were put on one at a time.
      stoppedAll: "{{name}} is off every upcoming visit: {{role}}",
    },
  },
  // What is said of a role above and below, for being on an event with no role.
  noRole: {
    // In a list after named roles: "Driver and someone needed".
    someone: "someone",
    open: "Someone needed",
    // The same under the heading "Needs someone".
    anyone: "Anyone",
    everyMarked: "Someone needed on every visit",
    everyUnmarked: "No longer needs someone on every visit",
    everyUnmarkedHolder: "No longer needs someone on every visit. {{name}} no longer takes every visit",
    claimed: "You've got it",
    released: "You gave it up",
    one: "Someone needed · I'll take it",
    yours: "You're on every visit",
    youStopped: "You're no longer on every visit",
    held: "{{name}} is on every visit already, so this is for this visit only.",
    put_one: "{{name}} is on {{count}} visit",
    put_other: "{{name}} is on {{count}} visits",
    putHeld_one: "{{name}} is on {{count}} visit. {{holder}} keeps {{held}}",
    putHeld_other: "{{name}} is on {{count}} visits. {{holder}} keeps {{held}}",
    putHeldOthers_one: "{{name}} is on {{count}} visit. Others keep {{held}}",
    putHeldOthers_other: "{{name}} is on {{count}} visits. Others keep {{held}}",
    // The same, for a new person saved on the way.
    new: {
      put_one: "{{name}} saved to Contacts and is on {{count}} visit",
      put_other: "{{name}} saved to Contacts and is on {{count}} visits",
      putHeld_one: "{{name}} saved to Contacts and is on {{count}} visit. {{holder}} keeps {{held}}",
      putHeld_other: "{{name}} saved to Contacts and is on {{count}} visits. {{holder}} keeps {{held}}",
      putHeldOthers_one: "{{name}} saved to Contacts and is on {{count}} visit. Others keep {{held}}",
      putHeldOthers_other: "{{name}} saved to Contacts and is on {{count}} visits. Others keep {{held}}",
    },
    stopLabel: "Stop {{name}} for every visit",
    stopped: "{{name}} is no longer on every visit",
    stoppedAll: "{{name}} is off every upcoming visit",
    // The same, for someone who also has a role on some of them.
    stoppedButRoles: "{{name}} is off upcoming visits, except where they have a role",
    find: "Find a person",
    filled: "{{name}} is on it",
    fills: "Someone is needed: {{name}} fills it.",
  },
  // A role that one person holds (Gave, Measured).
  change: { button: "Change", label: "Change who: {{role}}" },
  reset: { button: "Reset", label: "Reset who: {{role}}" },
  remove: {
    label: "Remove {{name}} ({{role}})",
    removed: "Removed {{name}}",
    confirmTitle: "Remove “{{name}}” ({{role}})?",
    confirmMessage: "This can't be undone.",
    confirm: "Remove",
  },
  // The entry page's sections of who's on a note or event.
  sections: {
    // The linked contacts: who an event is with, or whom a note or lab results are about.
    seeing: "Seeing",
    about: "About",
    // Who is on an event; on a note, `roles.with`.
    assigned: "Assigned to",
    roles: "Roles",
    none: "None",
    needsSomeone: "Needs someone",
    suggested_one: "{{count}} suggested",
    suggested_other: "{{count}} suggested",
  },
  // Who's on an entry at a glance, by their avatars: how many roles are still needed.
  stack: {
    needed_one: "{{count}} needed",
    needed_other: "{{count}} needed",
  },
  // The sheet of the people on a note or event, headed as its section; the providers' sheet shares its row and search words.
  sheet: {
    list: {
      label: "Who's on it",
      provider: "Contact",
      remove: "Remove {{name}}",
      confirmTitle: "Remove “{{name}}”?",
    },
    // The box above the list.
    search: {
      label: "Add someone",
      newProvider: "New contact",
      addProvider: "Add “{{name}}” as a contact",
      noMatch: "No one matches",
      notSaved: "Couldn't save this entry, so nothing was linked.",
    },
    // The sheet of the providers on a note or event: its list and the box above it.
    providers: {
      title: "Contacts",
      label: "Contacts on it",
      search: "Add a contact",
    },
    // What one person does there: the button on their row, and the step it opens.
    roles: {
      button: "Role",
      buttonLabel: "Role: {{name}}",
      addTitle: "Add {{name}}",
      title: "{{name}}'s roles",
      pick: "Roles (pick any)",
      fills: "{{role}} is needed: {{name}} fills it.",
      add: "Add",
      save: "Save",
      back: "Back",
    },
    // Naming a role in someone's step: the pill, its form, and what it says when the name can't be added.
    newRole: {
      button: "New role",
      title: "New role",
      name: "Name",
      add: "Add role",
      unfitting: "“{{name}}” doesn't fit here.",
      tooLong: "Use {{max}} characters or fewer.",
      keep: "Keep in our common roles",
    },
    // The roles an event needs someone in: ticked, and filled on the spot.
    needs: {
      title: "Roles needed",
      fill: "Fill it",
      fillLabel: "Fill it: {{role}}",
      // Said once a writer fills a needed role from the entry page (with Undo).
      filled: "{{name}} fills it: {{role}}",
    },
  },
});
