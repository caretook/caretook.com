import type { periodShell } from "../en/periodShell";
import type { Translation } from "../namespace";

export default {
  ns: "periodShell",
  reviewed: false,
  text: {
    day: "día {{day}}",
    now: "ahora",
    until: "hasta el {{date}}",
    length: {
      underDay: "Menos de un día",
      days_one: "{{count}} día",
      days_many: "{{count}} de días",
      days_other: "{{count}} días",
      weeks_one: "{{count}} semana",
      weeks_many: "{{count}} de semanas",
      weeks_other: "{{count}} semanas",
      months_one: "{{count}} mes",
      months_many: "{{count}} de meses",
      months_other: "{{count}} meses",
      years_one: "{{count}} año",
      years_many: "{{count}} de años",
      years_other: "{{count}} años",
    },
    started: "Inicio: {{period}}",
    startedPlace: "Inicio: {{period}}, {{place}}",
    startedTime: "Inicio: {{period}} a las {{time}}",
    startedPlaceTime: "Inicio: {{period}}, {{place}}, a las {{time}}",
    moved: "Cambio de {{from}} a {{period}}",
    movedPlace: "Cambio de {{from}} a {{period}}, {{place}}",
    movedTime: "Cambio de {{from}} a {{period}} a las {{time}}",
    movedPlaceTime: "Cambio de {{from}} a {{period}}, {{place}}, a las {{time}}",
  },
} satisfies Translation<typeof periodShell>;
