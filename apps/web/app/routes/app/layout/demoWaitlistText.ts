import type { Language } from "@caretook/data/language";

// The demo app's waitlist button and dialog, in each language. Kept here, not in
// a catalog, so no other build holds these words: a catalog's English ships with
// the app frame and its Spanish in the app's text chunk, on every build. `email`
// is the visitor's own address, shown as it is.

const en = {
  /** The header button. */
  join: "Join the waitlist",
  /** The button once joined. */
  joined: "On the waitlist",
  title: "Join the Caretook waitlist",
  ask: (email: string) =>
    [
      "We'll add ",
      email,
      " to the waitlist for news when Caretook opens. It isn't shared, and resetting the demo doesn't remove it.",
    ] as const,
  confirm: "Join",
  joining: "Joining…",
  done: (email: string) =>
    ["You're on the waitlist. We'll send news to ", email, " when Caretook opens."] as const,
  failed: "That didn't work: you're not on the waitlist yet. Try again in a moment.",
};

export type DemoWaitlistText = typeof en;

const es: DemoWaitlistText = {
  join: "Unirme a la lista de espera",
  joined: "En la lista de espera",
  title: "Únete a la lista de espera de Caretook",
  ask: (email) =>
    [
      "Agregaremos ",
      email,
      " a la lista de espera para recibir noticias cuando Caretook abra. No se comparte, y restablecer la demostración no la quita.",
    ] as const,
  confirm: "Unirme",
  joining: "Uniéndote…",
  done: (email) =>
    ["Ya estás en la lista de espera. Te enviaremos noticias a ", email, " cuando Caretook abra."] as const,
  failed: "No funcionó: todavía no estás en la lista de espera. Vuelve a intentarlo en un momento.",
};

export const DEMO_WAITLIST_TEXT: Record<Language, DemoWaitlistText> = { en, es };
