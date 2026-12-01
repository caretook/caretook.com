import type { setup } from "../en/setup";
import type { Translation } from "../namespace";

export default {
  ns: "setup",
  reviewed: false,
  text: {
    install: {
      title: "Pon Caretook en tu pantalla de inicio",
      intro: "Caretook se abre desde tu pantalla de inicio como cualquier otra app.",
      button: "Instalar",
      nothing: "No hay nada que hacer aquí: continúa con Siguiente.",
      ios: {
        share: "Toca Compartir en tu navegador (puede estar en el menú …).",
        choose: "Elige Agregar a inicio.",
        add: "Toca Agregar.",
      },
      chrome: {
        more: "Toca Más (⋮) junto a la barra de direcciones.",
        choose: "Elige Instalar y crear acceso directo y luego Instalar.",
        follow: "Sigue los pasos en la pantalla.",
      },
      menu: {
        open: "Abre el menú de tu navegador.",
        choose: "Elige la opción para instalar la app o agregarla a tu pantalla de inicio.",
      },
    },
  },
} satisfies Translation<typeof setup>;
