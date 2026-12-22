import type { calendar } from "../en/calendar";
import type { Translation } from "../namespace";

export default {
  ns: "calendar",
  reviewed: false,
  text: {
    summary: {
      appointment: "Evento para {{name}}",
      appointmentTitled: "Evento para {{name}}: {{title}}",
      todo: "Tarea para {{name}}",
      todoTitled: "Tarea para {{name}}: {{title}}",
    },
    cancelled: {
      appointment: "Cancelado: Evento para {{name}}",
      appointmentTitled: "Cancelado: Evento para {{name}}: {{title}}",
      todo: "Cancelada: Tarea para {{name}}",
      todoTitled: "Cancelada: Tarea para {{name}}: {{title}}",
    },
    when: {
      allDay: "{{day}} · Todo el día",
      allDays: "{{from}} – {{to}} · Todo el día",
      at: "{{day}} · {{time}} {{zone}}",
      range: "{{day}} · {{from}}–{{to}} {{zone}}",
      rangeZones: "{{day}} · {{from}} {{fromZone}}–{{to}} {{toZone}}",
      overnight: "{{fromDay}} {{from}} – {{toDay}} {{to}} {{zone}}",
      overnightZones: "{{fromDay}} {{from}} {{fromZone}} – {{toDay}} {{to}} {{toZone}}",
    },
    description: {
      providers: "Con {{names}}",
      link: "Abrir en Caretook: {{url}}",
    },
    push: {
      title: "Recordatorio de Caretook",
      event: {
        today: "Evento hoy, {{time}}",
        tomorrow: "Evento mañana, {{time}}",
        on: "Evento el {{day}}, {{time}}",
        todayAllDay: "Evento hoy",
        tomorrowAllDay: "Evento mañana",
        onAllDay: "Evento el {{day}}",
      },
      todo: {
        today: "Tarea para hoy, {{time}}",
        tomorrow: "Tarea para mañana, {{time}}",
        on: "Tarea para el {{day}}, {{time}}",
        todayAllDay: "Tarea para hoy",
        tomorrowAllDay: "Tarea para mañana",
        onAllDay: "Tarea para el {{day}}",
      },
      dose: {
        due: "Toca: {{time}}",
        unmarked: "Aún sin marcar: {{time}}",
      },
    },
  },
} satisfies Translation<typeof calendar>;
