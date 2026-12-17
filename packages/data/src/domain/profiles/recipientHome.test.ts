import { describe, expect, it } from "vitest";
import { isTimeZone } from "../../db/schema/core/timeZone";
import { guessTimeZone, homeAddress, homePlace, US_STATES } from "./recipientHome";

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

describe("homeAddress", () => {
  const home = { street: "Maple House\n1428 Elm Street", city: "Springfield", state: "OR", zip: "97477" };

  it("puts the street's lines above City, State ZIP", () => {
    expect(homeAddress(home)).toBe("Maple House\n1428 Elm Street\nSpringfield, OR 97477");
  });

  it("leaves out what is blank", () => {
    expect(homeAddress({ ...home, street: null })).toBe("Springfield, OR 97477");
    expect(homeAddress({ ...home, zip: " " })).toBe("Maple House\n1428 Elm Street\nSpringfield, OR");
    expect(homeAddress({ street: "", city: null, state: null, zip: "97477" })).toBe("97477");
    expect(homeAddress({ street: " \n ", city: "", state: null, zip: " " })).toBeNull();
  });
});
