import type { Language } from "@caretook/data/language";

// The demo app's Ask to join button, dialog and nudge, in each language. Kept here, not in
// a catalog, so no other build holds these words: a catalog's English ships with
// the app frame and its Spanish in the app's text chunk, on every build. `email`
// is the visitor's own address, shown as it is.

/** A sentence around the address: before it, the address, after it. */
type AroundAddress = (email: string) => readonly [string, string, string];

export type DemoWaitlistText = {
  join: string;
  joined: string;
  title: string;
  ask: AroundAddress;
  confirm: string;
  joining: string;
  done: AroundAddress;
  failed: string;
  nudge: string;
};

const en: DemoWaitlistText = {
  /** The header button. */
  join: "Ask to join",
  /** The button once joined. */
  joined: "Asked to join",
  title: "Ask to join Caretook",
  ask: (email: string) => [
    "We'll send a request to join for ",
    email,
    ". We review each request and email you when your family can start. It isn't shared, and resetting the demo doesn't remove it.",
  ],
  confirm: "Send request",
  joining: "Joining…",
  done: (email: string) => ["We have your request. We'll email ", email, " when your family can start."],
  failed: "That didn't work: we don't have your request yet. Try again in a moment.",
  /** The toast after ten minutes of use; its button is `join`. */
  nudge: "Want to try Caretook with your family?",
};

const es: DemoWaitlistText = {
  join: "Pedir unirme",
  joined: "Solicitud enviada",
  title: "Pide unirte a Caretook",
  ask: (email) => [
    "Enviaremos una solicitud para unirte con ",
    email,
    ". Revisamos cada solicitud y te escribimos cuando tu familia pueda empezar. No se comparte, y restablecer la demostración no la quita.",
  ],
  confirm: "Enviar solicitud",
  joining: "Uniéndote…",
  done: (email) => ["Recibimos tu solicitud. Te escribiremos a ", email, " cuando tu familia pueda empezar."],
  failed: "No funcionó: todavía no tenemos tu solicitud. Vuelve a intentarlo en un momento.",
  nudge: "¿Quieres probar Caretook con tu familia?",
};

export const DEMO_WAITLIST_TEXT: Record<Language, DemoWaitlistText> = { en, es };
