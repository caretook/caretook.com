import { describe, expect, it } from "vitest";
import { isTimeZone } from "../../db/schema/core/timeZone";
import { guessTimeZone, homePlace, US_STATES } from "./recipientHome";

describe("guessTimeZone", () => {
  it("takes a code or a name in any case and spacing", () => {
    expect(guessTimeZone("  oR ")).toBe("America/Los_Angeles");
    expect(guessTimeZone("  new    HAMPSHIRE ")).toBe("America/New_York");
  });

  it("gives a split state its main zone", () => {
    expect(guessTimeZone("TN")).toBe("America/Chicago");
    expect(guessTimeZone("Florida")).toBe("America/New_York");
  });

  it("guesses nothing outside the US", () => {
    expect(guessTimeZone("Ontario")).toBeNull();
  });

  it("only guesses zones the runtime knows", () => {
    expect(US_STATES.filter(({ timeZone }) => !isTimeZone(timeZone))).toEqual([]);
  });
});

describe("homePlace", () => {
  it("joins the city and state, or gives the one that is filled", () => {
    expect(homePlace({ city: "Springfield", state: "OR" })).toBe("Springfield, OR");
    expect(homePlace({ city: "Springfield", state: " " })).toBe("Springfield");
    expect(homePlace({ city: null, state: "OR" })).toBe("OR");
    expect(homePlace({ city: "", state: null })).toBeNull();
    expect(homePlace(null)).toBeNull();
  });
});
