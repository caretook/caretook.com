import { defineNamespace } from "../namespace";

// What todos and tags, counted, say.
export const tallyText = defineNamespace("tallyText", {
  todo: {
    // Several ticked together; one is `planText.todo.completed`.
    ticked_one: "Done: {{count}} to-do",
    ticked_other: "Done: {{count}} to-dos",
    open_one: "{{count}} todo",
    open_other: "{{count}} todos",
    deleted: "Deleted: {{title}}",
    deletedWith_one: "Deleted: {{title}} and {{count}} subtask",
    deletedWith_other: "Deleted: {{title}} and {{count}} subtasks",
  },
  entry: { choice: "{{kind}} · {{day}}" },
  tag: {
    more_one: "{{count}} more tag",
    more_other: "{{count}} more tags",
    noRecords: "no records",
    records_one: "{{count}} record",
    records_other: "{{count}} records",
    deleteUnused: "It comes off no records, for everyone in the group. The records stay.",
    delete_one: "It comes off {{count}} record, for everyone in the group. The records stay.",
    delete_other: "It comes off {{count}} records, for everyone in the group. The records stay.",
  },
});
