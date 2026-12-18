import type { Language } from "@caretook/data/language";

// The demo app's beta signup button, dialog and nudge, in each language. Kept here, not in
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
  join: "Join the beta",
  /** The button once joined. */
  joined: "On the beta list",
  title: "Join the Caretook beta",
  ask: (email: string) => [
    "We'll add ",
    email,
    " to the beta list. We review each request and email you when your family can start. It isn't shared, and resetting the demo doesn't remove it.",
  ],
  confirm: "Join",
  joining: "Joining…",
  done: (email: string) => ["You're on the beta list. We'll email ", email, " when your family can start."],
  failed: "That didn't work: you're not on the beta list yet. Try again in a moment.",
  /** The toast after ten minutes of use; its button is `join`. */
  nudge: "Want to try Caretook with your family?",
};

const es: DemoWaitlistText = {
  join: "Unirme a la beta",
  joined: "En la lista de la beta",
  title: "Únete a la beta de Caretook",
  ask: (email) => [
    "Agregaremos ",
    email,
    " a la lista de la beta. Revisamos cada solicitud y te escribimos cuando tu familia pueda empezar. No se comparte, y restablecer la demostración no la quita.",
  ],
  confirm: "Unirme",
  joining: "Uniéndote…",
  done: (email) => [
    "Ya estás en la lista de la beta. Te escribiremos a ",
    email,
    " cuando tu familia pueda empezar.",
  ],
  failed: "No funcionó: todavía no estás en la lista de la beta. Vuelve a intentarlo en un momento.",
  nudge: "¿Quieres probar Caretook con tu familia?",
};

export const DEMO_WAITLIST_TEXT: Record<Language, DemoWaitlistText> = { en, es };
