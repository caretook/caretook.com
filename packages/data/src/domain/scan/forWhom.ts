import { SPECIALTY_WORDS, SPECIALTY_WORDS_ES } from "../providers/specialtyWords";
import { foldSearchText } from "../search/search";
import { isConditionWord } from "./partWords";

// "For: High blood pressure" on a line of its own says what a medicine is for; "For: John Example" says whose the
// medicines under it are. No list of names is ever whole, so it is asked the other way round: the line is a
// reason, a time or a doctor's only where every word of it is known to be. Any other may be a person.

const known = new Set(
  // Small words, and how often, how long or when.
  (
    "a an and or of in on the to with at as if by up only both each other your my her his needed prn day days week weeks month months " +
    "daily weekly night nights nighttime morning evening bedtime once twice use long short term adults adult children " +
    "y o de del la el las los en con para por al si es necesario dia dias semana semanas mes meses noche noches " +
    "manana dormir uso adultos ninos " +
    // What hurts or is wrong.
    "pain ache headache migraine cramp spasm stiffness soreness swelling inflammation itch itching itchy rash hive " +
    "eczema acne burning tingling numbness tremor shaking weakness fatigue tiredness dizziness vertigo fever chill " +
    "cold flu cough congestion mucus phlegm sneezing sinus wheezing breath breathing shortness allergy hay nausea " +
    "vomiting upset indigestion heartburn reflux acid gas bloating constipation diarrhea ulcer irritable bowel ibs " +
    "infection infections uti bacterial viral fungal yeast virus shingle herpes hiv covid wound cut burn sore " +
    "sleep sleeping insomnia sleeplessness anxiety panic stress mood nerve nerves depression bipolar schizophrenia " +
    "psychosis agitation confusion memory adhd attention focus seizures appetite weight loss gain nutrition " +
    "deficiency supplement supplements vitamin vitamins calcium iron potassium magnesium hormone hormones menopause " +
    "contraception birth control urination urinary urine incontinence leakage overactive frequent retention erectile " +
    "dysfunction enlarged prostate bph clot clots clotting thinner prevention prevent preventive protection " +
    "treatment treat relief health healthy general maintenance support function wellness care lowering lower reduce " +
    "rate rhythm irregular beat heartbeat angina edema fluid water dry dryness runny stuffy watery red mild moderate " +
    "severe acute recurring seasonal occasional type stage chronic " +
    // Where.
    "head eye eyes ear ears nose mouth throat tooth teeth neck shoulder arm hand hands finger wrist back spine chest " +
    "stomach abdominal belly hip knee leg legs foot feet ankle toe joint joints muscle muscles bone bones skin scalp " +
    "nail nails body brain bladder kidneys bladder immune system artery arteries vein veins " +
    // In Spanish.
    "presion alta alto baja bajo arterial sangre azucar colesterol corazon insuficiencia cardiaca diabetes dolor " +
    "dolores cabeza espalda estomago articulaciones rodilla rodillas musculos huesos piel ojos oidos garganta pecho " +
    "piernas pies rinones higado pulmones prostata tiroides vejiga nervios fiebre tos gripe resfriado alergia " +
    "alergias comezon picazon nausea nauseas vomito vomitos diarrea estrenimiento acidez reflujo gases ulcera " +
    "infeccion infecciones ansiedad depresion insomnio sueno estres animo memoria convulsiones epilepsia temblor " +
    "mareo mareos hinchazon inflamacion artritis osteoporosis asma migrana gota anemia retencion liquidos liquido " +
    "coagulos circulacion salud prevencion suplemento vitaminas " +
    // A doctor's or a pharmacy's.
    "pharmacy pharmacist farmacia clinic clinica hospital office doctor doctora physician nurse provider"
  ).split(" "),
);
const SPECIALTIES = new Set([...SPECIALTY_WORDS, ...SPECIALTY_WORDS_ES].map((word) => foldSearchText(word)));

const isKnown = (word: string) =>
  /^\d+$/.test(word) ||
  isConditionWord(word) ||
  SPECIALTIES.has(word) ||
  [word, word.replace(/s$/, ""), word.replace(/es$/, "")].some((one) => known.has(one));

/** A doctor, by the title before or the letters after. */
const DOCTOR = /(?<![\p{L}])(?:dra?\.?\s+\p{L}|(?:m\.?d|d\.?o|np|pa-c|rph|pharmd|dds|dpm)\.?\s*$)/iu;

/** The words after "For:" or "Para:" on a line of its own, where they may say who. Null where they can't. */
export function maybeWhom(line: string): string[] | null {
  const said = /^\W*(?:for|para)\s*:\s*(.*)$/iu.exec(line)?.[1];
  if (said === undefined || DOCTOR.test(said)) return null;
  const words = foldSearchText(said).match(/[\p{L}\p{N}]+/gu) ?? [];
  return words.some((word) => !isKnown(word)) ? words : null;
}
