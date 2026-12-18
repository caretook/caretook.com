// The recipient's home: the US states and territories, the time zone guessed
// from a state, and the "City, State" text.

type UsState = { code: string; name: string; timeZone: string };

const state = (code: string, name: string, timeZone: string): UsState => ({ code, name, timeZone });

/** A state split between zones has the zone most of its people use. */
export const US_STATES: readonly UsState[] = [
  state("AL", "Alabama", "America/Chicago"),
  state("AK", "Alaska", "America/Anchorage"),
  state("AZ", "Arizona", "America/Phoenix"),
  state("AR", "Arkansas", "America/Chicago"),
  state("CA", "California", "America/Los_Angeles"),
  state("CO", "Colorado", "America/Denver"),
  state("CT", "Connecticut", "America/New_York"),
  state("DE", "Delaware", "America/New_York"),
  state("FL", "Florida", "America/New_York"),
  state("GA", "Georgia", "America/New_York"),
  state("HI", "Hawaii", "Pacific/Honolulu"),
  state("ID", "Idaho", "America/Boise"),
  state("IL", "Illinois", "America/Chicago"),
  state("IN", "Indiana", "America/Indiana/Indianapolis"),
  state("IA", "Iowa", "America/Chicago"),
  state("KS", "Kansas", "America/Chicago"),
  state("KY", "Kentucky", "America/New_York"),
  state("LA", "Louisiana", "America/Chicago"),
  state("ME", "Maine", "America/New_York"),
  state("MD", "Maryland", "America/New_York"),
  state("MA", "Massachusetts", "America/New_York"),
  state("MI", "Michigan", "America/Detroit"),
  state("MN", "Minnesota", "America/Chicago"),
  state("MS", "Mississippi", "America/Chicago"),
  state("MO", "Missouri", "America/Chicago"),
  state("MT", "Montana", "America/Denver"),
  state("NE", "Nebraska", "America/Chicago"),
  state("NV", "Nevada", "America/Los_Angeles"),
  state("NH", "New Hampshire", "America/New_York"),
  state("NJ", "New Jersey", "America/New_York"),
  state("NM", "New Mexico", "America/Denver"),
  state("NY", "New York", "America/New_York"),
  state("NC", "North Carolina", "America/New_York"),
  state("ND", "North Dakota", "America/Chicago"),
  state("OH", "Ohio", "America/New_York"),
  state("OK", "Oklahoma", "America/Chicago"),
  state("OR", "Oregon", "America/Los_Angeles"),
  state("PA", "Pennsylvania", "America/New_York"),
  state("RI", "Rhode Island", "America/New_York"),
  state("SC", "South Carolina", "America/New_York"),
  state("SD", "South Dakota", "America/Chicago"),
  state("TN", "Tennessee", "America/Chicago"),
  state("TX", "Texas", "America/Chicago"),
  state("UT", "Utah", "America/Denver"),
  state("VT", "Vermont", "America/New_York"),
  state("VA", "Virginia", "America/New_York"),
  state("WA", "Washington", "America/Los_Angeles"),
  state("WV", "West Virginia", "America/New_York"),
  state("WI", "Wisconsin", "America/Chicago"),
  state("WY", "Wyoming", "America/Denver"),
  state("DC", "District of Columbia", "America/New_York"),
  state("PR", "Puerto Rico", "America/Puerto_Rico"),
  state("GU", "Guam", "Pacific/Guam"),
  state("VI", "US Virgin Islands", "America/St_Thomas"),
  state("AS", "American Samoa", "Pacific/Pago_Pago"),
  state("MP", "Northern Mariana Islands", "Pacific/Saipan"),
];

/** The longest city, state, street and ZIP a home holds. */
export const HOME_LIMITS = { city: 80, state: 40, street: 200, zip: 20 } as const;

const stateKey = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();

const stateByKey = new Map(
  US_STATES.flatMap((usState) => [
    [stateKey(usState.code), usState],
    [stateKey(usState.name), usState],
  ]),
);

/** The main time zone of a US state or territory given by code or name; null for anything else. */
export const guessTimeZone = (value: string): string | null =>
  stateByKey.get(stateKey(value))?.timeZone ?? null;

