import { describe, expect, it } from "vitest";
import { barcodeLines } from "./buildBarcodes.mjs";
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
      "Exampra",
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
      "Fictazine-samplide (Duofict)",
      "Lonebrand",
      // Its ingredient is in no medicine kept here: the brand stays a name alone.
      "Madeupra",
      "Samplide",
    ]);
  });
});

describe("the barcode table", () => {
  const row = (code, more = {}) => ({
    PRODUCTNDC: code,
    PRODUCTTYPENAME: "HUMAN PRESCRIPTION DRUG",
    PROPRIETARYNAME: "EXAMPLOL SUCCINATE",
    PROPRIETARYNAMESUFFIX: "",
    DOSAGEFORMNAME: "TABLET",
    ROUTENAME: "ORAL",
    SUBSTANCENAME: "EXAMPLOL SUCCINATE",
    ACTIVE_NUMERATOR_STRENGTH: "25",
    ACTIVE_INGRED_UNIT: "mg/1",
    NDC_EXCLUDE_FLAG: "N",
    ...more,
  });

  it("writes a product as its label does, the release said", () => {
    const rows = [
      row("11111-222"),
      row("11111-333", { DOSAGEFORMNAME: "TABLET, FILM COATED, EXTENDED RELEASE" }),
      row("11111-444", {
        DOSAGEFORMNAME: "LIQUID",
        ACTIVE_INGRED_UNIT: "mg/5mL",
        PRODUCTTYPENAME: "HUMAN OTC DRUG",
      }),
      row("11111-555", {
        SUBSTANCENAME: "A; B",
        ACTIVE_NUMERATOR_STRENGTH: "5; 6",
        ACTIVE_INGRED_UNIT: "mg/1; mg/1",
      }),
    ];
    expect(barcodeLines(rows)).toEqual([
      "11111222\tExamplol succinate\t25 mg\ttablet\tprescription",
      "11111333\tExamplol succinate ER\t25 mg\ttablet\tprescription",
      "11111444\tExamplol succinate\t25 mg/5 mL\tliquid\totc",
      "11111555\tExamplol succinate\t\ttablet\tprescription",
    ]);
  });

  it("gives an ointment, a spray and a powder the app's own form, as their printed words do (B-3897)", () => {
    const skin = (code, form, route = "TOPICAL") =>
      row(code, { DOSAGEFORMNAME: form, ROUTENAME: route, ACTIVE_INGRED_UNIT: "mg/g" });
    const forms = barcodeLines([
      skin("11111-222", "OINTMENT"),
      skin("11111-333", "CREAM"),
      skin("11111-444", "SPRAY, METERED", "NASAL"),
      skin("11111-555", "POWDER"),
      skin("11111-666", "POWDER, FOR SUSPENSION", "ORAL"),
    ]).map((line) => line.split("\t")[3]);
    expect(forms).toEqual(["ointment", "cream", "spray", "powder", "liquid"]);
  });

  it("leaves out a code that could be another product's, one it doesn't keep included", () => {
    const sunscreen = { SUBSTANCENAME: "AVOBENZONE" };
    expect(barcodeLines([row("1111-2222"), row("11112-222", { PROPRIETARYNAME: "Other" })])).toEqual([]);
    expect(barcodeLines([row("11111-222"), row("11111-2223", sunscreen)])).toEqual([]);
    expect(barcodeLines([row("11111-2223"), row("11111-222", sunscreen)])).toEqual([]);
  });
});
