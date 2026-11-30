import { defineNamespace } from "../namespace";

// Tags.
export const tags = defineNamespace("tags", {
  // A record's chips and its Add tag.
  chips: {
    label: "Tags",
    add: "Add tag",
    remove: "Remove tag {{name}}",
    removed: "Removed {{name}}",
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
    message_other:
      "“{{into}}” goes on the {{count}} records tagged “{{from}}”, for everyone in the group, and “{{from}}” is deleted.",
    unused: "No record is tagged “{{from}}”, so it is just deleted.",
    confirm: "Merge tags",
    into: "Merge into",
    intoUnchosen: "Choose a tag",
  },
});
