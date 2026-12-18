import { layoutContentEs } from "../layout/content.es";
import type { Translated } from "../sections/types";
import type { AboutContent } from "./content";

import { MARKETING_LINKS, pagePath, waitlistPath } from "../site/pages";
import { ABOUT_PRICE_PROMISE_ES } from "../site/price";
import { STORY_OPENING } from "./story";

/**
 * About in Spanish (neutral Latin American, "tú"; the glossary in
 * `packages/data/src/i18n/GLOSSARY.md`). A draft: reviewed: false. The founders'
 * story is theirs: a person checks this against the English before launch.
 * Tedder is feminine here; Kal gets no pronoun and no word that agrees with a gender.
 */
export const contentEs = {
  meta: {
    title: "Quiénes somos",
    description:
      "Por qué existe Caretook, el diario de cuidado compartido y gratuito: un lugar tranquilo y privado para llevar juntos el registro del cuidado de un ser querido, y quién lo hace.",
  },

  intro: {
    heading: "Sobre Caretook",
    lead: "Cuidar a alguien es un esfuerzo de toda la familia. Caretook le da a esa familia un solo lugar tranquilo para llevar el registro, juntos.",
  },

  sections: [
    {
      id: "why",
      heading: "Por qué existe Caretook",
      paragraphs: [
        "Cuando alguien que amas necesita cuidados, los detalles se acumulan rápido: cómo durmió, qué dijo el médico, qué lectura salió rara, quién acompaña a esa persona a la cita del jueves. La mayoría de las familias lleva el registro en chats de grupo, cuadernos de papel y la memoria, y siempre se pierde algo.",
        "Queríamos un solo lugar para todo: un diario que toda la familia pueda leer y escribir, sin importar a quién le toque. Así, quien fue a la cita no tiene que explicársela a todos los demás esa noche.",
      ],
    },
    {
      id: "what-we-believe",
      heading: "Lo que creemos",
      paragraphs: [
        "La persona a tu cuidado va primero. Es su vida y su información, así que debe poder opinar sobre quién la ve.",
        "La información de salud es privada, y lo que tu familia registra le pertenece a tu familia, no a nosotros. No mostramos anuncios, no vendemos tus datos y ninguna herramienta de publicidad ni de analítica puede verlos. Puedes eliminar tu cuenta o descargar tus datos cuando quieras, sin pedírnoslo.",
        `Cuidar ya cuesta bastante tiempo, energía y dinero. Caretook debe ser rápido, tranquilo y gratuito, y debe funcionar en una sala de espera con una sola barra de señal. ${ABOUT_PRICE_PROMISE_ES}`,
      ],
    },
    {
      id: "who",
      heading: "Nuestra historia",
      paragraphs: [
        STORY_OPENING.es,
        "A principios de 2025, al padre de Tedder le diagnosticaron cáncer de pulmón en etapa IV. Tedder y su hermano lo cuidaron día y noche hasta que murió unos meses después.",
        "El padre de Bo vivió con esclerosis múltiple durante décadas. En sus últimos dos años, la madre de Bo se encargó de la mayor parte del cuidado, día y noche. Bo los apoyó a ambos, casi a tiempo completo: tomó notas en las citas, mantuvo en orden los detalles, insistió ante los médicos cuando hizo falta y los ayudó a mudarse de Florida a Carolina del Norte. Su padre murió en cuidados paliativos en el otoño de 2026.",
        "Las enfermedades eran distintas, pero el trabajo era el mismo. Llevábamos el control de los medicamentos y los tratamientos, y manteníamos a todos al tanto. La mayoría de las veces, elegíamos la opción menos terrible, con datos incompletos y consejos contradictorios.",
        "Con la ayuda de Kal, de la familia de Tedder, armamos en Google Docs y Apple Notes una cronología, hojas de medicamentos para imprimir y notas de visita. La privacidad y la seguridad eran cuestionables, pero esas páginas eran lo más útil que teníamos. Cuando el cansancio ya no nos dejaba pensar con claridad, llevar esas notas a un asistente de IA nos ayudó a pensar la siguiente decisión difícil.",
        "Llegamos a esto por caminos distintos. Tedder aportó su formación clínica y en resiliencia ante desastres a las conversaciones difíciles y a las crisis. Bo aportó veinte años creando software y la costumbre de convertir un desorden en un sistema. Juntos, vimos cómo esas herramientas improvisadas podían convertirse en algo mejor para las familias que no tienen tiempo de crear las suyas.",
        "Nos cuidamos mutuamente en medio del caos, y seguimos cuidándonos en el duelo. Caretook es la herramienta que necesitábamos y que el cansancio no nos dejó crear. La estamos creando ahora para que la próxima familia no tenga que empezar de cero.",
      ],
    },
    {
      id: "who-we-are",
      heading: "Nuestro equipo",
      paragraphs: [],
      subsections: [
        {
          heading: "Tedder, LCSW",
          label: "Equipo fundador",
          paragraphs: [
            "Maestrías en trabajo social y en liderazgo para la resiliencia ante desastres de la Universidad Tulane.",
          ],
        },
        {
          heading: "Bo Davis",
          label: "Equipo fundador",
          paragraphs: ["CTO de startups, con 20 años creando software y dirigiendo equipos."],
        },
      ],
    },
    {
      id: "thanks",
      heading: "Agradecimientos especiales",
      paragraphs: [],
      subsections: [
        {
          heading: "Kal Tedder",
          label: "De la familia de Tedder",
          paragraphs: [
            "Kal hizo gran parte del trabajo en los primeros documentos que llevamos, las hojas de cronología y de medicamentos de las que nació Caretook.",
          ],
        },
      ],
    },
  ],

  cta: {
    id: "talk-to-us",
    heading: "Nos gustaría saber de ti",
    body: "¿Tienes preguntas, ideas o una historia sobre cuidar a alguien que deberíamos escuchar? Escríbenos o únete a la beta para probar Caretook.",
    actions: [
      { label: "Escríbenos", href: pagePath("contact", "es") },
      { label: "Únete a la beta", href: waitlistPath("es") },
      { label: layoutContentEs.header.demo, href: MARKETING_LINKS.demo },
    ],
  },
} satisfies Translated<AboutContent>;
