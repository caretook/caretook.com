// The wall clock in an IANA time zone. Intl's answer is slow (microseconds an
// instant, and the due-dose core asks for the same days thousands of times),
// so a UTC day on which the zone's offset never changes is asked for once and
// the rest is arithmetic. Pure but for that cache, whose size is capped: the
// device runs this too. Off the `domain` index: `zonedDay` is its way in.

// A machine format: en-US only to read its parts, whatever the language.
const formatters = new Map<string, Intl.DateTimeFormat>();

const formatterFor = (timeZone: string) => {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
};

export type ZoneParts = {
  /** "YYYY-MM-DD". */
  day: string;
  /** "HH:MM", 24-hour. */
  time: string;
  /** The wall time, to the second, read as if it were UTC (ms). */
  asUtc: number;
};

/** `zoneParts` as Intl gives it, nothing remembered. */
export const intlZoneParts = (date: Date, timeZone: string): ZoneParts => {
  const parts = Object.fromEntries(
    formatterFor(timeZone)
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  return {
    day: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
    asUtc: Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour),
      Number(parts.minute),
      Number(parts.second),
    ),
  };
};

const SECOND = 1000;
const DAY = 86_400_000;

/** The instants worked out from a day's offset; Intl answers any other (odd old offsets, odd years). */
const FROM = Date.UTC(1970, 0, 2);
const TO = Date.UTC(2100, 0, 1);

/** At most this many days are remembered, all zones together (over a year of one zone). */
export const ZONE_DAYS_MAX = 500;

/** By zone and UTC day, the zone's offset (ms) all through that day, or null when it changes in it. */
const zoneDays = new Map<string, number | null>();

/** How many days are remembered now. */
export const zoneDaysHeld = () => zoneDays.size;

/** The zone's offset all through UTC day number `utcDay`, or null when the clocks change in it. */
const offsetOn = (utcDay: number, timeZone: string) => {
  const key = `${utcDay}|${timeZone}`;
  const known = zoneDays.get(key);
  if (known !== undefined) return known;
  const start = utcDay * DAY;
  const end = start + DAY;
  // The same at both ends is the same all day: no zone changes and changes back within one.
  const offset = intlZoneParts(new Date(start), timeZone).asUtc - start;
  const steady = intlZoneParts(new Date(end), timeZone).asUtc - end === offset ? offset : null;
  // Full: start over, so it never grows past the cap.
  if (zoneDays.size >= ZONE_DAYS_MAX) zoneDays.clear();
  zoneDays.set(key, steady);
  return steady;
};

/** The wall clock in `timeZone` at `date`. */
export const zoneParts = (date: Date, timeZone: string): ZoneParts => {
  const ms = date.getTime();
  // An invalid date is Intl's to refuse.
  const offset = ms >= FROM && ms < TO ? offsetOn(Math.floor(ms / DAY), timeZone) : null;
  if (offset === null) return intlZoneParts(date, timeZone);
  const asUtc = Math.floor((ms + offset) / SECOND) * SECOND;
  const iso = new Date(asUtc).toISOString();
  return { day: iso.slice(0, 10), time: iso.slice(11, 16), asUtc };
};