/** Whether two texts name one state: a US state's code and name are the same, as is any case and spacing. */
export const sameState = (a: string, b: string): boolean => {
  const [keyA, keyB] = [stateKey(a), stateKey(b)];
  return keyA === keyB || (stateByKey.has(keyA) && stateByKey.get(keyA) === stateByKey.get(keyB));
};

/** "City, State", either one alone when the other is blank, null when both are. */
export const homePlace = (home: { city: string | null; state: string | null } | null): string | null =>
  [home?.city, home?.state]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(", ") || null;

/** The whole address: the street's lines, then "City, State ZIP". Blank parts are left out; null when all are blank. */
export const homeAddress = (home: {
  street: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
}): string | null => {
  const lastLine = [homePlace(home), home.zip?.trim()].filter(Boolean).join(" ");
  return (
    [...(home.street ?? "").split("\n"), lastLine]
      .map((line) => line.trim())
      .filter(Boolean)
      .join("\n") || null
  );
};

/** Text with case, spacing and punctuation dropped: letters and digits alone. */
const bare = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Whether `place` holds `address`: case, spacing and punctuation ignored,
 * and of an address on several lines only the first line with a number in
 * it (else all of them; why, at `placeWithoutHome`).
 */
const holdsAddress = (place: string, address: string | null) => {
  const lines = (address ?? "").split("\n").map(bare).filter(Boolean);
  const key = lines.find((line) => /\d/.test(line)) ?? lines.join("");
  return !!key && bare(place).includes(key);
};

/**
 * A place with the recipient's home address taken out. One that starts with
 * a Home name and a comma ("Home, …", "Casa, …", any case) becomes that name
 * alone, whatever address follows. One that holds the saved street (case,
 * spacing and punctuation ignored) becomes the first name. Of a street on
 * several lines only the first line with a number in it counts (the house
 * number and street, "1428 Elm St"), or the whole street when no line has
 * one: a later numbered line ("Apt 2", "#4") is too short to name the home
 * alone and turns up inside unrelated places ("50 Oak Ave Apt 22").
 * Anything else comes back as it was. `homeNames` are the Home suggestion's
 * name in each language, the first the default.
 */
export const placeWithoutHome = (
  place: string | null,
  street: string | null,
  homeNames: readonly string[],
): string | null => {
  if (!place) return place;
  const named = homeNames.find((name) =>
    new RegExp(`^\\s*${escapeRegExp(name.trim())}\\s*,`, "iu").test(place),
  );
  if (named) return named;
  return holdsAddress(place, street) ? (homeNames[0] ?? place) : place;
};

/**
 * Whether `place` holds a member's `address`: as `holdsAddress`, or its
 * street alone, the part of that line before its first comma ("7 Pine Rd"
 * of "7 Pine Rd, Salem, OR 97301"), when that part has a number and a
 * letter in it, so a city or a postcode alone never matches.
 */
const holdsMemberAddress = (place: string, address: string | null) => {
  if (holdsAddress(place, address)) return true;
  const line = (address ?? "").split("\n").find((text) => /\d/.test(bare(text)));
  const street = bare(line?.split(",")[0] ?? "");
  return /\d/.test(street) && /\p{L}/u.test(street) && bare(place).includes(street);
};

/**
 * A place with members' addresses taken out: one that holds a member's
 * shared address (as `placeWithoutHome` matches the street, or the street
 * line alone of a one-line address), or starts with any member's name and a
 * comma as the place picker saves it ("Ann Lee, …"), whatever they share
 * now (a place picked while they shared keeps their address after they
 * stop), becomes their name alone (null when they have none). Anything else
 * comes back as it was. `address` is null for a member who shares none.
 */
export const placeWithoutMembers = (
  place: string | null,
  members: readonly { name: string | null; address: string | null }[],
): string | null => {
  if (!place) return place;
  const member = members.find(
    ({ name, address }) =>
      (name?.trim() && new RegExp(`^\\s*${escapeRegExp(name.trim())}\\s*,`, "iu").test(place)) ||
      (address?.trim() && holdsMemberAddress(place, address)),
  );
  return member ? member.name?.trim() || null : place;
};
