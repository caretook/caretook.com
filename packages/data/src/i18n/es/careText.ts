import type { careText } from "../en/careText";
import type { Translation } from "../namespace";

export default {
  ns: "careText",
  reviewed: false,
  text: {
    emergency: {
      unnamedMember: "Miembro",
      unnamedContact: "Contacto nuevo",
      primaryBadge: "Contacto principal",
      listedBadge: "Contacto de emergencia",
      dropped:
        "{{name}} dejó de compartir un número de teléfono con el grupo, así que ya no está en la lista.",
      moved: "{{name}} pasó al lugar {{position}} de {{total}}.",
      withoutPhone_one:
        "{{names}} no comparte un número de teléfono con el grupo, así que no se le puede agregar.",
      withoutPhone_many:
        "{{names}} no comparten un número de teléfono con el grupo, así que no se les puede agregar.",
      withoutPhone_other:
        "{{names}} no comparten un número de teléfono con el grupo, así que no se les puede agregar.",
    },
    contact: {
      email: "Enviar un correo a {{name}}",
      map: "Abrir la dirección de {{name}} en mapas",
    },
    sharing: {
      help: "Este grupo solo ve lo que marques. Tu correo de inicio de sesión nunca se muestra.",
      noContactYet: "Aún no has agregado datos de contacto.",
      nothing: "No compartes nada con este grupo.",
      yours: { phones: "tus números de teléfono", email: "tu correo de contacto", address: "tu dirección" },
      summary: "Compartes {{fields}} con este grupo.",
    },
  },
} satisfies Translation<typeof careText>;
