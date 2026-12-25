import { foldHead } from "./pageColumns";

// The tests the app knows by name: a closed list of its own, in English and Spanish, with the abbreviations
// labs print. It proves no name: a rare test this list has never heard of is a test all the same. It settles
// only which of two lines is the test where both could be (a title over a person's name), and a name it
// doesn't hold, with such a line beside it, is for a look. Words only, no rule: folded as `foldHead` folds,
// lower case, no accents, marks made spaces.

/** A word that names a test, whole: English. */
const ENGLISH_WORDS = [
  "h[ae]?moglobin|hb|hgb|hba1c|a1c|glycoh[ae]?moglobin|h[ae]?matocrit|hct|platelets?|plt|leu[ck]ocytes?|wbc|rbc|erythrocytes?",
  "neutrophils?|lymphocytes?|monocytes?|eosinophils?|basophils?|reticulocytes?|granulocytes?|bands?|blasts?|segs?|mcv|mch|mchc|rdw|mpv|esr|sedimentation",
  "glucose|fructosamine|sodium|potassium|chloride|bicarbonate|co2|hco3|calcium|magnesium|phosphorus|phosphate|iron|ferritin|transferrin|tibc|uibc|zinc|copper|selenium|lithium|lead",
  "creatinine|urea|bun|urate|egfr|gfr|cystatin|albumin|globulin|proteins?|prealbumin|microalbumin|bilirubin|alt|ast|alp|ggt|gpt|got|sgpt|sgot|ldh|cpk|ck|amylase|lipase|phosphatase|transaminases?|ammonia|lactate|osmolality",
  "cholesterol|hdl|ldl|vldl|triglycerides?|lipoprotein|apolipoprotein",
  "tsh|t3|t4|ft3|ft4|thyroxine|thyrotropin|thyroglobulin|testosterone|estradiol|oestradiol|progesterone|cortisol|prolactin|insulin|fsh|lh|pth|hcg|dheas?|acth|aldosterone|renin|vitamin|folate|b12|cobalamin|homocysteine",
  "crp|hscrp|procalcitonin|fibrinogen|dimer|ddimer|troponin|bnp|probnp|myoglobin|inr|pt|ptt|aptt|prothrombin",
  "ph|ketones?|nitrites?|urobilinogen|color|colour|appearance|clarity|turbidity|bacteria|crystals|casts|yeast|mucus|culture|sediment",
  "psa|cea|afp|iga|igg|igm|ige|ana|hiv|hbsag|hcv|hbv|c3|c4|po2|pco2|pao2|paco2|so2|sao2|haptoglobin|ceruloplasmin|digoxin",
];
/** The same: Spanish. */
const SPANISH_WORDS = [
  "hemoglobina|hematocrito|hto|plaquetas?|leucocitos?|eritrocitos?|hematies|neutrofilos?|linfocitos?|monocitos?|eosinofilos?|basofilos?|reticulocitos?|granulocitos?|vcm|hcm|chcm|vpm|ade|vsg|sedimentacion|eritrosedimentacion",
  "glucosa|glucemia|glicemia|fructosamina|sodio|potasio|cloro|cloruros?|bicarbonato|calcio|magnesio|fosforo|fosfato|hierro|ferritina|transferrina|cobre|selenio|litio|plomo",
  "creatinina|urea|uricemia|tfg|tfge|cistatina|albumina|globulina|proteinas?|prealbumina|microalbumina|bilirrubina|tgo|tgp|dhl|amilasa|lipasa|fosfatasa|transaminasas?|amonio|amoniaco|lactato|osmolalidad|osmolaridad",
  "colesterol|trigliceridos?|lipoproteina|apolipoproteina|tiroxina|tirotropina|tiroglobulina|testosterona|progesterona|prolactina|insulina|aldosterona|renina|vitamina|folato|cobalamina|homocisteina",
  "pcr|procalcitonina|fibrinogeno|dimero|troponina|mioglobina|tp|ttpa|protrombina|cetonas?|nitritos?|urobilinogeno|aspecto|cultivo|urocultivo|sedimento|vih|haptoglobina|ceruloplasmina|digoxina",
];

