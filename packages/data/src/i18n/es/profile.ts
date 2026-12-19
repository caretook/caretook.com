import type { profile } from "../en/profile";
import type { Translation } from "../namespace";

export default {
  ns: "profile",
  reviewed: false,
  text: {
    age_one: "{{count}} año",
    age_many: "{{count}} de años",
    age_other: "{{count}} años",
    basics: {
      codeStatus: "Indicación de reanimación",
      bloodType: "Tipo de sangre",
      primaryLanguage: "Idioma principal",
      pronouns: "Pronombres",
    },
    bloodType: { positive: "{{type}} positivo", negative: "{{type}} negativo" },
    conditions: {
      none: "Sin afecciones conocidas",
      notRecorded: "Afecciones sin registrar",
      since: "desde {{date}}",
      span: "de {{start}} a {{end}}",
      until: "hasta {{date}}",
      resolved: "resuelta",
      summary: "{{name}} ({{details}})",
    },
    viewerDetails: "Los cuidadores pueden ver más datos.",
    needsConnection: "Necesitas conexión para editar.",
    print: { title: "Hoja de emergencia", back: "Perfil" },
    routine: {
      title: "Rutina diaria",
      empty: "Aún no hay rutina. Añade cómo come, se desplaza y duerme, y lo que le gusta y no le gusta.",
      routineMeals: "Comidas",
      routineMobility: "Movilidad",
      routineSleep: "Sueño",
      likes: "Le gusta",
      dislikes: "No le gusta",
    },
  },
} satisfies Translation<typeof profile>;
