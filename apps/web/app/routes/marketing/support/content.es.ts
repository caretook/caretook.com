import type { Translated } from "../sections/types";
import type { content } from "./content";

import { ABOUT_PRICE_PROMISE_ES } from "../site/price";

/** The support page in Spanish (neutral Latin American, "tú"); a draft, reviewed: false. */
export const contentEs = {
  meta: {
    title: "Apoyar a Caretook",
    description:
      "Caretook es gratis para las familias. Lo pagamos nosotros, y un aporte único nos ayuda a dejar entrar a más familias.",
  },
  hero: {
    heading: "Caretook es gratis para las familias. Ayúdanos a abrirlo a más de ellas.",
    lead: "Cuidar a alguien ya le cuesta suficiente a una familia. No queríamos que Caretook fuera una cuenta más por pagar, así que no la hay.",
    note: ABOUT_PRICE_PROMISE_ES,
  },
  letter: {
    id: "a-note-from-us",
    heading: "Una nota de los dos",
    paragraphs: [
      "Creamos Caretook después de cuidar a nuestros padres, y sabemos lo que eso le exige a una familia. Por eso es gratis.",
      "La mayoría de las aplicaciones gratuitas se pagan con anuncios o vendiendo lo que saben de ti. No haremos ninguna de las dos cosas con la información de salud de una familia.",
      "Una aplicación gratuita también tiene cuentas, y por ahora las pagamos los dos. Cada familia que dejamos entrar las aumenta. Así que, si puedes aportar algo, nos ayuda a decirles que sí a más familias.",
    ],
    closing: "Si Caretook ha ayudado a tu familia, un aporte nos ayuda a hacerle lugar a la siguiente.",
    signature: "Bo y Tedder",
    more: "Lee nuestra historia",
  },
  does: {
    id: "what-a-gift-does",
    heading: "Qué hace tu aporte",
    items: [
      {
        heading: "Ayuda a mantenerlo funcionando",
        body: "Paga la base de datos que guarda el diario de cada familia y la sincronización que mantiene al día el teléfono de cada persona.",
      },
      {
        heading: "Ayuda a que entren más familias",
        body: "Dejamos entrar a las familias solo tan rápido como podemos pagar su atención. Un aporte nos permite decir que sí antes.",
      },
      {
        heading: "Ayuda a mantenerlo privado",
        body: "Sin anuncios y sin vender los datos de nadie. Un aporte es una ayuda que podemos aceptar sin ninguna de las dos cosas.",
      },
    ],
  },
  give: {
    id: "give",
    heading: "Aporta una vez",
    body: "Aporta la cantidad que te parezca bien. No hay nada a lo que suscribirse ni nada que cancelar.",
    button: "Aportar con Stripe",
    note: "La página de Stripe recibe los datos de tu tarjeta y te envía el recibo por correo. Nosotros nunca vemos tu tarjeta.",
    terms:
      "Caretook es una empresa, no una organización benéfica: un aporte no es deducible de impuestos y no desbloquea nada.",
  },
} satisfies Translated<typeof content>;
