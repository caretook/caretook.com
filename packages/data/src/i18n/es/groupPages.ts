import type { groupPages } from "../en/groupPages";
import type { Translation } from "../namespace";

export default {
  ns: "groupPages",
  reviewed: false,
  text: {
    home: {
      title: "Tus grupos de cuidado",
      lostGroup: "Ya no tienes acceso a ese grupo de cuidado.",
      empty: "Todavía no perteneces a un grupo de cuidado. Pídele a alguien del grupo que te invite.",
      opening: "Abriendo…",
      new: "Nuevo grupo de cuidado",
      failed: "Algo salió mal.",
    },
    requests: {
      label: "Solicitudes para unirse",
      pending: "Pendiente de aprobación: {{group}}",
      pendingHelp:
        "Un propietario o administrador del grupo responderá tu solicitud. El grupo se abrirá aquí cuando la aprueben.",
      declined: "No aprobada: {{group}}",
      declinedHelp:
        "Tu solicitud para unirte no se aprobó. Si crees que es un error, consulta con la persona que compartió el enlace.",
      withdraw: "Retirar",
      withdrawing: "Retirando…",
      withdrawNamed: "Retirar tu solicitud para unirte a {{group}}",
      confirm: "¿Retirar tu solicitud para unirte a {{group}}?",
      confirmUnnamed: "¿Retirar tu solicitud para unirte a este grupo?",
      confirmHelp: "Los propietarios y administradores del grupo ya no la verán.",
      offline: "Necesita conexión",
      offlineError: "Necesitas conexión para retirarla.",
    },
    new: {
      title: "Nuevo grupo de cuidado",
      intro:
        "¿A quién cuidas? El grupo quedará a tu nombre, con el rol de propietario, y después podrás invitar a otras personas.",
      offline: "Necesitas conexión para crear un grupo de cuidado.",
      create: "Crear grupo de cuidado",
      creating: "Creando…",
      recipient: "Su nombre",
      recipientHelp: "La persona a la que ayudas a cuidar.",
      preferred: "Cómo le dices",
      preferredHelp: "Abuela, papá, un apodo.",
      name: "Nombre del grupo",
      nameHelp: "Si lo dejas vacío, llevará su nombre.",
      nameHelpNamed: "Si lo dejas vacío, será “{{name}}”.",
    },
    members: {
      you: "tú",
      former: "Exmiembro",
      member: "Miembro",
      nameYou: "{{name}} (tú)",
      unassigned: "Sin asignar",
    },
  },
} satisfies Translation<typeof groupPages>;
