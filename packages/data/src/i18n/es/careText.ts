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
      dropped: "{{name}} ya no tiene un número de teléfono en este grupo, así que ya no está en la lista.",
      moved: "{{name}} pasó al lugar {{position}} de {{total}}.",
    },
    contact: {
      email: "Enviar un correo a {{name}}",
      map: "Abrir la dirección de {{name}} en mapas",
    },
  },
} satisfies Translation<typeof careText>;
