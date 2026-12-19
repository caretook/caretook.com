import type { conditionText } from "../en/conditionText";
import type { Translation } from "../namespace";

export default {
  ns: "conditionText",
  reviewed: false,
  text: {
    heading: {
      added: "Se agregó {{name}}",
      changed: "Se cambió {{name}}",
      resolved: "Se resolvió {{name}}",
      reactivated: "Se reactivó {{name}}",
    },
    set: {
      resolved: "Resuelta",
      since: "Desde {{date}}",
      end: "Terminó: {{date}}",
      diagnosedBy: "Diagnóstico de {{name}}",
      managedBy: "A cargo de {{names}}",
    },
    edit: "{{field}}: {{before}} → {{after}}",
    none: {
      name: "ninguno",
      since: "sin fecha",
      end: "sin fecha",
      note: "ninguna",
      diagnosedBy: "nadie",
      managedBy: "nadie",
    },
    monthOfYear: "{{month}} de {{year}}",
  },
} satisfies Translation<typeof conditionText>;
