import type { Translated } from "../sections/types";
import type { content } from "./content";

import { PRICE_PROMISE_ES } from "../site/price";

/** The support page in Spanish (neutral Latin American, "tú"); a draft, reviewed: false. */
export const contentEs = {
  meta: {
    title: "Apoyar a Caretook",
    description:
      "Ayuda a cubrir lo que cuesta mantener Caretook con un aporte único por Stripe. No es deducible de impuestos y no desbloquea nada.",
  },
  heading: "Apoyar a Caretook",
  price: PRICE_PROMISE_ES,
  help: "Si Caretook ayuda a tu familia y quieres ayudar a cubrir lo que cuesta mantenerlo, puedes aportar cualquier cantidad, una sola vez.",
  terms:
    "Caretook es una empresa, no una organización benéfica: un aporte no es deducible de impuestos y no desbloquea nada.",
  button: "Aportar con Stripe",
  note: "La página de Stripe recibe los datos de tu tarjeta y te envía el recibo por correo. Nosotros nunca vemos tu tarjeta.",
} satisfies Translated<typeof content>;
