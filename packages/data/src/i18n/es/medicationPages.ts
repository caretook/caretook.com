import type { medicationPages } from "../en/medicationPages";
import type { Translation } from "../namespace";

export default {
  ns: "medicationPages",
  reviewed: false,
  text: {
    deleted: "Se eliminó: {{name}}",
    deleteWarning: {
      current:
        "Solo para un medicamento agregado por error: sale de la lista de medicamentos y de Hoy para todos. Si ya terminó, márcalo como completado o suspéndelo.",
      stopped: "Solo para un medicamento agregado por error: sale de la lista de medicamentos para todos.",
      erased: "El texto de su historial se borra para todos.",
      details:
        "Cada cambio en la cronología pierde lo que decía; sus dosis se quedan. Deshacer lo recupera todo, pero solo en este dispositivo y solo hasta que la app se vuelva a cargar.",
    },
  },
} satisfies Translation<typeof medicationPages>;
