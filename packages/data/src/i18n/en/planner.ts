import { defineNamespace } from "../namespace";

// The Planner.
export const planner = defineNamespace("planner", {
  // An empty Upcoming under the Assigned to filter: by who, then what it shows, then what else is on.
  emptyUpcoming: {
    everyone: {
      all: {
        plain: "No upcoming events or todos.",
        author: "No upcoming events or todos by {{author}}.",
        tag: "No upcoming events or todos tagged “{{tag}}”.",
        text: "No upcoming events or todos matching “{{text}}”.",
        authorTag: "No upcoming events or todos by {{author}} tagged “{{tag}}”.",
        authorText: "No upcoming events or todos by {{author}} matching “{{text}}”.",
        tagText: "No upcoming events or todos tagged “{{tag}}” matching “{{text}}”.",
        authorTagText: "No upcoming events or todos by {{author}} tagged “{{tag}}” matching “{{text}}”.",
      },
      event: {
        plain: "No upcoming events.",
        author: "No upcoming events by {{author}}.",
        tag: "No upcoming events tagged “{{tag}}”.",
        text: "No upcoming events matching “{{text}}”.",
        authorTag: "No upcoming events by {{author}} tagged “{{tag}}”.",
        authorText: "No upcoming events by {{author}} matching “{{text}}”.",
        tagText: "No upcoming events tagged “{{tag}}” matching “{{text}}”.",
        authorTagText: "No upcoming events by {{author}} tagged “{{tag}}” matching “{{text}}”.",
      },
      todos: {
        plain: "No upcoming todos.",
        author: "No upcoming todos by {{author}}.",
        tag: "No upcoming todos tagged “{{tag}}”.",
        text: "No upcoming todos matching “{{text}}”.",
        authorTag: "No upcoming todos by {{author}} tagged “{{tag}}”.",
        authorText: "No upcoming todos by {{author}} matching “{{text}}”.",
        tagText: "No upcoming todos tagged “{{tag}}” matching “{{text}}”.",
        authorTagText: "No upcoming todos by {{author}} tagged “{{tag}}” matching “{{text}}”.",
      },
    },
    mine: {
      all: {
        plain: "No upcoming events or todos are assigned to you.",
        author: "No upcoming events or todos by {{author}} are assigned to you.",
        tag: "No upcoming events or todos tagged “{{tag}}” are assigned to you.",
        text: "No upcoming events or todos matching “{{text}}” are assigned to you.",
        authorTag: "No upcoming events or todos by {{author}} tagged “{{tag}}” are assigned to you.",
        authorText: "No upcoming events or todos by {{author}} matching “{{text}}” are assigned to you.",
        tagText: "No upcoming events or todos tagged “{{tag}}” matching “{{text}}” are assigned to you.",
        authorTagText:
          "No upcoming events or todos by {{author}} tagged “{{tag}}” matching “{{text}}” are assigned to you.",
      },
      event: {
        plain: "No upcoming events are assigned to you.",
        author: "No upcoming events by {{author}} are assigned to you.",
        tag: "No upcoming events tagged “{{tag}}” are assigned to you.",
        text: "No upcoming events matching “{{text}}” are assigned to you.",
        authorTag: "No upcoming events by {{author}} tagged “{{tag}}” are assigned to you.",
        authorText: "No upcoming events by {{author}} matching “{{text}}” are assigned to you.",
        tagText: "No upcoming events tagged “{{tag}}” matching “{{text}}” are assigned to you.",
        authorTagText:
          "No upcoming events by {{author}} tagged “{{tag}}” matching “{{text}}” are assigned to you.",
      },
      todos: {
        plain: "No upcoming todos are assigned to you.",
        author: "No upcoming todos by {{author}} are assigned to you.",
        tag: "No upcoming todos tagged “{{tag}}” are assigned to you.",
        text: "No upcoming todos matching “{{text}}” are assigned to you.",
        authorTag: "No upcoming todos by {{author}} tagged “{{tag}}” are assigned to you.",
        authorText: "No upcoming todos by {{author}} matching “{{text}}” are assigned to you.",
        tagText: "No upcoming todos tagged “{{tag}}” matching “{{text}}” are assigned to you.",
        authorTagText:
          "No upcoming todos by {{author}} tagged “{{tag}}” matching “{{text}}” are assigned to you.",
      },
    },
    unassigned: {
      all: {
        plain: "No upcoming events or todos need someone.",
        author: "No upcoming events or todos by {{author}} need someone.",
        tag: "No upcoming events or todos tagged “{{tag}}” need someone.",
        text: "No upcoming events or todos matching “{{text}}” need someone.",
        authorTag: "No upcoming events or todos by {{author}} tagged “{{tag}}” need someone.",
        authorText: "No upcoming events or todos by {{author}} matching “{{text}}” need someone.",
        tagText: "No upcoming events or todos tagged “{{tag}}” matching “{{text}}” need someone.",
        authorTagText:
          "No upcoming events or todos by {{author}} tagged “{{tag}}” matching “{{text}}” need someone.",
      },
      event: {
        plain: "No upcoming events need someone.",
        author: "No upcoming events by {{author}} need someone.",
        tag: "No upcoming events tagged “{{tag}}” need someone.",
        text: "No upcoming events matching “{{text}}” need someone.",
        authorTag: "No upcoming events by {{author}} tagged “{{tag}}” need someone.",
        authorText: "No upcoming events by {{author}} matching “{{text}}” need someone.",
        tagText: "No upcoming events tagged “{{tag}}” matching “{{text}}” need someone.",
        authorTagText: "No upcoming events by {{author}} tagged “{{tag}}” matching “{{text}}” need someone.",
      },
      todos: {
        plain: "No upcoming todos need someone.",
        author: "No upcoming todos by {{author}} need someone.",
        tag: "No upcoming todos tagged “{{tag}}” need someone.",
        text: "No upcoming todos matching “{{text}}” need someone.",
        authorTag: "No upcoming todos by {{author}} tagged “{{tag}}” need someone.",
        authorText: "No upcoming todos by {{author}} matching “{{text}}” need someone.",
        tagText: "No upcoming todos tagged “{{tag}}” matching “{{text}}” need someone.",
        authorTagText: "No upcoming todos by {{author}} tagged “{{tag}}” matching “{{text}}” need someone.",
      },
    },
  },
  title: "Planner",
  tabs: {
    label: "Upcoming, todos or tags",
    upcoming: "Upcoming",
    todos: "Todos",
    tags: "Tags",
  },
  add: { label: "Add", event: "Event", todo: "Todo" },
  list: { upcoming: "Upcoming" },
  filters: {
    search: "Search the Planner",
    // Each tab's search box placeholder.
    placeholder: {
      upcoming: "Search upcoming",
      tags: "Search tags",
    },
    upcoming: "Filter the Planner",
    tags: "Filter tags",
  },
  show: { all: "All", event: "Events", todos: "Todos" },
  row: { call: "Call", directions: "Directions", directionsTo: "Directions to {{place}}" },
  names: { you: "you", former: "Former member" },
  tagsTab: {
    kind: { entry: "Timeline", todo: "Todos", provider: "Contacts", medication: "Medications" },
    noItems: "No items",
    items_one: "{{count}} item",
    items_other: "{{count}} items",
    seeAll: "See all {{count}}<hidden> tagged {{name}}</hidden>",
    noMatch: "No tags match these filters.",
    none: "No tags yet. Add one from any record’s Add tag.",
  },
});
