import type { easyEntry, EasyEntryWay } from "./easyEntry";

/**
 * The ways to put something in, in Spanish (`easyEntry.ts` says where they
 * show). DRAFTS, as the English. Jot differs on purpose: it reads English, so
 * here it saves the line as one note, and its microphone isn't offered.
 */
export const easyEntryEs: typeof easyEntry = {
  heading: "No tienes que escribirlo todo",
  lead: "Caretook prepara los datos. Tú los revisas antes de guardar.",
  more: "Mira qué más puede hacer Caretook",
  navLabel: "Registro fácil",
};

export const easyEntryWaysEs: EasyEntryWay[] = [
  {
    id: "jot",
    sectionId: "quick-entry",
    label: "Anótalo",
    line: "Dilo como lo escribirías en un mensaje. Jot lo guarda como una nota.",
    heading: "Anótalo con Jot, como lo dirías",
    text: "Escribe una línea, o díctala con tu teléfono, y todo va en un mismo cuadro. Jot lo guarda como una nota en español.",
    image: {
      name: "easy-jot",
      alt: "Una línea escrita sobre una presión arterial de 128/76 y una caminata hasta el buzón, y debajo la cronología de Grandma Edie con la nota en que se convirtió.",
    },
  },
  {
    id: "reading",
    label: "Una lectura",
    line: "Toma una foto del tensiómetro o del oxímetro de pulso en la app para iPhone. Caretook lee los números para que los revises.",
    heading: "Los números del tensiómetro, sin copiarlos",
    text: "En la app para iPhone, toma una foto del tensiómetro o del oxímetro de pulso. Los números aparecen junto a la foto, para que los revises antes de guardar.",
    image: {
      name: "easy-reading",
      alt: "La pantalla de un tensiómetro con 128, 76 y un pulso de 68, y debajo los mismos tres números ya escritos, listos para revisar.",
    },
  },
  {
    id: "pill-bottle",
    label: "Frasco",
    line: "Apunta la cámara a la etiqueta en la app del teléfono. Caretook completa los datos que puede leer.",
    heading: "El frasco completa su propio formulario",
    text: "En la app del teléfono, apunta la cámara a la etiqueta. El nombre, la concentración, las indicaciones y la farmacia se completan para que los compares con el frasco.",
    image: {
      name: "easy-bottle",
      alt: "Una etiqueta de farmacia de omeprazol de 20 mg, y debajo el nombre, la concentración y las indicaciones ya escritos, listos para revisar.",
    },
  },
  {
    id: "list",
    label: "Lista",
    line: "Fotografía una lista de medicamentos o del equipo de cuidado en la app del teléfono, o pégala o abre un PDF en el sitio web.",
    heading: "Una lista completa de una vez",
    text: "Empieza con una lista impresa de medicamentos o una hoja con los nombres y teléfonos de los médicos. Toma una foto en la app del teléfono, o pégala o abre un PDF en el sitio web, y marca lo que quieras agregar.",
    image: {
      name: "easy-list",
      alt: "Una lista impresa de tres medicamentos, y debajo los mismos tres para agregar: dos marcados, y uno sin marcar porque ya está en la lista de Grandma Edie.",
    },
  },
  {
    id: "lab-report",
    label: "Laboratorio",
    line: "Fotografía un informe en la app del teléfono, o pega los resultados o abre un PDF en el sitio web.",
    heading: "Resultados de laboratorio sin volver a escribirlos",
    text: "Toma una foto de un informe en la app del teléfono, o pega los resultados o abre un PDF en el sitio web. Cada prueba, valor y rango se convierte en una fila para revisar.",
    image: {
      name: "easy-lab",
      alt: "Un informe de laboratorio impreso con glucosa, potasio y hemoglobina, y debajo una fila para cada uno, con su valor y rango, y la fecha, listos para revisar.",
    },
  },
];
