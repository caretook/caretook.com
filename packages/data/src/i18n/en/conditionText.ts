import { defineNamespace } from "../namespace";

// What a condition's changes say.
export const conditionText = defineNamespace("conditionText", {
  heading: {
    added: "Added {{name}}",
    changed: "Changed {{name}}",
    resolved: "Resolved {{name}}",
    reactivated: "Reactivated {{name}}",
  },
  set: {
    resolved: "Resolved",
    since: "Since {{date}}",
    end: "Ended {{date}}",
    diagnosedBy: "Diagnosed by {{name}}",
    managedBy: "Managed by {{names}}",
  },
  edit: "{{field}}: {{before}} → {{after}}",
  none: { name: "none", since: "none", end: "none", note: "none", diagnosedBy: "none", managedBy: "none" },
  monthOfYear: "{{month}} {{year}}",
});
