import type { LegalPageContent } from "../sections/legal";
import type { Translated } from "../sections/types";

/**
 * The accessibility statement in Spanish (neutral Latin American, "tú"; the
 * glossary in `packages/data/src/i18n/GLOSSARY.md`). A draft: reviewed: false.
 * It says what the English one says, no more: a person checks it against the
 * English before launch. Its links go to the Spanish addresses.
 */
export const contentEs = {
  meta: {
    title: "Accesibilidad",
    description:
      "El estándar de accesibilidad al que aspira Caretook, lo que hacemos para cumplirlo, lo que sabemos que aún falta y cómo avisarnos de una barrera.",
  },
  heading: "Declaración de accesibilidad",
  lastUpdated: "2026-11-28",
  draft: true,
  intro: [
    "Caretook debería funcionar para todas las personas de un grupo de cuidado, incluidas las que usan un lector de pantalla, un teclado, ampliación u otra tecnología de apoyo. Esta declaración dice a qué aspiramos, qué hacemos hoy y qué sabemos que se queda corto.",
  ],
  sections: [
    {
      id: "our-standard",
      heading: "Nuestro estándar",
      summary:
        "Trabajamos con las WCAG 2.2 en el nivel AA. Nadie ajeno a Caretook ha auditado todavía el sitio ni la app con respecto a ellas.",
      formal: [
        "Nuestra meta para el sitio web y la app web de Caretook son las Pautas de Accesibilidad para el Contenido Web (WCAG) 2.2, nivel AA, publicadas por el World Wide Web Consortium (W3C).",
        "Es una meta con la que diseñamos y probamos, no una afirmación de conformidad. Caretook no ha sido auditado de forma independiente.",
      ],
    },
    {
      id: "what-we-do",
      heading: "Lo que hacemos",
      summary:
        "Una tipografía pensada para leerse bien, un anillo de enfoque que siempre se ve, animaciones que respetan tus ajustes, controles estándar, temas claro y oscuro, y revisiones automáticas de accesibilidad en nuestro código.",
      formal: [
        {
          list: [
            "El texto usa Atkinson Hyperlegible Next, una tipografía diseñada para que las letras parecidas sean fáciles de distinguir.",
            "El foco del teclado siempre muestra un contorno visible en enlaces, botones y campos de formulario.",
            "Las animaciones solo se reproducen cuando tu dispositivo lo permite. Si pediste menos movimiento, se desactivan.",
            "Usamos los botones, enlaces, campos de formulario y diálogos del propio navegador siempre que sirven, para que la tecnología de apoyo los reconozca.",
            "Caretook tiene temas claro y oscuro. Sigue el ajuste de tu dispositivo, a menos que elijas uno en la app.",
            "Nuestro código se revisa con reglas de accesibilidad que detectan problemas comunes, como imágenes sin texto alternativo y controles sin etiqueta.",
            "Cada página de este sitio web empieza con un enlace que salta directamente a su contenido principal.",
          ],
        },
      ],
    },
    {
      id: "known-gaps",
      heading: "Lo que sabemos que falta",
      summary:
        "Las imágenes de la app en este sitio muestran la app real con personas y cuidados inventados, y no hemos tenido una auditoría externa.",
      formal: [
        {
          list: [
            "Las capturas de pantalla de este sitio web muestran la app real, llena de personas y cuidados inventados, no la información real de nadie.",
            "No se ha hecho ninguna auditoría de accesibilidad independiente, así que puede haber barreras que no conocemos.",
          ],
        },
        "Si encuentras una, avísanos (consulta [cómo avisar de una barrera](#report-a-barrier)).",
      ],
    },
    {
      id: "report-a-barrier",
      callout: true,
      heading: "Cómo avisar de una barrera",
      summary:
        "Si algo del sitio o de la app no te funciona, avísanos en la [página de contacto](/es/contact).",
      formal: [
        "Escríbenos en la [página de contacto](/es/contact). Ayuda que nos digas en qué página estabas, qué intentabas hacer y qué dispositivo, navegador y tecnología de apoyo usas, pero envía lo que puedas.",
        "Te responderemos y te diremos qué podemos hacer al respecto.",
      ],
    },
    {
      id: "this-statement",
      heading: "Sobre esta declaración",
      summary:
        "Escribimos esta declaración en la fecha que aparece al principio de la página y la actualizaremos a medida que cambien las cosas.",
      formal: [
        "Esta declaración se revisó por última vez en la fecha que aparece al principio de la página. La actualizaremos cuando cambiemos el funcionamiento de Caretook o nos enteremos de nuevas barreras.",
      ],
    },
  ],
} satisfies Translated<LegalPageContent>;
