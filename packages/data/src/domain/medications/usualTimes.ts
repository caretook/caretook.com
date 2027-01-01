/**
 * The clock time each time of day means where nothing says another: a new
 * group's med times (`DEFAULT_PASSES`), what a scan reads from "at bedtime"
 * (`directionsSchedule.ts`) and the form's times of day to tap (`pillTimes.ts`)
 * all take theirs from here.
 */
export const USUAL_TIMES = {
  morning: "08:00",
  noon: "12:00",
  afternoon: "14:00",
  evening: "20:00",
  bedtime: "21:00",
} as const;
