import { describe, expect, it } from "vitest";
import { drugNamesFrom, labelNames, saleMarks } from "./buildDrugNames.mjs";
import { csvRows, plainName, supplementNamesFrom } from "./buildSupplementNames.mjs";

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

  it("keep what comes in part of a millilitre, and what a drug says only by its exact part", () => {
    const rows = [
      rx("SCD", "0.4 ML madeumab 100 MG/ML Prefilled Syringe"),
      rx("SCD", "examplic acid 10 MG Oral Tablet"),
      rx("SCDF", "examplate Oral Tablet"),
      rx("IN", "madeumab"),
      rx("IN", "examplate"),
      rx("IN", "unusedol"),
    ];
    expect(drugNamesFrom(rows)).toEqual(["Examplate", "Madeumab"]);
  });

  it("leave out what a lab report names as a test, its brand kept alone", () => {
    const rows = [rx("SCDF", "fibrinogen Injection"), rx("IN", "fibrinogen"), rx("BN", "Madeupogen")];
    expect(drugNamesFrom(rows)).toEqual(["Madeupogen*"]);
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

describe("an ingredient RxNorm names otherwise than US labels", () => {
  const named = (id, type, name) => Object.assign(rx(type, name), { 0: id });
  const related = (ingredient, relation, other) =>
    Object.assign(Array(16).fill(""), { 0: ingredient, 4: other, 7: relation });
  const sold = (generic) => Object.assign(Array(20).fill(""), { 5: generic });
  const rows = [
    rx("SCD", "examplic acid 10 MG Oral Tablet"),
    rx("SCD", "samplate 10 MG Oral Tablet"),
    rx("SCD", "madeupate 10 MG Oral Tablet"),
    named("1", "IN", "examplate"),
    named("2", "IN", "samplate"),
    named("3", "IN", "madeupate"),
    named("11", "BN", "Exampra"),
    named("21", "PIN", "examplic acid"),
    named("22", "PIN", "samplic acid"),
    named("23", "PIN", "examplate sodium"),
    named("24", "PIN", "madeupimethate"),
  ];
  const relations = [
    related("1", "tradename_of", "11"),
    related("1", "form_of", "21"),
    related("1", "form_of", "23"),
    related("2", "form_of", "22"),
    related("3", "form_of", "24"),
  ];

  it("goes by the labels' name, its own beside its brands, unless labels say its own or no drug the other", () => {
    const labels = labelNames(rows, relations, [
      ...["Examplic acid", "Examplic acid", "Examplate sodium"].map(sold),
      ...["Samplate sodium", "Samplate sodium", "Samplic acid", "Madeupimethate"].map(sold),
    ]);
    expect(drugNamesFrom(rows, new Set(), relations, undefined, labels)).toEqual([
      "Examplic acid (Examplate, Exampra)",
      "Madeupate",
      "Samplate",
    ]);
  });
});

describe("how a medicine is sold, by the FDA's directory", () => {
  const product = (type, brand, generic, substances = generic, category = "NDA") => {
    const row = Array(20).fill("");
    [row[2], row[3], row[5], row[10], row[13]] = [type, brand, generic, category, substances];
    return row;
  };
  const [RX, OTC] = ["HUMAN PRESCRIPTION DRUG", "HUMAN OTC DRUG"];
  const saleOf = saleMarks([
    product(RX, "Exampra", "Examplol succinate"),
    ...Array.from({ length: 50 }, () => product(OTC, "Store Brand", "fictazine")),
    product(RX, "Fictazine", "Fictazine"),
    product(RX, "Duofict", "Samplide and Fictazine", "SAMPLIDE SODIUM; FICTAZINE"),
    product(OTC, "Madeupra", "madeupyl", "MADEUPYL", "UNAPPROVED HOMEOPATHIC"),
    product(OTC, "Examplotad", "Olosample"),
    product(RX, "Olosample hydrochloride", "Olosample hydrochloride"),
    product(OTC, "Laxample", "Magnesium citrate"),
    product(RX, "Dripample", "Magnesium chloride"),
    product(
      OTC,
      "Chewample",
      "Calcium carbonate and magnesium hydroxide",
      "CALCIUM CARBONATE; MAGNESIUM HYDROXIDE",
    ),
    product("VACCINE", "Vaxample", "vaccine"),
  ]);

  it.each([
    ["Exampra", "R"],
    ["Examplol", "R"],
    ["Fictazine", "rO"],
    ["Olosample", "RO"],
    // Another salt of a mineral is another substance.
    ["Magnesium chloride", "R"],
    ["Magnesium citrate", "O"],
    ["Calcium carbonate-magnesium hydroxide", "O"],
    ["Calcium citrate-magnesium hydroxide", ""],
    ["Fictazine-samplide", "R"],
    ["Madeupyl", ""],
    ["Vaxample", "R"],
  ])("%s is %s", (name, mark) => {
    expect(saleOf(name)).toBe(mark);
  });

  it("stands after a name, a brand's only where it isn't its generic's, a generic's with its brands'", () => {
    const named = (id, type, name) => Object.assign(rx(type, name), { 0: id });
    const brandOf = (part, brand) =>
      Object.assign(Array(16).fill(""), { 0: part, 4: brand, 7: "tradename_of" });
    const rows = [
      rx("SCD", "examplol 25 MG Oral Tablet"),
      rx("SCD", "samplide 5 MG Oral Tablet"),
      named("1", "IN", "examplol"),
      named("2", "IN", "samplide"),
      named("11", "BN", "Exampra"),
      named("12", "BN", "Examotc"),
      named("13", "BN", "Samplebrand"),
      named("14", "BN", "Lonebrand"),
    ];
    const relations = [brandOf("1", "11"), brandOf("1", "12"), brandOf("2", "13")];
    // The directory writes what is in the last three in words the list doesn't have.
    const sold = saleMarks([
      product(RX, "Exampra", "Examplol"),
      ...["Examotc", "Lonebrand"].map((brand) => product(OTC, brand, "madeupyl")),
      ...Array.from({ length: 50 }, () => product(OTC, "Samplebrand", "madeupyl")),
      product(RX, "Samplebrand", "madeupyl"),
    ]);
    expect(drugNamesFrom(rows, new Set(), relations, sold)).toEqual([
      "Examplol:RO (Examotc:O, Exampra:R)",
      "Lonebrand:O*",
      "Samplide:rO (Samplebrand)",
    ]);
  });
});

describe("the supplement names", () => {
  it.each([
    ["organic Turmeric (rhizome) powder", "botanical", "Turmeric"],
    ["Turmeric; Powder", "botanical", "Turmeric"],
    ["Freeze-Dried Acai extract", "botanical", "Acai"],
    ["Bacillus subtilis DE111", "bacteria", "Bacillus subtilis"],
    ["Coenzyme Q10", "non-nutrient/non-botanical", "Coenzyme Q10"],
    ["7-Madeup", "amino acid", "7-Madeup"],
    ["Whey Protein Isolate", "protein", "Whey Protein"],
    ["Protein", "protein", null],
    ["Proprietary Blend", "blend", null],
    ["Total Carbohydrates", "sugar", null],
    ["Calories", "other", null],
    ["from 250 mg of Magnesium Citrate", "mineral", null],
    ["BioPerine", "botanical", null],
    ["L. casei", "bacteria", null],
    ["Water", "other", null],
    ["Pepper", "botanical", null],
    ["Black Pepper", "botanical", "Black Pepper"],
    ["Beta 1;3-1;6 Glucans", "other", null],
    ["Lactobacillus", "bacteria", null],
    ["Lactobacillus Casei", "bacteria", "Lactobacillus Casei"],
    ["Gingko Biloba", "botanical", null],
    ["Quercetin Phytosome", "non-nutrient/non-botanical", null],
  ])("%s (%s) is %s", (printed, category, name) => {
    expect(plainName(printed, category)).toBe(name);
  });

  /** So many labels, each with this name. */
  const on = (labels, name, category = "botanical") =>
    Array.from({ length: labels }, (_, i) => [`${name}-${i}`, name, category]);
  const from = (...rows) => supplementNamesFrom(rows.flat(), { always: ["Kept always"], labelsMin: 3 });

  it("are those on enough labels, all forms and spellings together, written as Caretook does", () => {
    expect(
      from(
        on(2, "Milk Thistle"),
        on(1, "Milk-Thistle extract"),
        on(2, "Rarely Seen"),
        on(4, "L-Theanine"),
        on(3, "Vitamin D3", "vitamin"),
      ),
    ).toEqual(["Kept always", "L-Theanine", "Milk thistle", "Vitamin D3"]);
  });

  it("count a label once, however often it says the name", () => {
    expect(from(Array.from({ length: 5 }, () => ["1", "Ginger", "botanical"]))).toEqual(["Kept always"]);
  });

  it("hold a plant's part only where it is the commoner name", () => {
    expect(from(on(9, "Turmeric"), on(4, "Turmeric Root"), on(9, "Grape Seed"), on(4, "Grape"))).toEqual([
      "Grape",
      "Grape seed",
      "Kept always",
      "Turmeric",
    ]);
  });

  it("leave out a typo and the other number, never a vitamin's letter; an L- form is its bare name", () => {
    expect(
      from(
        on(40, "Phosphorus", "mineral"),
        on(3, "Phosphorous", "mineral"),
        on(9, "Carrot"),
        on(4, "Carrots"),
        on(9, "Elderberry"),
        on(4, "Elderberries"),
        on(40, "Vitamin A", "vitamin"),
        on(3, "Vitamin K", "vitamin"),
        on(40, "L-Leucine", "amino acid"),
        on(3, "Leucine", "amino acid"),
      ),
    ).toEqual(["Carrot", "Elderberry", "Kept always", "Leucine", "Phosphorus", "Vitamin A", "Vitamin K"]);
  });

  it("read a quoted cell with commas, quotes and line ends in it", () => {
    expect(csvRows('a,"b, ""c""\nd",e\r\nf,,g')).toEqual([
      ["a", 'b, "c"\nd', "e"],
      ["f", "", "g"],
    ]);
  });
});
