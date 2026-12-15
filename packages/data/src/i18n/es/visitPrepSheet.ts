import type { visitPrepSheet } from "../en/visitPrepSheet";
import type { Translation } from "../namespace";

export default {
  ns: "visitPrepSheet",
  reviewed: false,
  text: {
    title: "Prepararse para {{title}}",
    fromLastVisit: "Desde la última visita: {{visit}}, {{date}}.",
    noEarlierVisit: "No hay una visita anterior con estos profesionales de salud: los últimos 30 días.",
    startFrom: "Empezar desde",
    reading: "Leyendo lo que pasó…",
    preview: "Vista previa",
    notes: "Se agrega al principio de las notas, con fecha. Lo que ya está no cambia.",
    insert: "Insertar en las notas",
    inserting: "Insertando…",
    stillReading: "Todavía estamos leyendo lo que pasó. Inténtalo de nuevo en un momento.",
  },
} satisfies Translation<typeof visitPrepSheet>;
