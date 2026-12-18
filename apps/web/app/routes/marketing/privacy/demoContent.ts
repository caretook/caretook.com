import type { PageMeta } from "../sections/types";

/**
 * The demo build's privacy page (`/privacy` on demo.caretook.com), in place of
 * the full policy (B-2601). Short on purpose, and every sentence must be true
 * of the demo: check a change against _Demo_ in `ops/data-copies.md` and the
 * code. The Spanish one says the same: change both.
 */
export type DemoPrivacyContent = {
  meta: PageMeta;
  /** The page's only `h1`. */
  heading: string;
  intro: string[];
  /** Text holds `[text](/path)` links, as the legal pages' does. */
  sections: { id: string; heading: string; body: string[] }[];
  /** After the sections: how to reach us, the notice that also applies, who runs Caretook. */
  closing: string;
};

export const demoContent: DemoPrivacyContent = {
  meta: {
    title: "Privacy on the demo",
    description: "What the Caretook demo keeps about you, who sees it, and when it's deleted.",
  },
  heading: "Privacy on the demo",
  intro: [
    "This demo is for trying Caretook with made-up families. Please don't enter real health information or real people's names.",
  ],
  sections: [
    {
      id: "what-we-keep",
      heading: "What we keep",
      body: [
        "The email address you enter, which we use to send your demo link. What you add or change in your copy of the demo. Any problem report you send us: your words, any picture you attach, and technical details such as your browser and kind of screen. The IP address and browser of each sign-in, and basic connection logs, which keep the demo running and safe.",
        "Your browser also keeps a copy of your demo, so it works offline. Signing out deletes that copy.",
      ],
    },
    {
      id: "sharing",
      heading: "Who sees it",
      body: [
        "Our team, and the companies that host the demo, sync it, send its email and run the AI tools our team may use on problem reports. We don't sell it or use it for ads.",
        "We add your email address to our beta list only if you ask to join it. It then stays on the beta list until you ask us to take it off, even after the demo is cleared.",
      ],
    },
    {
      // The terms and the health data notice link to `/privacy#deletion`.
      id: "deletion",
      heading: "When it's deleted",
      body: [
        "Expect everything in the demo to be deleted every few days: your demo account, your email address and what you added. You can also delete your account at any time, in Settings, Account.",
        'A few things stay longer. Copies in our database\'s backups, the emails we sent you and connection logs go within about five weeks. If email to your address bounces or is reported as spam, we keep a record of the address. Our log of staff actions, which can include an email address, stays too. When we clear the demo, the problem reports you sent stay so we can fix them, without your account. A report keeps your email address only if you ticked "You can send me an email to discuss this problem" on it, so we can write to you about it; without that tick the address goes too, and we can no longer tell who sent one, unless its words or picture show it. We delete a report 90 days after we close it. If you delete your account, your reports go with it.',
      ],
    },
  ],
  closing:
    "Questions, or want it deleted sooner? Write to privacy@caretook.com. Our [Consumer health data notice](/health-data-privacy) also applies here. Caretook is run by Interrobang Consulting, LLC.",
};
