import type { vitalText } from "../en/vitalText";
import type { Translation } from "../namespace";

export default {
  ns: "vitalText",
  reviewed: false,
  text: {
    reading: {
      measured: "{{vital}} {{value}}",
      bristol: "{{vital}} tipo {{type}}",
      notMeasured: "{{vital}} (sin medir)",
    },
    when: {
      now: "Ahora",
      allDay: "{{day}} · Todo el día",
      at: "{{day}}, {{time}}",
      dueRepeats: "{{due}} · {{repeats}}",
    },
    preview: {
      medication: "Medicamento",
      medications: "Medicamentos",
      pass: "Medicamentos de {{pass}}",
      givenAll: "Todo dado",
      givenAllOf_one: "Todo dado · {{count}} medicamento",
      givenAllOf_many: "Todo dado · {{count}} de medicamentos",
      givenAllOf_other: "Todo dado · {{count}} medicamentos",
      with: "con {{names}}",
    },
  },
} satisfies Translation<typeof vitalText>;
