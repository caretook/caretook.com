import { defineNamespace } from "../namespace";

// The search page: the field, the filters, the results and the sheet the easy roles open. The kinds' names and
// counts are `labels` (`searchKind`, `searchCount`); what no match says is `findText`.
export const search = defineNamespace("search", {
  title: "Search",
  field: {
    label: "Search {{name}}",
    placeholder: "Search everything",
  },
  status: {
    unavailable: "Search isn't available on this device right now.",
    preparing: "Preparing search…",
    onlyExclusions: "Add a word to search for: a search of only -exclusions matches nothing.",
  },
  filter: "Filter search",
  period: {
    label: "When",
    help: "Only timeline entries have dates, so only they are searched.",
  },
  tags: {
    legend: "Tag",
  },
  recent: {
    title: "Recent searches",
    tip: "Tip: put a phrase in “quotes”, and use -word to leave out entries with that word.",
  },
  results: {
    showAll: "Show all {{count}}",
    showFewer: "Show fewer",
    seeTimeline_one: "See it in timeline",
    seeTimeline_two: "See both in timeline",
    seeTimeline_other: "See all {{count}} in timeline",
    fromNotes: "From the notes: ",
  },
  // A result that is a person who has left the group.
  formerMember: "Former member",
  easy: {
    who: "Who",
    whoPast: "{{role}} (past)",
    schedule: "Dose and schedule",
    status: "Status",
    since: "Since",
    note: "Note",
    goneTitle: {
      member: "Person removed",
      provider: "Contact removed",
      medication: "Medication removed",
      condition: "Condition removed",
      home: "Address removed",
    },
    gone: {
      member: "This person is no longer in the care group, so there's nothing to show.",
      provider: "This contact was removed from the care group, so there's nothing to show.",
      medication: "This medication was removed from the care group, so there's nothing to show.",
      condition: "This condition was removed from the care group, so there's nothing to show.",
      home: "The home address was removed, so there's nothing to show.",
    },
  },
});
