import { describe, expect, it } from "vitest";
import { drugNamesFrom } from "./buildDrugNames.mjs";

const rx = (type, name, suppressed = "N") => {
  const row = Array(18).fill("");
  [row[11], row[12], row[14], row[16]] = ["RXNORM", type, name, suppressed];
  return row;
};

describe("the medicine names", () => {
  it("keep what a prescribable drug holds and its brands, less fillers and everyday words", () => {
    const rows = [
      rx("SCD", "24 HR examplol succinate 25 MG Extended Release Oral Tablet"),
      rx("SCD", "samplide 5 MG / fictazine 10 MG Oral Tablet"),
      rx("IN", "examplol"),
      rx("IN", "samplide"),
      rx("IN", "fictazine"),
      rx("IN", "madeupyl acetate"),
      rx("IN", "sample pollen extract"),
      rx("BN", "EXAMPRA"),
      rx("BN", "Tablet"),
      rx("BN", "Oldbrand", "O"),
    ];
    expect(drugNamesFrom(rows, new Set(["tablet"]))).toEqual([
      "Examplol",
      "Exampra*",
      "Fictazine",
      "Samplide",
    ]);
  });
});

describe("the medicine names with RXNREL", () => {
  const named = (id, type, name) => {
    const row = rx(type, name);
    row[0] = id;
    return row;
  };
  const brandOf = (ingredient, brand) => {
    const row = Array(16).fill("");
    [row[0], row[4], row[7]] = [ingredient, brand, "tradename_of"];
    return row;
  };
  it("put each brand after what it is a brand of, a brand of two after the combination", () => {
    const rows = [
      rx("SCD", "examplol 25 MG Oral Tablet"),
      rx("SCD", "samplide 5 MG / fictazine 10 MG Oral Tablet"),
      named("1", "IN", "examplol"),
      named("2", "IN", "samplide"),
      named("3", "IN", "fictazine"),
      named("4", "IN", "madeupyl acetate"),
      named("11", "BN", "Exampra"),
      named("12", "BN", "Duofict"),
      named("13", "BN", "Lonebrand"),
      named("14", "BN", "Madeupra"),
    ];
    const relations = [brandOf("1", "11"), brandOf("3", "12"), brandOf("2", "12"), brandOf("4", "14")];
    expect(drugNamesFrom(rows, new Set(), relations)).toEqual([
      "Examplol (Exampra)",
      "Fictazine",
      "Fictazine-samplide (Duofict)*",
      "Lonebrand*",
      // Its ingredient is in no medicine kept here: the brand stays a name alone.
      "Madeupra*",
      "Samplide",
    ]);
  });
});
