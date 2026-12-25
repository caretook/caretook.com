// The Spanish words a scan reads by: the same named lists as `en.ts` (`ScanWords`).

import type { ScanWords } from "./index";

export const es: ScanWords = {
  /** What directions open with. */
  verbs: [
    "tome",
    "tomar",
    "usar",
    "aplique",
    "aplicar",
    "inhalar",
    "inyecte",
    "ponga",
    "coloque",
    "mastique",
    "disuelva",
    "mezcle",
    "mezclar",
    "espolvoree",
    "roc[ií]e",
    "instile",
    "trague",
    "beba",
    "frote",
  ],
  /** A heading before directions ("SIG:"). */
  directionsHead: ["instrucciones", "indicaciones"],
  /** A dose said in a word. */
  counts: ["un", "una", "dos", "tres", "media"],
  /** After a verb, with a number: a date or a wait, no dose ("USE BY 12/2027"). */
  useBy: ["antes"],
  /** A span of the clock: a number before one is no dose. */
  clock: ["horas?", "minutos?"],
  /** How often, in a word. */
  often: ["diari\\w*", "cada", "al dia"],
  /** "Generic for" another name. */
  genericWord: ["gener[ií]co", "sustituye"],
  /** The word after it. */
  genericFor: ["de", "a"],
  /** "Compare to" a brand. */
  compareTo: [],
  /** "Brand:" another name. */
  brand: ["marca"],
  /** The word that may follow it ("brand name"). */
  brandName: [],
  /** How many were filled. */
  quantity: ["cantidad", "cant"],
  /** A word that may follow it ("qty dispensed"). */
  quantityDone: [],
  /** The prescription number's word. */
  rx: ["receta"],
  /** "Number", after it. */
  numberWord: ["nro", "n[uú]mero"],
  /** Refills. */
  refill: ["repeticiones", "resurtidos?", "rellenos"],
  /** Between the refill word and a number that is no count ("refill by 1/2"). */
  refillNot: ["antes", "hasta"],
  /** No refills, in a word, after the refill word. */
  refillNone: ["ninguna", "ninguno"],
  /** A printed 0 read as the letter O, after the refill word. */
  refillLetterO: [],
  /** After a count that is one of several ("1 of 3"). */
  refillOf: [],
  /** No refills, in a word, before the refill word. */
  refillNoneBefore: ["sin"],
  /** A printed 0 read as the letter O, before the refill word. */
  refillLetterOBefore: [],
  /** "2 more refills". */
  refillMore: [],
  /** A month's first letters, in the year's order. */
  months: [],
  /** The day it was filled. */
  filled: ["fecha", "surtid[oa]", "despachad[oa]"],
  /** A date of something else. */
  notFilled: ["desech\\w*", "vence\\w*", "caduc\\w*", "nacimiento", "antes", "hasta", "escrita"],
  /** Who prescribed it, whole words: a misreading near one still names them. */
  prescriberWords: ["prescriptor"],
  /** Who filled it, likewise. */
  pharmacyWords: ["farmacia"],
  /** What a prescriber's line opens with. */
  prescriberHead: ["prescriptor", "recetado\\s+por", "m[eé]dico"],
  /** A doctor's title before a name. */
  doctorTitle: ["dra"],
  /** A pharmacy's name holds one. */
  pharmacy: ["farmacia"],
  /** Words of a sentence, so the line is no name. */
  sentence: ["su", "llame", "pregunte"],
  /** What else a label says: directions stop at it. */
  otherLine: [
    "dra",
    "cantidad",
    "receta",
    "repeticiones",
    "resurtidos?",
    "fecha",
    "m[eé]dico",
    "paciente",
    "precauci[oó]n",
    "puede causar",
    "no tome",
  ],
  /** A dose held ("DO NOT TAKE IF…"): the directions' own. */
  hold: ["no (?:tome|use|administre|d[eé])"],
  /** After a hold: a discard date, another field's. */
  holdDate: ["despu[eé]s"],
  /** A word a label's row starts or ends with, whole. */
  rowWords: [
    "dra",
    "cantidad",
    "cant",
    "receta",
    "repeticiones",
    "resurtido",
    "resurtidos",
    "rellenos",
    "fecha",
    "medico",
    "paciente",
    "marca",
    "indicaciones",
  ],
  /** Between a range's two numbers. */
  rangeJoin: ["a"],
  /** Directions that begin in their middle. */
  midStart: ["luego", "despues"],
  /** Directions that end here need another word. */
  needsMore: [
    "veces",
    "luego",
    "si",
    "cuando",
    "un",
    "una",
    "el",
    "la",
    "los",
    "las",
    "al",
    "por",
    "cada",
    "con",
    "sin",
    "y",
    "o",
    "de",
    "del",
    "en",
    "para",
    "durante",
    "hasta",
    "antes",
    "segun",
  ],
  /** What a dose is counted in. */
  doseOf: ["tabletas?", "capsulas?", "pastillas?", "comprimidos?", "gotas?"],
  /** Words that count. */
  wordCounts: ["una", "uno", "dos", "tres", "cuatro", "cinco", "seis", "ocho", "doce", "varias"],
  /** Spans of time, counted. */
  spans: ["horas", "minutos", "dias", "semanas", "meses"],
  /** What may follow "every" with no number. */
  every: ["dia", "noche", "manana", "tarde", "semana", "mes", "hora", "comida"],
  /** What is counted out. */
  counted: ["tabletas?", "capsulas?", "pastillas?", "gotas?", "inhalaciones", "unidades"],
  /** A joining word before a count. */
  joins: ["y", "o", "luego", "a"],
  /** A joining word that is also a plain one. */
  bareJoin: ["a"],
  /** A word that counts roughly, before a span. */
  some: ["los", "las", "todos"],
  /** "Times". */
  timesWord: ["veces"],
  /** "Every". */
  everyWord: ["cada"],
  /** "Every", before a range that lost an end. */
  rangeAfterEvery: [],
  /** A range's joining word. */
  rangeWord: [],
  /** How often, or when. */
  whenWord: ["diari\\w*", "cada", "veces", "necesari\\w*", "indicad\\w*"],
  /** The word a time of day follows. */
  whenBefore: ["al", "la", "el", "por", "antes", "despues", "con"],
  /** A time of day, or a meal. */
  dayPart: ["acostarse", "manana", "tarde", "noche", "desayuno", "almuerzo", "cena", "comidas?"],
  /** A word only a label in this language prints. */
  onlyHere: [
    "fecha",
    "surtid[oa]",
    "tome",
    "tomar",
    "cantidad",
    "receta",
    "tabletas?",
    "c[aá]psulas?",
    "resurtidos?",
  ],
  /** Another field's word: a name ends before it. */
  nameStop: ["cantidad", "receta", "fecha"],
  /** The plain words directions are made of, folded. */
  directions: [
    "tome",
    "tomar",
    "use",
    "usar",
    "aplique",
    "aplicar",
    "inhale",
    "inhalar",
    "inyecte",
    "ponga",
    "coloque",
    "mastique",
    "disuelva",
    "trague",
    "beba",
    "un",
    "una",
    "uno",
    "dos",
    "tres",
    "cuatro",
    "cinco",
    "seis",
    "ocho",
    "diez",
    "doce",
    "media",
    "medio",
    "tableta",
    "tabletas",
    "pastilla",
    "pastillas",
    "capsula",
    "capsulas",
    "comprimido",
    "comprimidos",
    "gota",
    "gotas",
    "inhalacion",
    "inhalaciones",
    "parche",
    "parches",
    "dosis",
    "unidad",
    "unidades",
    "cucharadita",
    "cucharada",
    "crema",
    "pomada",
    "por",
    "boca",
    "via",
    "oral",
    "la",
    "el",
    "los",
    "las",
    "al",
    "del",
    "de",
    "en",
    "con",
    "sin",
    "y",
    "o",
    "cada",
    "dia",
    "dias",
    "diario",
    "diariamente",
    "diaria",
    "vez",
    "veces",
    "hora",
    "horas",
    "manana",
    "mananas",
    "tarde",
    "tardes",
    "noche",
    "noches",
    "acostarse",
    "dormir",
    "antes",
    "despues",
    "durante",
    "hasta",
    "segun",
    "sea",
    "necesario",
    "necesite",
    "para",
    "dolor",
    "fiebre",
    "tos",
    "presion",
    "comida",
    "comidas",
    "alimentos",
    "desayuno",
    "almuerzo",
    "cena",
    "agua",
    "vaso",
    "lleno",
    "ojo",
    "ojos",
    "oido",
    "oidos",
    "nariz",
    "piel",
    "area",
    "afectada",
    "debajo",
    "lengua",
    "ambos",
    "izquierdo",
    "derecho",
    "semana",
    "semanas",
    "mes",
    "si",
    "pulso",
    "menor",
    "mayor",
    "es",
  ],
  /** The form a printed word says, where the shared list (`FORM_WORDS`) has no word for it. */
  forms: {
    tableta: "tablet",
    tabletas: "tablet",
    pastilla: "tablet",
    pastillas: "tablet",
    comprimido: "tablet",
    comprimidos: "tablet",
    capsula: "capsule",
    capsulas: "capsule",
    jarabe: "liquid",
    solucion: "liquid",
    inyeccion: "injection",
    parche: "patch",
    parches: "patch",
    inhalador: "inhaler",
    gotas: "drops",
    crema: "cream",
    pomada: "cream",
  },
};
