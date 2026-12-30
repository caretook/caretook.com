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
    lab: {
      low: "Bajo",
      high: "Alto",
      abnormal: "Anormal",
      range: "Rango normal: {{low}} a {{high}}",
      rangeFrom: "Rango normal: {{low}} o más",
      rangeUpTo: "Rango normal: hasta {{high}}",
      rangeWords: "Rango normal: {{range}}",
      savedAs: "Como {{name}}",
      more: "{{count}} más",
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
