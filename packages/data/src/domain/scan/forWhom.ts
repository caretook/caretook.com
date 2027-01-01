import { SPECIALTY_WORDS, SPECIALTY_WORDS_ES } from "../providers/specialtyWords";
import { foldSearchText } from "../search/search";
import { isConditionWord } from "./partWords";

// "For: High blood pressure" on a line of its own says what a medicine is for; "For: John Example" says whose the
// medicines under it are. No list of names is ever whole, so it is asked the other way round: the line is a
// reason, a time or a doctor's only where every word of it written large is known to be, and some word is. Any other may be a person.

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
    "travel sibo djd ddd add leiden head eye eyes ear ears nose mouth throat tooth teeth neck shoulder arm hand hands finger wrist back spine chest " +
    "stomach abdominal belly hip knee leg legs foot feet ankle toe joint joints muscle muscles bone bones skin scalp " +
    "nail nails body brain bladder kidneys bladder immune system artery arteries vein veins " +
    // More of what a medicine is for.
    "bp htn hld lipid lipids triglyceride fib dvt pe pulmonary embolism pad tia poor circulation " +
    "palpitation arrhythmia tachycardia fast slow racing rescue cardiac cardiovascular cardiomyopathy " +
    "valve stent pacemaker bypass blockage blocked murmur aortic stenosis carotid ventricular diastolic " +
    "varicose dm dm2 t2dm a1c diabetic insulin resistance hypoglycemia hyperglycemia underactive " +
    "hypothyroid goiter replacement therapy hrt estrogen testosterone adrenal insufficiency stool softener " +
    "laxative hard loose movement regular regularity fiber hemorrhoid crohn colitis ulcerative " +
    "diverticulitis celiac gastritis gastroparesis gastroesophageal esophagitis esophagus hiatal hernia " +
    "pylori gallstone gallbladder pancreas pancreatitis digestion digestive gut probiotic lining protect " +
    "motion sickness neuropathic sciatica fibromyalgia ra oa breakthrough relaxer relaxant reliever killer " +
    "spasticity restless syndrome rls cluster tension disc spinal degenerative pinched fracture broken " +
    "sprain strain injury tendonitis bursitis carpal tunnel plantar fasciitis rotator cuff period " +
    "menstrual cramping op surgical surgery before after procedure incision work allergic rhinitis " +
    "sinusitis nasal post drip pollen reaction anaphylaxis bee sting insect bite emergency sob inhaler " +
    "nebulizer oxygen airway bronchospasm croup obstructive fibrosis tb trouble difficulty aid snoring " +
    "daytime sleepiness narcolepsy nightmare major depressive disorder mdd gad ptsd ocd generalized " +
    "stabilizer swing social nervousness restlessness irritability behavior aggression hallucination " +
    "delusion mania mental concentration cognitive cognition impairment autism tic tardive dyskinesia " +
    "essential balance ringing tinnitus dizzy fainting multiple sclerosis ms lupus autoimmune myasthenia " +
    "gravis trigeminal neuralgia sarcoidosis vasculitis polymyalgia pmr psoriatic ankylosing spondylitis " +
    "pill diuretic puffiness buildup renal stone dialysis transplant rejection anti organ uric phosphorus " +
    "hyperkalemia hyponatremia sodium electrolyte oab ed tract urgency frequency flow stream nocturia " +
    "prostatitis interstitial cystitis hot flash heavy pms pmdd pcos endometriosis fibroid vaginal " +
    "pregnancy prenatal fertility libido sexual density c b12 folate folic zinc omega fish oil dietary " +
    "multivitamin metabolism energy immunity breast colon ovarian leukemia lymphoma myeloma tumor melanoma " +
    "chemo chemotherapy radiation neutropenia hepatitis b cirrhosis fatty encephalopathy ascites thrush " +
    "wax gum gingivitis cavity chapped lip strep cellulitis abscess boil mrsa staph sepsis respiratory " +
    "upper uri rsv lyme malaria parasite worm lice scabies toenail fungus athlete jock ringworm dermatitis " +
    "rosacea dandruff hair wart lesion keratosis blister bruising sunburn lymphedema diaper steroid " +
    "antibiotic vaccine excessive sweating drooling secretion hiccup smoking cessation quit stop tobacco " +
    "nicotine craving alcohol opioid dependence addiction withdrawal overdose management diet malnutrition " +
    "dehydration hydration discomfort comfort palliative symptom bleeding nosebleed thin thinning elevated " +
    "raise mixed unspecified without complication help history risk side effect over scale one ten started " +
    "same new prescription directed meal bed home oral topical external ophthalmic inhalation supply " +
    "refill qty right unknown see note more information question appointment call flare attack episode " +
    // In Spanish.
    "presion alta alto baja bajo arterial sangre azucar colesterol corazon insuficiencia cardiaca diabetes dolor " +
    "dolores cabeza espalda estomago articulaciones rodilla rodillas musculos huesos piel ojos oidos garganta pecho " +
    "piernas pies rinones higado pulmones prostata tiroides vejiga nervios fiebre tos gripe resfriado alergia " +
    "alergias comezon picazon nausea nauseas vomito vomitos diarrea estrenimiento acidez reflujo gases ulcera " +
    "infeccion infecciones ansiedad depresion insomnio sueno estres animo memoria convulsiones epilepsia temblor " +
    "mareo mareos hinchazon inflamacion artritis osteoporosis asma migrana gota anemia retencion liquidos liquido " +
    "coagulos circulacion salud prevencion suplemento vitaminas " +
    "hipertension trigliceridos tipo fibrilacion auricular palpitaciones arritmia latidos ritmo cardiaco " +
    "sanguinea ataque ataques derrame derrames cerebral anticoagulante adelgazar hipotiroidismo estomacal " +
    "gastrico protector proteger acido agruras ardor malestar revuelto irritado colicos hemorroides heces " +
    "ablandar laxante evacuar ir bano cronico leve moderado fuerte intenso severo muscular musculares " +
    "lumbar articular cintura cuello muelas oido espasmos calambres relajante neuropatia neuropatico " +
    "ciatica fibromialgia reumatoide reumatismo artrosis esclerosis hormigueo adormecimiento inquietas " +
    "rigidez estacionales temporada reaccion alergica emergencia ronchas sarpullido erupcion caspa epoc " +
    "enfisema bronquitis neumonia pulmon respirar mejor falta aire flema moqueo nariz tapada demencia " +
    "trastorno panico esquizofrenia atencion estado problemas perdida cansancio energia apetito peso " +
    "obesidad sobrepeso diuretico enfermedad trasplante orina orinar urinaria urinarios frecuente " +
    "incontinencia hiperactiva agrandada disfuncion impotencia menopausia sofocos bochornos calores " +
    "hormonas menstruales embarazo anticonceptivo planificacion familiar vitamina hierro calcio graso " +
    "quimioterapia culebrilla hongos candidiasis herida heridas quemaduras cabello vista cataratas secos " +
    "seca boca sed resequedad sistema inmune defensas fortalecer bajar reducir controlar prevenir evitar " +
    "tratar aliviar dejar fumar tomar despues diario externo mayores " +
    // A doctor's or a pharmacy's.
    "pharmacy pharmacist farmacia clinic clinica hospital office doctor doctora physician nurse provider"
  ).split(" "),
);
const SPECIALTIES = new Set([...SPECIALTY_WORDS, ...SPECIALTY_WORDS_ES].map((word) => foldSearchText(word)));

