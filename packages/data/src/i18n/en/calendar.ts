import { defineNamespace } from "../namespace";

// Calendar text: the feed, Google events, reminders. Only servers read it: no screen imports it.
export const calendar = defineNamespace("calendar", {
  summary: {
    appointment: "Event for {{name}}",
    appointmentTitled: "Event for {{name}}: {{title}}",
    todo: "Todo for {{name}}",
    todoTitled: "Todo for {{name}}: {{title}}",
  },
  cancelled: {
    appointment: "Cancelled: Event for {{name}}",
    appointmentTitled: "Cancelled: Event for {{name}}: {{title}}",
    todo: "Cancelled: Todo for {{name}}",
    todoTitled: "Cancelled: Todo for {{name}}: {{title}}",
  },
  when: {
    allDay: "{{day}} · All day",
    allDays: "{{from}} – {{to}} · All day",
    at: "{{day}} · {{time}} {{zone}}",
    range: "{{day}} · {{from}}–{{to}} {{zone}}",
    rangeZones: "{{day}} · {{from}} {{fromZone}}–{{to}} {{toZone}}",
    overnight: "{{fromDay}} {{from}} – {{toDay}} {{to}} {{zone}}",
    overnightZones: "{{fromDay}} {{from}} {{fromZone}} – {{toDay}} {{to}} {{toZone}}",
  },
  description: {
    providers: "With {{names}}",
    link: "Open in Caretook: {{url}}",
  },
  // A reminder on a lock screen: when, never what (no title, place or name).
  push: {
    title: "Caretook reminder",
    today: "Event today at {{time}}",
    tomorrow: "Event tomorrow at {{time}}",
    on: "Event on {{day}} at {{time}}",
    todayAllDay: "Event today",
    tomorrowAllDay: "Event tomorrow",
    onAllDay: "Event on {{day}}",
  },
});