/** A name of several words where one alone says too little, or a letter or a number is the name's own. */
const ENGLISH_PHRASES = [
  "vitamin (?:a|b ?(?:1|2|3|5|6|9|12)|c|d ?[23]?|e|k)(?: \\d+ oh)?|\\d+ (?:oh|hydroxy\\w*)(?: vitamin d ?[23]?)?",
  "ca ?(?:19 9|15 3|125|27 29|72 4)|hepatitis [abc]|h[ae]?moglobin (?:a1c|a2|a|f|s)|apo(?:lipoprotein)? ?(?:a1|a|b)|lipoprotein a|lp a|factor \\w{1,4}|protein [cs]",
  "(?:uric|folic|lactic|valproic) acid|specific gravity|anion gap|base excess|(?:white|red) (?:blood )?cells?(?: count)?|blood",
  "(?:thyroid|follicle) stimulating hormone|luteinizing hormone|parathyroid hormone|growth hormone|carbon dioxide|mean (?:cell|corpuscular) (?:volume|h[ae]?moglobin(?: concentration)?)|red cell distribution width|mean platelet volume",
  "c reactive|d dimer|gamma gt|gamma glutamyl\\w*|omega [36]|beta 2 microglobulin|alpha 1 antitrypsin",
];
const SPANISH_PHRASES = [
  "vitamina (?:a|b ?(?:1|2|3|5|6|9|12)|c|d ?[23]?|e|k)(?: \\d+ oh)?|\\d+ hidroxi\\w*(?: vitamina d ?[23]?)?|hepatitis [abc]|hemoglobina (?:a1c|a2|a|f|s|glicosilada|glicada)|apolipoproteina (?:a1|a|b)|lipoproteina a|proteina [cs]",
  "acido (?:urico|folico|lactico|valproico)|gravedad especifica|densidad|globulos (?:blancos|rojos)|sangre|dioxido de carbono|c reactiva|d dimero|alfa 1 antitripsina",
];

const PHRASE = new RegExp(`\\b(?:${[...ENGLISH_PHRASES, ...SPANISH_PHRASES].join("|")})\\b`, "g");
const WORD = new RegExp(`^(?:${[...ENGLISH_WORDS, ...SPANISH_WORDS].join("|")})$`);

/**
 * A name the app knows as a test's: it holds a test's word or phrase, and nothing beside it but whole words (a
 * lone letter or a number of one or two digits left over is no word: "Creatinine 1", "TSH a").
 */
export function isKnownTest(name: string): boolean {
  let phrased = false;
  const rest = foldHead(name).replace(PHRASE, () => {
    phrased = true;
    return " ";
  });
  const words = rest.split(" ").filter(Boolean);
  if (words.some((word) => /^(?:\p{L}|\d{1,2})$/u.test(word))) return false;
  return phrased || words.some((word) => WORD.test(word));
}

/** A word a test's name holds beside the test's own: what kind, of what, how measured. Never a test alone. */
const PARTS = new RegExp(
  `^(?:${[
    "antibod(?:y|ies)|antigens?|surface|core|total|free|direct|indirect|conjugated|unconjugated|serum|plasma|urine|urinary|stool|fecal|whole|venous|arterial|capillary",
    "ratio|index|count|level|levels|fasting|random|calculated|estimated|corrected|absolute|percent|percentage|hormone|binding|capacity|saturation|screen|quantitative|qualitative|quant|qual|panel|profile|reflex|ultrasensitive|sensitive|high|sensitivity",
    "acid|acids|cells?|binding|globulin|stimulating|reactive|specific|non|and|with|by|of|to|per|rate|time|volume|mean|average|a|b|c|d|e|k|i|ii|iii",
  ].join("|")})$`,
);

/** A word that only joins a name's words, or a letter or a numeral that numbers it. */
const JOINS = /^(?:non|and|with|by|of|to|per|y|de|del|en|por|[a-z]|i{2,3}|iv)$/;

/** Whether a line holds any word a listed test's name holds: a test's own word, or one that goes with it. */
export function holdsTestWord(text: string): boolean {
  const said = foldHead(text);
  PHRASE.lastIndex = 0;
  return PHRASE.test(said) || said.split(" ").some((word) => WORD.test(word) || PARTS.test(word));
}

/** Whether a name is a known test's with nothing in it but words a test's name holds, and numbers. */
export function isWhollyTest(name: string): boolean {
  if (!isKnownTest(name)) return false;
  const rest = foldHead(name).replace(PHRASE, " ");
  return rest
    .split(" ")
    .filter(Boolean)
    .every((word) => WORD.test(word) || PARTS.test(word) || JOINS.test(word) || /^\d+$/.test(word));
}
