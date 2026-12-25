/**
 * The plain words directions are made of, English and Spanish, folded. A line
 * where most words aren't among them isn't directions: a name, an address, a
 * garbled line.
 */
export const DIRECTIONS_WORDS: ReadonlySet<string> = new Set(
  // How much, of what
  (
    "plenty todos a an one two three four five six seven eight nine ten twelve half whole months tablet tablets tab tabs pill pills capsule " +
    "capsules cap caps puff puffs drop drops spray sprays patch patches dose doses unit units ml mls mg mcg " +
    "teaspoon teaspoonful teaspoons teaspoonfuls tablespoon tablespoonful tablespoons cream ointment gel lotion " +
    "liquid solution suspension inhaler inhalation injection suppository lozenge packet scoop amount thin layer " +
    "small full glass water juice milk vial pen " +
    // What to do
    "take use apply inhale inject give place instill chew crush dissolve insert spray swish swallow mix drink put rub " +
    "shake rinse repeat stop start keep remove wear change wash avoid do not may call taking talking stopping " +
    "course complete completed finish " +
    // Where and how
    "by mouth orally under tongue skin into in on to the affected area areas eye eyes ear ears nose nostril " +
    "nostrils each both left right side arm leg back lungs vein muscle rectally vaginally topically " +
    "subcutaneously upper lower thigh abdomen stomach scalp face feet " +
    // When
    "once twice time times daily day days every everyday everynight other morning mornings noon afternoon evening evenings night " +
    "nightly bedtime hour hours hrs minute minutes week weeks weekly month monthly before after with without " +
    "between during at for until then now while when if as needed more than no most maximum max up least first " +
    "second next last same same about am pm per monday tuesday wednesday thursday friday saturday sunday " +
    "food meal meals breakfast lunch dinner supper snack empty eating sleep " +
    // What for
    "pain scale mild moderate severe fever nausea vomiting cough wheezing shortness of breath blood pressure sugar " +
    "cholesterol heart anxiety allergies allergy itching rash swelling infection inflammation constipation " +
    "diarrhea dizziness headache spasms cramps sleep thyroid acid reflux diabetes depression seizures nerve " +
    "relief symptoms gone finished all is are and or this that it your you from directed instructed doctor's " +
    // Spanish
    "tome tomar use usar aplique aplicar inhale inhalar inyecte ponga coloque mastique disuelva trague beba " +
    "un una uno dos tres cuatro cinco seis ocho diez doce media medio tableta tabletas pastilla pastillas " +
    "capsula capsulas comprimido comprimidos gota gotas inhalacion inhalaciones parche parches dosis unidad " +
    "unidades cucharadita cucharada crema pomada por boca via oral la el los las al del de en con sin y o " +
    "cada dia dias diario diariamente diaria vez veces hora horas manana mananas tarde tardes noche noches " +
    "acostarse dormir antes despues durante hasta segun sea necesario necesite para dolor fiebre tos presion " +
    "comida comidas alimentos desayuno almuerzo cena agua vaso lleno ojo ojos oido oidos nariz piel area " +
    "afectada debajo lengua ambos izquierdo derecho semana semanas mes si " +
    // What holds a dose: "HOLD IF PULSE IS BELOW 60", "NO TOME SI EL PULSO ES MENOR DE 60"
    "hold pulse rate below above over systolic bp unless pulso menor mayor es"
  ).split(" "),
);

const HANDLED = "crush|chew|split|break|open|cut|triturar|masticar|partir|romper|abrir|cortar";
/**
 * How a tablet is not to be handled, or that it is swallowed whole, as a pattern's source ("do not crush or
 * chew", "Never crush", "No triturar", "swallow whole"). The one place for these words: such a caution is no
 * word of how often, so a list's line of it ends the directions and the proposed time reads past it.
 */
export const HANDLING_CAUTION = `(?:do not|don['’]?t|never|no)\\s+(?:${HANDLED})(?:\\s+(?:or|o|ni)\\s+(?:${HANDLED}))?|swallow whole|tragar? enter[ao]s?`;
