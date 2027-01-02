import type { ScreenshotRef } from "../site/screenshots";

/**
 * The shapes content modules fill and section components render. Copy lives
 * in each page's `content.ts`; layout lives in the section components.
 */
export type PageMeta = {
  /** The page's own title; `marketingMeta` adds " · Caretook". */
  title: string;
  /** About 70–160 characters: what search results and link previews show. */
  description: string;
  /**
   * A shared link's card (Open Graph, Twitter) when it should say something
   * else than the search result: its own words, which neither repeat the share
   * image's nor each other's. Without it, the card shows the title and description.
   */
  share?: { title: string; description: string };
};

export type Cta = { label: string; href: string };

/**
 * The lockup home's hero leads with: the full logo (`FullLogo`, the name and
 * tagline from `BRAND`) as the `h1`, then the descriptor. `link` is the
 * descriptor's closing words (less its full stop) as two lines: they link to
 * the founders' story, broken between the lines from `sm` up.
 */
export type HeroLockup = { descriptor: string; link: readonly [string, string] };

/**
 * The hero's calls to action, loudest first: a filled button, an outlined one, a text link under them.
 * `note` closes the lead: one line of its own above the buttons.
 */
type HeroCopy = { lead: string; primary: Cta; secondary?: Cta; note?: string; tertiary?: Cta };

/** A hero leads with either home's lockup or the page's own `h1` heading. */
export type HeroContent = HeroCopy &
  ({ lockup: HeroLockup; heading?: never } | { lockup?: never; heading: string });

export type CtaBandContent = {
  id: string;
  heading: string;
  body: string;
  /** A short status line, such as "Coming soon". */
  note?: string;
  actions: Cta[];
};

/** A page's opening: its only `h1` and a lead, with no calls to action. */
export type PageIntroContent = {
  heading: string;
  lead: string;
};

/** One feature of the Features page: a view of its group's product tour. */
export type ShowcaseContent = {
  id: string;
  /** Its switch's words; its heading when there's none. */
  label?: string;
  heading: string;
  paragraphs: string[];
  /** Ids of sections merged into this one: each stays a link target, drawn as an empty anchor. */
  alsoAt?: string[];
  image?: ScreenshotRef;
};

/** Features that belong together: one product tour. A group of one section needs no `intro`. */
export type ShowcaseGroupContent = {
  id: string;
  heading: string;
  intro?: string;
  sections: ShowcaseContent[];
};

/** One view of a product tour: a screen of the app, and what it's for. */
export type TourView = {
  id: string;
  /** Its switch's words. */
  label: string;
  /** A heading of its own, for screen readers. */
  heading?: string;
  /** A list of paragraphs. */
  body: string[];
  image?: ScreenshotRef;
  /** Ids of views merged into this one, each still a link to it. */
  alsoAt?: string[];
};

/** Home's look inside the app. */
export type TourContent = {
  id: string;
  heading: string;
  /** The link to the Features page. */
  all: string;
  views: TourView[];
};

/** A heading and plain paragraphs (About). */
export type ProseContent = {
  id: string;
  heading: string;
  paragraphs: string[];
  /** Smaller headed blocks (an `h3` each) after the paragraphs, such as bios. */
  subsections?: { heading: string; label?: string; paragraphs: string[] }[];
};

export type FaqItem = {
  question: string;
  /** One or more paragraphs; a paragraph may hold `[text](/path)` links. */
  answer: string[];
  /** One more paragraph, shown after the answer only when the site has a support link. */
  support?: string;
  /** True while the answer isn't final: the page marks it as a draft. */
  draft?: boolean;
};

export type FaqGroup = {
  id: string;
  heading: string;
  items: FaqItem[];
};

/** A form field's copy: its label, and an optional hint under it. */
export type FieldCopy = { label: string; hint?: string };

/** What a public form says once it's sent (announced politely). */
export type FormThanksContent = { heading: string; body: string };

/** The waitlist form (the waitlist dialog). */
export type WaitlistFormContent = {
  email: FieldCopy;
  /** The heading over the fields that can be left empty. */
  optional: string;
  firstName: FieldCopy;
  /** `none` is the empty first option. */
  caringFor: FieldCopy & { none: string };
  heardFrom: FieldCopy;
  submit: string;
  sending: string;
  thanks: FormThanksContent;
};

/** The waitlist dialog: its title and body, its close button's name, and the form. */
export type WaitlistDialogContent = {
  id: string;
  heading: string;
  body: string;
  close: string;
  form: WaitlistFormContent;
};

/** The contact page: its only `h1`, a lead, the form, and other ways to reach the team. */
export type ContactPageContent = {
  meta: PageMeta;
  heading: string;
  lead: string;
  form: {
    name: FieldCopy;
    email: FieldCopy;
    topic: FieldCopy & { none: string };
    message: FieldCopy;
    submit: string;
    sending: string;
    thanks: FormThanksContent;
  };
  /** Short notes beside the form (privacy requests, response times); `help` adds a line linking to the help site. */
  notes: { heading: string; body: string; help?: { text: string; link: string } }[];
};

/**
 * A page's content in another language: the English module's shape with any
 * words. A list the English types as a tuple keeps its length, so a section
 * left out of a translation fails `typecheck`. A word choice from a closed
 * set (a picture's name) stays that choice; a link's `href` is the
 * translation's own address.
 */
export type Translated<T> = T extends string
  ? string extends T
    ? string
    : T
  : T extends readonly unknown[]
    ? { [K in keyof T]: Translated<T[K]> }
    : T extends object
      ? { [K in keyof T]: K extends "href" ? string : Translated<T[K]> }
      : T;

/** Home's band that offers the app: shown only where a store has it. */
export type AppBandContent = {
  id: string;
  heading: string;
  /** On an Android phone that has the app already: the heading, and the button that opens it. */
  haveHeading: string;
  open: string;
  body: string;
  code: string;
  codeAlt: string;
};

/** Home's film: its still's description, its controls' words, and what it shows, told in words. */
export type JotFilmContent = {
  stillAlt: string;
  label: string;
  play: string;
  captions: string;
  /** The sound button, by what its press does. */
  sound: { on: string; off: string };
  /** The Share button, its words once the link is copied, and those over the address when it can't be. */
  share: { label: string; copied: string; byHand: string };
  story: { heading: string; body: string[] };
};

/** Home's section on Jot, beside its film. */
export type JotContent = { id: string; heading: string; body: string[]; film: JotFilmContent };
