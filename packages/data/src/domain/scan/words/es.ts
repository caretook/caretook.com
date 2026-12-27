import type { ScanWords } from "./index";

/** The Spanish words a label is read by: the same named lists as every language (`ScanWords`). */
export const es: ScanWords = {
  // Directions: how they open, and what a dose says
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
  directionsHead: ["instrucciones", "indicaciones"],
  doseCounts: ["un", "una", "dos", "tres", "media"],
  useBy: ["antes"],
  clockSpans: ["horas?", "minutos?"],
  often: ["diari\\w*", "cada", "al dia"],

  // Another name beside the medicine's
  genericWord: ["gener[ií]co", "sustituye"],
  genericFor: ["de", "a"],
  compareTo: [],
  brand: ["marca"],
  nameWord: [],

  // Quantity
  quantity: ["cantidad", "cant"],
  quantityDone: [],
  quantityOfMore: [],
  countedAlone: [],
  shortCount: [],

  // The prescription's number
  prescription: ["receta"],
  numberWord: ["nro", "n[uú]mero"],
  numberAlone: [],

  // Refills
  refill: ["repeticiones", "resurtidos?", "rellenos"],
  refillSpelled: [],
  refillNot: ["antes", "hasta"],
  refillNone: ["ninguna", "ninguno"],
  refillLeft: [],
  refillAfterO: [],
  refillOf: [],
  refillNoneBefore: ["sin"],
  refillMore: [],
  fillWord: [],
  shortRefill: [],

  // Dates
  months: [],
  filled: ["fecha", "surtid[oa]", "despachad[oa]"],
  notFilled: ["desech\\w*", "vence\\w*", "caduc\\w*", "nacimiento", "antes", "hasta", "escrita"],
  dayFirst: [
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

  // Who prescribed it, who filled it
  prescriberWords: ["prescriptor"],
  shopWords: ["farmacia"],
  pharmacistWords: [],
  prescriberHead: ["prescriptor", "recetado\\s+por", "m[eé]dico"],
  doctorLetters: [],
  doctorTitle: ["dra"],
  credentials: [],
  prescriberShort: [],
  mailShop: [],
  shopThe: [],
  shopLoose: [],
  noOnes: [],
  house: [],
  sentence: ["su", "llame", "pregunte"],
  toReader: ["llame", "pregunte"],
  streets: ["calle", "avenida"],

  // Other fields, and a label's own words
  otherField: [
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
  hold: ["no (?:tome|use|administre|d[eé])"],
  holdDate: ["despu[eé]s"],
  doNot: [],
  rowWords:
    "dra cantidad cant receta repeticiones resurtido resurtidos rellenos fecha medico paciente marca indicaciones".split(
      " ",
    ),
  shortStarts: [],
  shortEnds: [],
  nameStop: ["cantidad", "receta", "fecha"],

  // Forms
  byMouth: ["boca"],
  filledCapsule: [],
  formLeads: ["oftalmica"],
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
    inhalacion: "inhaler",
    atomizador: "spray",
    gotas: "drops",
    crema: "cream",
    unguento: "ointment",
    pomada: "ointment",
    polvo: "powder",
  },

  // Directions: where they end, and what puts them in doubt
  way: ["por"],
  notWay: "por para con cada hasta y luego en al diario diariamente".split(" "),
  howMany: (
    "un una uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciseis veinte treinta " +
    "media medio cuarto cuarta tercio"
  ).split(" "),
  notOfDose: [
    "\\b(?:\\d+ (?:dias?|mes(?:es)?) de )?(?:suministro|abasto)\\b(?: (?:de|para) \\d+ (?:dias?|mes(?:es)?))?",
    "\\bagit(?:e|ar)(?: bien)?(?: antes de(?: cada)?(?: (?:usar\\w*|uso|tomar\\w*|dosis))?)?",
    "\\b(?:desech\\w+|use|usar)(?:se)? (?:antes|despues) del?\\b[:\\s]*\\d+ ?[/-] ?\\d.*",
    "\\bllam(?:e|ar)\\b.*|\\bsi tiene (?:alguna )?preguntas?\\b.*|\\babierto\\b.*|\\bhorario\\b.*",
    "\\bcada (?:[\\d.]+ ?)?(?:ml|tableta|capsula|pastilla|dosis|cucharadita) contiene\\b|\\bcada (?:frasco|caja|envase)\\b",
  ],
  whenWords: (
    "cada todos dia dias diario diarios diaria diarias diariamente vez veces hora horas minutos manana mananas tarde " +
    "tardes noche noches acostarse dormir semana semanas mes meses antes despues con sin durante hasta luego cuando si " +
    "necesario necesite lunes martes miercoles jueves viernes sabado sabados domingo domingos desayuno almuerzo cena"
  ).split(" "),
  needsMore:
    "veces luego si cuando un una el la los las al por cada con sin y o de del en para durante hasta antes segun".split(
      " ",
    ),
  carriesOn: ["durante", "hasta", "mientras"],
  reasonFor: ["para"],
  timeGrid: [],
  takesTime: [],
  rangeJoin: ["a"],
  midStart: ["luego", "despues"],
  countWords: "una uno dos tres cuatro cinco seis ocho doce varias".split(" "),
  spans: ["horas", "minutos", "dias", "semanas", "meses"],
  afterEvery: "dia noche manana tarde semana mes hora comida".split(" "),
  doseOf: ["tabletas?", "capsulas?", "pastillas?", "comprimidos?", "gotas?"],
  counted: ["tabletas?", "capsulas?", "pastillas?", "gotas?", "inhalaciones", "unidades"],
  joins: ["y", "o", "luego", "a"],
  joinOnlyFirst: ["a"],
  nearCounts: "des nos vos das uso usa uva ano".split(" "),
  timesAny: ["veces", "vez"],
  amPm: [],
  someSpans: ["los", "las", "todos"],
  times: ["veces"],
  every: ["cada"],
  everyBeforeRange: [],
  rangeWord: [],
  upTo: [],
  whenWord: ["diari\\w*", "cada", "veces", "necesari\\w*", "indicad\\w*", "todos"],
  timeOnce: ["vez"],
  perWord: ["al", "por"],
  dayWord: ["dia"],
  whenBefore: ["al", "la", "el", "por", "antes", "despues", "con"],
  dayPart: ["acostarse", "manana", "tarde", "noche", "desayuno", "almuerzo", "cena", "comidas?"],
  howLongBefore: ["por", "durante", "en"],
  article: [],
  howLongSpans: ["horas?", "minutos?", "dias?", "semanas?"],
  skinVerbs: ["aplique", "aplicar", "frote"],
  wholeShort: [],
  ordinals: [],
  limits: ["excepto", "salvo"],

  // The name, and what is no name
  describesWith: [],
  describes: ["redond[oa]", "blanc[oa]"],
  packageHolds: ["cada\\s+gramo\\s+contiene"],
  sterile: [],
  only: [],
  nameHead: ["medicamento"],

  // The plain words directions are made of, folded
  directions: (
    "todos " +
    "tome tomar use usar aplique aplicar inhale inhalar inyecte ponga coloque mastique disuelva trague beba " +
    "un una uno dos tres cuatro cinco seis ocho diez doce media medio tableta tabletas pastilla pastillas " +
    "capsula capsulas comprimido comprimidos gota gotas inhalacion inhalaciones parche parches dosis unidad " +
    "unidades cucharadita cucharada crema pomada por boca via oral la el los las al del de en con sin y o " +
    "cada dia dias diario diariamente diaria vez veces hora horas manana mananas tarde tardes noche noches " +
    "acostarse dormir antes despues durante hasta segun sea necesario necesite para dolor fiebre tos presion " +
    "comida comidas alimentos desayuno almuerzo cena agua vaso lleno ojo ojos oido oidos nariz piel area " +
    "afectada debajo lengua ambos izquierdo derecho semana semanas mes si " +
    // What holds a dose: "NO TOME SI EL PULSO ES MENOR DE 60"
    "pulso menor mayor es"
  ).split(" "),
};
