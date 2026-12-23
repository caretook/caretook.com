export const searchKind = {
  provider: "Contacts",
  medication: "Medications",
  todo: "Todos",
  entry: "Timeline entries",
  condition: "Conditions",
} as const;

export const searchCount = {
  provider_one: "{{count}} contact",
  provider_other: "{{count}} contacts",
  medication_one: "{{count}} medication",
  medication_other: "{{count}} medications",
  todo_one: "{{count}} todo",
  todo_other: "{{count}} todos",
  entry_one: "{{count}} entry",
  entry_other: "{{count}} entries",
  condition_one: "{{count}} condition",
  condition_other: "{{count}} conditions",
} as const;
