// What the lists' filters and their choices are called, where more than one list says it.

/** A filter's name, the heading over its choices. */
export const filterName = {
  kind: "Kind",
  vital: "Vital type",
  symptom: "Symptom",
  tag: "Tag",
  period: "Period",
  status: "Status",
  type: "Type",
  show: "Show",
  author: "By",
  assignee: "Assigned to",
  subtasks: "Subtasks",
  others: "Also on",
} as const;

/** The choice that filters nothing. `tag` is the timeline's, the Planner's and the todos'; `tags` the directories'. */
export const filterAny = {
  all: "All",
  vital: "All vitals",
  symptom: "All symptoms",
  tag: "Any",
  tags: "All tags",
  type: "All types",
  period: "Every date",
  author: "Anyone",
} as const;

export const todoWho = { everyone: "Everyone", mine: "Assigned to me", unassigned: "Needs someone" } as const;

export const todoView = { tree: "In their tree", own: "On their own" } as const;

/** A todo view's chip, for the one that isn't the default. */
export const todoViewChip = { own: "Subtasks on their own" } as const;
