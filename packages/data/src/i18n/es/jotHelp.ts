import type { jotHelp } from "../en/jotHelp";
import type { Translation } from "../namespace";

export default {
  ns: "jotHelp",
  reviewed: false,
  text: {
    title: "Qué puedes decirle a {{jot}}",
    back: "Cronología",
    tabsLabel: "Ayuda de {{jot}}",
    tabs: {
      cheatSheet: "Guía rápida",
      words: "Palabras",
    },
    helpSite: "Más sobre {{jot}} en nuestro sitio de ayuda (en inglés)",
    wordsTitle: "Palabras que {{jot}} conoce",
    plain: {
      title: "Una nota sencilla",
      about:
        "{{jot}} guarda lo que escribes como una nota, tal como lo escribiste. En español no tiene líneas de ejemplo ni lista de palabras.",
    },
  },
} satisfies Translation<typeof jotHelp>;
