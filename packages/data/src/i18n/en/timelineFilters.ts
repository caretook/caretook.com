import { defineNamespace } from "../namespace";

// The timeline's filters, view menu, day picker and search. The shared sheet's own words are `common.kit`, the
// filters' names `labels.filterName`, the kinds' `labels.entryKinds`.
export const timelineFilters = defineNamespace("timelineFilters", {
  // The Filter button's sheet.
  title: "Filter entries",
  // A folded section's line while nothing is on in it.
  any: { kind: "All kinds", when: "Any time", loggedBy: "Anyone", involved: "Anyone", tag: "Any tag" },
  sections: { when: "When", loggedBy: "Logged by", involved: "Involved" },
  when: { last7d: "Last 7 days", last30d: "Last 30 days", last3m: "Last 3 months", custom: "Custom dates" },
  // A person chosen who is no longer in the group; a symptom type chosen that is gone from the catalog.
  former: "Former member",
  removedSymptom: "Removed symptom",
  // The date button's popover.
  day: {
    goTo: "Go to a day",
    label: "Day",
    future: "The timeline ends today.",
    go: "Go",
    // Easy mode's button word.
    word: "Date",
  },
  // The search field, its chip and what the list says about it.
  search: {
    open: "Search entries",
    // The field's placeholder.
    placeholder: "Type to search timeline",
    // Easy mode's button word.
    word: "Search",
    chip: "Matching “{{text}}”",
    chipName: "Matching “{{text}}”: clear the search",
    end: "That's every match.",
    preparing: "Preparing search…",
    unavailable: "Search isn't available on this device.",
    exclusionsOnly: "Add a word to search for: exclusions alone match nothing.",
    match_one: "{{count}} entry matches “{{text}}”.",
    match_other: "{{count}} entries match “{{text}}”.",
    // More entries are still to load.
    matchMore: "{{count}}+ entries match “{{text}}”.",
  },
  // The full timeline's View options menu (its title and Layout section are `settings.layout`).
  view: {
    daySummaries: "Day summaries",
    on: { label: "On", description: "What stands out each day" },
    off: { label: "Off", description: "No summaries" },
    authorAvatars: "Author avatars",
    show: { label: "Show", description: "Who logged each entry" },
    hide: { label: "Hide", description: "No avatars on the entries" },
  },
});
