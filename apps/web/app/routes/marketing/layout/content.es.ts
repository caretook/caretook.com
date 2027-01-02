import type { LayoutContent } from "./content";

/**
 * The frame's words in Spanish (neutral Latin American, "tú"; the glossary in
 * `packages/data/src/i18n/GLOSSARY.md`). A draft: reviewed: false.
 */
export const layoutContentEs = {
  header: {
    homeLabel: "Inicio de Caretook",
    signIn: "Iniciar sesión",
    waitlist: "Pide unirte",
    demo: "Prueba una demostración",
    menu: "Menú",
    navLabel: "Principal",
    backTo: "Volver a",
  },
  footer: {
    blurb: "Un lugar compartido para que una familia lleve el registro del cuidado de alguien.",
    siteHeading: "Caretook",
    siteNavLabel: "Sitio",
    help: "Ayuda (en inglés)",
    signIn: "Iniciar sesión",
    legalHeading: "Legal",
    legalNavLabel: "Legal",
    owner: "Caretook",
  },
  skipLink: "Saltar al contenido",
  sections: {
    onThisPage: "En esta página",
    previousPicture: "Imagen anterior",
    nextPicture: "Imagen siguiente",
  },
  legal: {
    draftTitle: "BORRADOR, aún sin revisar.",
    draftBody:
      "Este texto es un borrador para revisión legal. No es definitivo y puede cambiar antes de que Caretook abra al público.",
    lastUpdated: "Última actualización",
    inPlainWords: "En palabras sencillas",
    sectionLink: "Enlace a esta sección: {heading}",
    governing:
      "Esta es una traducción de cortesía. Si el texto en español y el texto en inglés difieren, rige la [versión en inglés]({path}).",
  },
  pages: {
    home: "Inicio",
    features: "Funciones",
    faq: "Preguntas frecuentes",
    about: "Quiénes somos",
    contact: "Contacto",
    privacy: "Política de privacidad",
    terms: "Términos",
    "health-data-privacy": "Aviso sobre datos de salud del consumidor",
    "delete-account": "Eliminar tu cuenta",
    accessibility: "Accesibilidad",
    support: "Apóyanos",
    video: "Video",
  },
} satisfies LayoutContent;
