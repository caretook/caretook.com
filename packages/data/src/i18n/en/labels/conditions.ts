export const conditionStatus = { active: "Active", resolved: "Resolved" } as const;

export const conditionField = {
  name: "Name",
  since: "Since",
  end: "Ended",
  note: "Note",
  diagnosedBy: "Diagnosed by",
  managedBy: "Managed by",
} as const;

export const conditionChange = {
  added: "Added",
  changed: "Changed",
  resolved: "Resolved",
  reactivated: "Reactivated",
} as const;
