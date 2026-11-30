import { defineNamespace } from "../namespace";

// The care-period wording the /app layout loads. Keep it small: it is in the app budget group.
export const periodShell = defineNamespace("periodShell", {
  day: "day {{day}}",
  now: "now",
  until: "until {{date}}",
  length: {
    underDay: "Less than a day",
    days_one: "{{count}} day",
    days_other: "{{count}} days",
    weeks_one: "{{count}} week",
    weeks_other: "{{count}} weeks",
    months_one: "{{count}} month",
    months_other: "{{count}} months",
    years_one: "{{count}} year",
    years_other: "{{count}} years",
  },
  // A timeline marker: where care moved, or began.
  started: "Started: {{period}}",
  startedPlace: "Started: {{period}}, {{place}}",
  startedTime: "Started: {{period}} at {{time}}",
  startedPlaceTime: "Started: {{period}}, {{place}}, at {{time}}",
  moved: "Moved from {{from}} to {{period}}",
  movedPlace: "Moved from {{from}} to {{period}}, {{place}}",
  movedTime: "Moved from {{from}} to {{period}} at {{time}}",
  movedPlaceTime: "Moved from {{from}} to {{period}}, {{place}}, at {{time}}",
  // What an event's page offers, by the period's type.
  suggest: {
    home: "Start a home period?",
    emergency: "Start an emergency room period?",
    hospital: "Start a hospital period?",
    rehab: "Start a rehab period?",
    assistedLiving: "Start an assisted living period?",
    memoryCare: "Start a memory care period?",
    nursingHome: "Start a nursing home period?",
    hospiceHome: "Start a hospice at home period?",
    hospiceFacility: "Start a hospice facility period?",
    other: "Start an other period?",
  },
});
