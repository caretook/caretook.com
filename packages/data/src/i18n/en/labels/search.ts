export const searchKind = {
  provider: "Providers",
  medication: "Medications",
  todo: "Todos",
  entry: "Timeline entries",
  condition: "Conditions",
} as const;

export const searchCount = {
  provider_one: "{{count}} provider",
  provider_other: "{{count}} providers",
  medication_one: "{{count}} medication",
  medication_other: "{{count}} medications",
  todo_one: "{{count}} todo",
  todo_other: "{{count}} todos",
  entry_one: "{{count}} entry",
  entry_other: "{{count}} entries",
  condition_one: "{{count}} condition",
  condition_other: "{{count}} conditions",
} as const;
