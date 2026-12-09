import type { LayoutContent } from "./content";

/**
 * The frame's words in Spanish (neutral Latin American, "tú"; the glossary in
 * `packages/data/src/i18n/GLOSSARY.md`). A draft: reviewed: false.
 */
export const layoutContentEs = {
  header: {
    homeLabel: "Inicio de Caretook",
    signIn: "Iniciar sesión",
    waitlist: "Únete a la lista de espera",
    menu: "Menú",
    navLabel: "Principal",
  },
  footer: {
    blurb: "Un lugar compartido para que una familia lleve el registro del cuidado de alguien.",
    siteHeading: "Caretook",
    siteNavLabel: "Sitio",
    signIn: "Iniciar sesión",
    legalHeading: "Legal",
    legalNavLabel: "Legal",
    owner: "Caretook",
  },
  skipLink: "Saltar al contenido",
  sections: {
    onThisPage: "En esta página",
    toBeWritten: "Por escribir",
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
    accessibility: "Accesibilidad",
  },
} satisfies LayoutContent;
