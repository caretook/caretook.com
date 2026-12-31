import type { easyEntry, EasyEntryWay } from "./easyEntry";

/**
 * The ways to put something in, in Spanish (`easyEntry.ts` says where they
 * show). The user has not read these yet. "Say it" differs on purpose: Jot
 * reads English, so here it saves what was said as one note.
 */
export const easyEntryEs: typeof easyEntry = {
  heading: "Registro fácil",
  lead: "Te presentamos a Jot. Completa los datos, y tú los revisas antes de guardar.",
};

/** It says nothing of listening: in Spanish Jot has no microphone. */
export const easyEntryAppLineEs = "Tómale una foto y Jot la lee.";

export const easyEntryWaysEs: EasyEntryWay[] = [
  {
    id: "jot",
    // Its address since before the other ways joined it.
    sectionId: "quick-entry",
    label: "Dilo",
    heading: "Solo di lo que pasó",
    text: "Dilo o escríbelo, todo de una vez. Jot lo guarda como una nota.",
    image: {
      name: "easy-jot",
      alt: "Una línea escrita sobre una presión arterial de 128/76 y una caminata hasta el buzón, y debajo la cronología de Grandma Edie con la nota en que se convirtió.",
    },
  },
  {
    id: "reading",
    label: "Mediciones",
    heading: "Los números, sin anotarlos",
    text: "Toma una foto rápida del termómetro, el tensiómetro y el oxímetro de pulso. Jot anota todos los números por ti.",
    image: {
      name: "easy-reading",
      alt: "La pantalla de un tensiómetro con 128, 76 y un pulso de 68, y debajo los números ya escritos, listos para revisar.",
    },
  },
  {
    id: "pill-bottle",
    label: "Frascos",
    heading: "Agrega un medicamento o registra una dosis desde la etiqueta",
    text: "Apunta la cámara a la etiqueta. Jot agrega un medicamento nuevo o registra una dosis de uno que ya llevas.",
    image: {
      name: "easy-bottle",
      alt: "Una etiqueta de farmacia de omeprazol de 20 mg, y debajo el nombre, la concentración y la farmacia ya escritos, listos para revisar.",
    },
  },
  {
    id: "list",
    label: "Listas",
    heading: "Una lista completa de una vez",
    text: "Toma una foto de una lista de medicamentos o de una hoja con números de contacto, o agrega el PDF. Jot los anota todos.",
    image: {
      name: "easy-list",
      alt: "Una lista impresa de tres medicamentos, y debajo los mismos tres entre los medicamentos de Grandma Edie, cada uno con su concentración.",
    },
  },
  {
    id: "lab-report",
    label: "Documentos",
    heading: "Documentos sin volver a escribirlos",
    text: "Agrega el PDF de un documento médico o de un informe de laboratorio. Jot escribe un resumen, extrae lo que puede y permite buscarlo después.",
    image: {
      name: "easy-paper",
      alt: "Un resumen impreso de una visita de fisioterapia, y debajo su registro: el papel guardado como archivo y un resumen breve, que su equilibrio ha mejorado y qué hacer cada día.",
    },
  },
];
