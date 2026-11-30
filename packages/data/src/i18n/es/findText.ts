import type { findText } from "../en/findText";
import type { Translation } from "../namespace";

export default {
  ns: "findText",
  reviewed: false,
  text: {
    allergy: {
      match: {
        mild: "{{substance}} (leve)",
        moderate: "{{substance}} (moderada)",
        severe: "{{substance}} (grave)",
        unknown: "{{substance}}",
      },
      warning_one: "Coincide con una alergia registrada: {{list}}",
      warning_many: "Coincide con alergias registradas: {{list}}",
      warning_other: "Coincide con alergias registradas: {{list}}",
    },
    search: {
      none: "No hay resultados para “{{q}}”",
      noneTagged: "No hay resultados para “{{q}}” con la etiqueta “{{tag}}”",
      nothingTagged: "Nada tiene la etiqueta “{{tag}}”",
    },
    strip: {
      next: "Próxima",
      due: "Pendiente",
      overdue: "Atrasada",
      tomorrow: "mañana, {{time}}",
      meds_one: "{{count}} medicamento",
      meds_many: "{{count}} de medicamentos",
      meds_other: "{{count}} medicamentos",
      left_one: "queda {{count}} medicamento",
      left_many: "quedan {{count}} de medicamentos",
      left_other: "quedan {{count}} medicamentos",
      more: "+{{count}} más",
      line: "{{lead}}: {{title}} · {{rest}}",
    },
    repeat: {
      date: "El día {{day}}",
      dateSkips: "El día {{day}} (omite los meses más cortos)",
      weekday: {
        "1": "El primer {{weekday}}",
        "2": "El segundo {{weekday}}",
        "3": "El tercer {{weekday}}",
        "4": "El cuarto {{weekday}}",
        "5": "El quinto {{weekday}}",
        last: "El último {{weekday}}",
      },
      lastDay: "El último día",
      afterVisits: "Después de un número de visitas",
      afterTimes: "Después de un número de veces",
      countVisits: "Número de visitas",
      countTimes: "Número de veces",
      visitAt: "{{day}}, {{time}}",
    },
  },
} satisfies Translation<typeof findText>;
