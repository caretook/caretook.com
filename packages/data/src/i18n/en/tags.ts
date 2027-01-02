import { defineNamespace } from "../namespace";

// Tags.
export const tags = defineNamespace("tags", {
  // A record's chips and its Add tag.
  chips: {
    label: "Tags",
    none: "None",
    add: "Add tag",
    remove: "Remove tag {{name}}",
    removed: "Removed tag: {{name}}",
  },
  // An add form's tags, put on once the record has saved.
  held: {
    notAdded: "Saved, but its tags weren't added.",
    someNotAdded: "Saved, but some of its tags weren't added.",
  },
  menu: {
    manage: "Manage tags",
  },
  picker: {
    title: "Tags: {{record}}",
    find: "Find a tag",
    findOrAdd: "Find or add a tag",
    add: "Add “{{name}}”",
    list: "The group's tags",
    rename: "Rename {{name}}",
    noMatch: "No tags match.",
    none: "No tags yet.",
    done: "Done",
  },
  editor: {
    name: "Rename “{{name}}”",
    save: "Save",
    delete: "Delete",
  },
  delete: {
    title: "Delete the tag “{{name}}”?",
    confirm: "Delete tag",
  },
  merge: {
    title: "Merge “{{from}}” into “{{into}}”?",
    titleUnchosen: "Merge “{{from}}” into another tag?",
    choose: "Choose the tag that takes its place.",
    message_one:
      "“{{into}}” goes on the {{count}} record tagged “{{from}}”, for everyone in the group, and “{{from}}” is deleted.",
    message_two:
      "“{{into}}” goes on both records tagged “{{from}}”, for everyone in the group, and “{{from}}” is deleted.",
    message_other:
      "“{{into}}” goes on the {{count}} records tagged “{{from}}”, for everyone in the group, and “{{from}}” is deleted.",
    unused: "No record is tagged “{{from}}”, so it is just deleted.",
    confirm: "Merge tags",
    into: "Merge into",
    intoUnchosen: "Choose a tag",
  },
  // The Tags settings page.
  settings: {
    title: "Tags",
    section: "Group settings",
    description:
      "The care group’s one list of tags, shared by everyone in it. Tags go on timeline entries, to-dos, contacts and medications.",
    list: "The group's tags",
    empty: "No tags yet. Add one from any record’s Add tag.",
    items_one: "{{count}} item",
    items_other: "{{count}} items",
    itemsLink_one: "{{count}} item tagged {{name}}, in search",
    itemsLink_other: "{{count}} items tagged {{name}}, in search",
    edit: "Edit {{name}}",
    name: "Name",
    colorField: "Color",
    actions: "Actions for {{name}}",
    merge: "Merge into another tag",
    delete: "Delete",
    color: {
      coral: "Coral",
      ochre: "Ochre",
      moss: "Moss",
      fern: "Fern",
      jade: "Jade",
      sky: "Sky",
      blue: "Blue",
      violet: "Violet",
      orchid: "Orchid",
      rose: "Rose",
    },
  },
});
