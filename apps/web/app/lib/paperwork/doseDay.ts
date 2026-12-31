import { isWholeMoment, momentsTyped } from "@caretook/data/domain";

// One day for a given medicine's times that have none. Pure.

const TIME = /^\d{2}:\d{2}$/;
const KEPT = /^(?:\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2})?|\d{2}:\d{2})$/;

/** The box's moments: as the row holds them, else as the person typed them. `dayFirst`: 5/12 is December 5. */
const momentsIn = (value: string, dayFirst: boolean) => {
  const kept = value.trim().split(/\s+/);
  return (
    kept.every((one) => KEPT.test(one)) ? kept : momentsTyped(value, undefined, dayFirst).split(" ")
  ).filter(Boolean);
};

/** Whether a time in the box has no day. */
export const lacksDay = (value: string, dayFirst: boolean) =>
  momentsIn(value, dayFirst).some((one) => TIME.test(one));

/**
 * The times with `day` given to those that have none, and to those it gave an earlier day to (`filled`); "" takes
 * it from those again. A day the paper printed or the person typed stays. `filled`: the moments that have it now.
 */
export function withDoseDay(value: string, day: string, filled: readonly string[], dayFirst: boolean) {
  const ours = [...filled];
  const now: string[] = [];
  const moments = momentsIn(value, dayFirst).map((one) => {
    const at = isWholeMoment(one) ? ours.indexOf(one) : -1;
    if (at >= 0) ours.splice(at, 1);
    else if (!TIME.test(one)) return one;
    const time = one.slice(-5);
    if (!day) return time;
    now.push(`${day}T${time}`);
    return `${day}T${time}`;
  });
  return { value: moments.join(" "), filled: now };
}
