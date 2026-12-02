import { defineNamespace } from "../namespace";

// The providers directory and a provider's page.
export const providers = defineNamespace("providers", {
  title: "Providers",
  directory: {
    add: "Add provider",
    search: "Search providers",
    filter: "Filter providers",
    type: "Type",
    allTypes: "All",
    tag: "Tag",
    allTags: "All tags",
    all: "All providers",
    current: "Current providers",
    past: "Past providers",
    count_one: "{{count}} provider",
    count_other: "{{count}} providers",
    empty: "No providers yet.",
    // Nothing of the chosen type (or of any) matches the search.
    noMatch: {
      all: "No providers match “{{text}}”.",
      clinician: "No clinicians match “{{text}}”.",
      practice: "No practices match “{{text}}”.",
      pharmacy: "No pharmacies match “{{text}}”.",
      other: "No other match “{{text}}”.",
    },
    // Nothing of the chosen type, or with the chosen tag.
    none: {
      all: "No providers.",
      clinician: "No clinicians.",
      practice: "No practices.",
      pharmacy: "No pharmacies.",
      other: "No other.",
    },
  },
  sheets: {
    add: "Add a provider",
    edit: "Edit {{name}}",
    deleted: "Deleted: {{name}}",
  },
  import: {
    from: "Import from",
    search: "Search providers in {{group}}",
    searchHint: "Search by name, specialty or practice",
    types: "Provider types",
    allTypes: "All",
    list: "Providers in {{group}}",
    empty: "No providers in {{group}} yet.",
    noMatch: "No providers match “{{text}}”.",
    notOnDevice: "That group isn't on this device.",
  },
  copy: {
    to: "Copy to",
    failed: "Couldn't copy it. Try again.",
  },
  page: {
    actions: "Actions for {{name}}",
    deleted: "This provider was deleted.",
    back: "Back to providers",
    notes: "Notes",
    notesLabel: "Notes on {{name}}",
    notesHint: "Shared with the care group: parking, who to ask for, anything worth knowing.",
    notesHintViewer: "Shared with the care group. You can view these notes.",
  },
  // What each row of the contact list is.
  contact: {
    title: "Contact",
    phone: "Phone",
    text: "Text",
    email: "Email",
    map: "Address",
    website: "Website",
  },
  visits: {
    title: "Visits",
    prepare: "Prepare for a visit",
    next: "Next: {{title}}, {{when}}",
    none: "No visit with {{name}} coming up",
    noneHelp: "Add the event first: pick its day, then prepare for it from its page.",
    add: "Add an event",
  },
  linked: {
    title: "Linked entries",
    empty: "No notes or events yet. Link this provider from a note or event's With row.",
    formerMember: "Former member",
  },
  // What the provider does for a medication.
  medications: {
    title: "Medications",
    prescribes: "Prescribes",
    fills: "Fills",
    both: "Prescribes and fills",
  },
  // What the provider does for a condition.
  conditions: {
    title: "Conditions",
    diagnosed: "Diagnosed",
    manages: "Manages",
    both: "Diagnosed and Manages",
  },
});