const isKnown = (word: string) =>
  /^\d+$/.test(word) ||
  isConditionWord(word) ||
  SPECIALTIES.has(word) ||
  // A code a clinic writes a condition by: "I10", "E11.9".
  /^[a-z]\d{2}[a-z\d]*$/.test(word) ||
  [word, word.replace(/s$/, ""), word.replace(/es$/, ""), word.replace(/ies$/, "y")].some((one) =>
    known.has(one),
  );

/** Whether a folded word is one a reason, a time or a doctor's line is made of. */
export const isReasonWord = isKnown;

/** A doctor, by the title before or the letters after. */
const DOCTOR = /(?<![\p{L}])(?:dra?\.?\s+\p{L}|(?:m\.?d|d\.?o|np|pa-c|rph|pharmd|dds|dpm)\.?\s*$)/iu;

/** A condition named for a doctor: the same word alone may be a person's. */
const EPONYM =
  /(?<![\p{L}])(?:lewy|graves|barrett|raynaud|parkinson|alzheimer|tourette|huntington|hodgkin|bell|meniere|hashimoto|addison|cushing|sjogren|sjögren|ménière)(?:['’]s(?![\p{L}])|(?:['’]?s)?(?=\s+(?:disease|syndrome|esophagus|phenomenon|palsy|lymphoma|thyroiditis|body)(?![\p{L}])))/giu;

const TITLE = /^\W*(?:mr|mrs|ms|miss|sr|sra|srta|do[nñ]a?)(?![\p{L}])\.?\s+\p{L}/iu;

/** The words after "For:" or "Para:" on a line of its own, where they may say who. Null where they can't. */
export function maybeWhom(line: string): string[] | null {
  const said = /^\W*(?:for|para)\s*:\s*(.*)$/iu.exec(line)?.[1];
  if (said === undefined || DOCTOR.test(said)) return null;
  const words = foldSearchText(said).match(/[\p{L}\p{N}]+/gu) ?? [];
  // Alone it is a name as well as "pains" ("Para: Dolores").
  if (words.length === 1 && words[0] === "dolores") return words;
  // Initials, but for a condition's ("B.P."), and the names that are words of a reason in other letters ("ED").
  const initials = /^(?:\p{L}\.\s*){2,3}$/u.test(said) && !isKnown(words.join(""));
  // "Al" is a word only in Spanish; "ED" alone in capitals is the condition.
  const isShort =
    (/(?<![\p{L}])al(?![\p{L}])/iu.test(said) && /^\W*for/i.test(line)) ||
    /(?<![\p{L}])(?:Ed|ed)(?![\p{L}])/u.test(said);
  if (initials || isShort) return words;
  // A name is written large, stands after a title, or alone ("for: walter"). An unknown word in small letters
  // among known ones ("high triglycerides") is a reason this list lacks.
  const all = said.replace(EPONYM, " ").match(/[\p{L}\p{N}]+/gu) ?? [];
  const unknown = all.filter((word) => /^\p{L}{2}/u.test(word) && !isKnown(foldSearchText(word)));
  const isWho =
    TITLE.test(said) ||
    unknown.some((word) => /^\p{Lu}/u.test(word)) ||
    (unknown.length > 0 && unknown.length === all.length);
  return isWho ? words : null;
}
