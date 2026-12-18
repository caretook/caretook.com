import type { Translated } from "../sections/types";
import type { content } from "./content";

import { ABOUT_PRICE_PROMISE_ES } from "../site/price";

/** The support page in Spanish (neutral Latin American, "tú"); a draft, reviewed: false. */
export const contentEs = {
  meta: {
    title: "Apoyar a Caretook",
    description:
      "Ayuda a cubrir lo que cuesta mantener Caretook con un aporte único por Stripe. No es deducible de impuestos y no desbloquea nada.",
  },
  hero: {
    eyebrow: "Apoyar a Caretook",
    heading: "Caretook es gratis para las familias. Ayúdanos a que siga así.",
    lead: "Cuidar a alguien ya le cuesta suficiente a una familia. No queríamos que Caretook fuera una cuenta más por pagar, así que no la hay.",
    note: ABOUT_PRICE_PROMISE_ES,
  },
  letter: {
    id: "a-note-from-us",
    heading: "Una nota de los dos",
    paragraphs: [
      "Creamos Caretook después de cuidar a nuestros padres, y sabemos lo que eso le exige a una familia. Por eso es gratis.",
      "La mayoría de las aplicaciones gratuitas se pagan con anuncios o vendiendo lo que saben de ti. No haremos ninguna de las dos cosas con la información de salud de una familia.",
      "Pero una aplicación gratuita también tiene cuentas, y el diario de cada familia vive en servidores que pagamos cada mes. Por eso preferimos pedir.",
    ],
    closing:
      "Si Caretook ha ayudado a tu familia, un aporte nos ayuda a mantenerlo gratis para la siguiente.",
    signature: "Bo y Tedder",
    more: "Lee nuestra historia",
  },
  does: {
    id: "what-a-gift-does",
    heading: "Qué hace tu aporte",
    items: [
      {
        heading: "Lo mantiene funcionando",
        body: "Paga la base de datos que guarda el diario de cada familia y la sincronización que mantiene al día el teléfono de cada persona.",
      },
      {
        heading: "Lo mantiene gratis",
        body: "Las familias que pueden aportar algo sostienen Caretook para las que no pueden.",
      },
      {
        heading: "Lo mantiene privado",
        body: "Sin anuncios y sin vender los datos de nadie. Preferimos pagar las cuentas con aportes.",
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
