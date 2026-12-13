import type { Translated } from "../sections/types";
import type { AboutContent } from "./content";

import { pagePath, waitlistPath } from "../site/pages";

/**
 * About in Spanish (neutral Latin American, "tú"; the glossary in
 * `packages/data/src/i18n/GLOSSARY.md`). A draft: reviewed: false. The founders'
 * story is theirs: a person checks this against the English before launch.
 * Tedder has no pronoun here either, and no word that agrees with a gender.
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

  fathers: { tedder: "El padre de Tedder", bo: "El padre de Bo", placeholder: "Espacio para foto" },

  sections: [
    {
      id: "why",
      heading: "Por qué existe Caretook",
      paragraphs: [
        "Cuando alguien que amas necesita cuidados, los detalles se acumulan rápido: cómo durmió, qué dijo el médico, qué lectura salió rara, quién acompaña a esa persona a la cita del jueves. La mayoría de las familias lleva el registro en chats de grupo, cuadernos de papel y la memoria, y siempre se pierde algo entre hermanos, turnos y visitas.",
        "Caretook reúne todo en una sola cronología compartida que toda la familia puede ver y completar, desde cualquier teléfono, incluso sin señal. Las notas de una visita se escriben en conjunto, para que nadie tenga que contar la historia tres veces.",
      ],
    },
    {
      id: "what-we-believe",
      heading: "Lo que creemos",
      paragraphs: [
        "La persona a tu cuidado va primero. Su información se comparte solo con las personas que esa persona acepta, y ellas tienen solo el acceso que necesitan.",
        "La información de salud es privada. No mostramos anuncios, no vendemos datos, ninguna herramienta de publicidad ni de analítica puede ver tus datos de cuidado, y puedes eliminar tu cuenta sin pedírselo a nadie.",
        "Cuidar ya es bastante difícil. Caretook debe ser tranquilo, rápido y claro, y debe funcionar en una sala de espera con una sola barra de señal.",
      ],
    },
    {
      id: "who",
      heading: "Nuestra historia",
      paragraphs: [
        "Somos Bo y Tedder, pareja en Mars Hill, Carolina del Norte, y sabemos lo que es cuidar a un familiar.",
        "A principios de 2025, al padre de Tedder le diagnosticaron cáncer de pulmón en etapa IV y murió unos meses después, con Tedder a cargo de su cuidado hasta el final. El padre de Bo vivió con esclerosis múltiple durante décadas. En sus últimos dos años, la madre de Bo se encargó del cuidado diario, y Bo los respaldó a ambos: abogó por su padre ante los médicos y mantuvo en marcha todo lo demás, hasta su muerte en cuidados paliativos en el otoño de 2026.",
        "Las enfermedades eran distintas, pero el trabajo era el mismo. Mantuvimos en orden los detalles médicos, llevamos el control de los medicamentos, mantuvimos a los médicos y a la familia al tanto de lo mismo y tomamos decisiones difíciles sin tener toda la información. La cronología, las hojas de medicamentos para imprimir y las notas de visita que armamos con la ayuda de Kal, de la familia de Tedder, resultaron ser lo más útil que teníamos. Cuando el cansancio de tanto decidir nos alcanzó, llevar esas notas a un asistente de IA nos ayudó a pensar la siguiente decisión.",
        "Llegamos a esto por caminos distintos. Tedder aportó su formación clínica y en resiliencia ante desastres a las conversaciones difíciles y a las crisis. Bo aportó veinte años creando software y la costumbre de convertir un desorden en un sistema. Entre los dos, vimos cómo esas herramientas improvisadas podían convertirse en algo mejor, para las familias que no tienen tiempo de crear las suyas.",
        "Nos acompañamos mutuamente en las dos pérdidas. Caretook es la herramienta que nos hubiera gustado tener la energía de crear mientras estábamos en medio de todo. Es para cualquier familia que lleva un cuidado a largo plazo, para que la próxima no tenga que empezar de cero.",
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
    body: "¿Tienes preguntas, ideas o una historia sobre cuidar a alguien que deberíamos escuchar? Escríbenos o únete a la lista de espera para probar Caretook.",
    actions: [
      { label: "Escríbenos", href: pagePath("contact", "es") },
      { label: "Únete a la lista de espera", href: waitlistPath("es") },
    ],
  },
} satisfies Translated<AboutContent>;
