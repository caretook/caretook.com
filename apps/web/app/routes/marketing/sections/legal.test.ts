import { accountSettings, settings } from "@caretook/data/i18n";
import { serverText } from "@caretook/data/i18n/server";
import { describe, expect, it } from "vitest";

import { content as accessibility } from "../accessibility/content";
import { contentEs as accessibilityEs } from "../accessibility/content.es";
import { content as deleteAccount } from "../delete-account/content";
import { contentEs as deleteAccountEs } from "../delete-account/content.es";
import { content as healthData } from "../health-data-privacy/content";
import { contentEs as healthDataEs } from "../health-data-privacy/content.es";
import { content as privacy } from "../privacy/content";
import { contentEs as privacyEs } from "../privacy/content.es";
import { content as terms } from "../terms/content";
import { contentEs as termsEs } from "../terms/content.es";
import { MARKETING_LINKS, MARKETING_PAGES } from "../site/pages";
import { TOC_MIN_SECTIONS, formatLegalDate, inlineParts } from "./legal";
import type { LegalBlock, LegalPageContent } from "./legal";

// The legal content modules' shape: what the legal page needs to render, so a
// copy edit can't drop the date or a heading's anchor, or bring the draft banner back.
const PAGES: [string, LegalPageContent][] = [
  ["privacy", privacy],
  ["terms", terms],
  ["health-data-privacy", healthData],
  ["accessibility", accessibility],
  ["delete-account", deleteAccount],
];
const SPANISH: Record<string, LegalPageContent> = {
  privacy: privacyEs,
  terms: termsEs,
  "health-data-privacy": healthDataEs,
  accessibility: accessibilityEs,
  "delete-account": deleteAccountEs,
};
/** A block's texts, links and all; a subheading holds none. */
const blockTexts = (b: LegalBlock): string[] =>
  typeof b === "string" ? [b] : "list" in b ? b.list : "steps" in b ? b.steps : [];
const nonEmpty = (s: string) => s.trim().length > 0;
const internalPaths = new Set<string>(MARKETING_PAGES.map((p) => p.path));

describe.each(PAGES)("%s content", (name, page) => {
  it("has a title, a search-length description and an h1", () => {
    expect(nonEmpty(page.meta.title)).toBe(true);
    expect(page.meta.description.length).toBeGreaterThanOrEqual(70);
    expect(page.meta.description.length).toBeLessThanOrEqual(200);
    expect(nonEmpty(page.heading)).toBe(true);
  });

  it("has a real last-updated date, the same in Spanish, and is no draft in either language", () => {
    expect(page.lastUpdated).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(formatLegalDate(page.lastUpdated)).not.toMatch(/invalid/i);
    expect(SPANISH[name]?.lastUpdated).toBe(page.lastUpdated);
    expect([page.draft, SPANISH[name]?.draft]).toEqual([false, false]);
  });

  it("gives every section a unique anchor id, a heading and formal text, and a summary but on the plain how-to", () => {
    const ids = page.sections.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of page.sections) {
      expect(s.id).toMatch(/^[a-z][a-z0-9-]*$/);
      expect(nonEmpty(s.heading)).toBe(true);
      expect(nonEmpty(s.summary ?? "")).toBe(name !== "delete-account");
      expect(s.formal.length).toBeGreaterThan(0);
    }
  });

  it("links only to marketing pages and to sections that exist", () => {
    const texts = [
      ...page.intro,
      ...page.sections.flatMap((s) => [s.summary ?? "", ...s.formal.flatMap(blockTexts)]),
    ];
    const anchors: Record<string, string[]> = Object.fromEntries(
      PAGES.map(([id, p]) => [`/${id}`, p.sections.map((s) => s.id)]),
    );
    for (const part of texts.flatMap(inlineParts)) {
      if (typeof part === "string") continue;
      if (part.href.startsWith("mailto:")) {
        expect(part.href).toBe("mailto:privacy@caretook.com");
        continue;
      }
      // The demo serves the same pages at its own address.
      const [path, hash] = part.href.replace(MARKETING_LINKS.demo, "").split("#");
      if (path) expect(internalPaths).toContain(path);
      if (hash) expect(path ? anchors[path] : page.sections.map((s) => s.id)).toContain(hash);
    }
  });
});

describe("compliance coverage", () => {
  const text = (page: LegalPageContent) => JSON.stringify(page);
  it("covers AGENTS.md's Compliance points", () => {
    for (const point of [
      /HIPAA/,
      /Health Breach Notification Rule/,
      /never sell/i,
      /analytics/,
      /consent/i,
    ]) {
      expect(text(privacy)).toMatch(point);
    }
    for (const point of [/delet/i, /encrypt/i, /train/i, /privacy@caretook\.com/])
      expect(text(privacy)).toMatch(point);
    for (const point of [/My Health My Data/, /appeal/i, /withdraw consent/i, /delete/i]) {
      expect(text(healthData)).toMatch(point);
    }
    expect(text(terms)).toMatch(/medical advice/i);
    // The AI company staff may use is named wherever the service providers are.
    for (const page of [privacy, privacyEs, healthData, healthDataEs])
      expect(text(page)).toMatch(/"Anthropic: /);
  });
});

describe("connecting your own AI assistant", () => {
  const withSection = [
    ["privacy", privacy],
    ["health-data-privacy", healthData],
  ] as const;
  it.each(withSection)("%s has the section with an anchor, which the table of contents lists", (_, page) => {
    expect(page.sections.map((s) => s.id)).toContain("own-assistant");
    // The table of contents is built from every section when there are enough of them.
    expect(page.sections.length).toBeGreaterThanOrEqual(TOC_MIN_SECTIONS);
  });
  it("keeps the promises the code keeps", () => {
    const text = JSON.stringify(privacy.sections.find((s) => s.id === "own-assistant"));
    expect(text).toMatch(/contact details/);
    expect(text).toMatch(/off for every care group until an owner/);
    expect(text).toMatch(/Settings, Devices/);
    expect(text).toMatch(/do not keep a record of what the assistant/);
  });
});

describe("giving through the Support page", () => {
  it("privacy's sharing summary points givers to the Supporting section, in both languages", () => {
    // A gift's details reach the payment processor, so "no one else" must not stand alone.
    for (const page of [privacy, privacyEs])
      expect(page.sections.find((s) => s.id === "sharing")?.summary).toMatch(/\]\(#supporting\)/);
  });
});

describe("what the app really does", () => {
  // One row per page; a page's slice adds its row. Patterns of the old claims
  // that must be gone from every passage of the page, never the new sentences.
  // `deletion` is the section that speaks of deleting, and what it must name.
  const ROWS: {
    name: string;
    page: LegalPageContent;
    deletion: { id: string; names: RegExp[] };
  }[] = [
    {
      name: "privacy",
      page: privacy,
      deletion: { id: "deletion", names: [/Settings/, /privacy@caretook\.com/] },
    },
    {
      name: "health-data-privacy",
      page: healthData,
      deletion: { id: "your-rights", names: [/Settings/, /\]\(#requests\)/] },
    },
    {
      name: "terms",
      page: terms,
      deletion: { id: "ending", names: [/\]\(\/privacy#deletion\)/] },
    },
  ];
  const passages = (page: LegalPageContent) =>
    page.sections.flatMap((s) => [s.summary ?? "", ...s.formal.flatMap(blockTexts)]);
  const sentences = (page: LegalPageContent) => passages(page).flatMap((p) => p.split(/(?<=[.!?])\s+/));

  it.each(ROWS)("$name: no passage that names staff or support speaks of permission", ({ page }) => {
    const staff = passages(page).filter((p) => /\b(staff|support)\b/i.test(p));
    expect(staff.length).toBeGreaterThan(0);
    for (const passage of staff) expect(passage).not.toMatch(/permission/i);
  });

  it.each(ROWS)(
    "$name: deleting names the way in, and no passage ties it to early access",
    ({ page, deletion }) => {
      const section = page.sections.find((s) => s.id === deletion.id);
      const text = JSON.stringify(section ?? null);
      for (const name of deletion.names) expect(text).toMatch(name);
      for (const sentence of sentences(page)) {
        if (/\bdelet/i.test(sentence)) expect(sentence).not.toMatch(/early[\s-]*access/i);
        expect(sentence).not.toMatch(/no self-service|not self-service/i);
        expect(sentence).not.toMatch(/group's owner asks us/i);
      }
    },
  );

  // The terms' own two checks.
  it("says no passage that speaks of free or charge mentions early access", () => {
    const priced = passages(terms).filter((p) => /\b(free|charge)/i.test(p));
    expect(priced.length).toBeGreaterThan(0);
    for (const passage of priced) expect(passage).not.toMatch(/early[\s-]*access/i);
  });

  it("ending says you delete the account yourself, not by asking us", () => {
    const ending = terms.sections.find((s) => s.id === "ending");
    expect(ending?.summary).not.toMatch(/ask us to delete/i);
    expect(ending?.summary).toMatch(/\bdelete your account\b/i);
  });
});

describe("finished pages", () => {
  // A page whose blanks are filled, with its Spanish; a page's slice adds its
  // row. `gone`: old claims that must be in neither language.
  const FINISHED: { name: string; pages: LegalPageContent[]; gone: RegExp[] }[] = [
    {
      name: "privacy",
      pages: [privacy, privacyEs],
      gone: [
        /permanently removed/i,
        /(elimina|borra) de forma permanente/i,
        // Staff may use AI on messages and reports, so only care records are free of it.
        /use AI on your information/i,
        /usa IA con tu información/i,
      ],
    },
    {
      // Use alone never accepts a change.
      name: "terms",
      pages: [terms, termsEs],
      gone: [/continu(ing|ed) (to )?use/i, /(seguir|continuar) usando|uso continuado/i],
    },
    {
      // Backups roll over on their own: nothing is deleted from them on request.
      name: "health-data-privacy",
      pages: [healthData, healthDataEs],
      gone: [/including archives and backups/i, /incluidos los archivos y las copias de seguridad/i],
    },
  ];
  const strings = (value: unknown): string[] =>
    typeof value === "string"
      ? [value]
      : value !== null && typeof value === "object"
        ? Object.values(value).flatMap(strings)
        : [];

  it.each(FINISHED)("$name holds no blank, review note or dropped claim", ({ pages, gone }) => {
    for (const page of pages) {
      const texts = strings(page);
      const plain = texts.flatMap(inlineParts).filter((part) => typeof part === "string");
      expect(plain.filter((part) => /[[\]]/.test(part))).toEqual([]);
      for (const claim of gone) expect(texts.filter((text) => claim.test(text))).toEqual([]);
    }
  });
});

describe("accessibility statement", () => {
  it("is a site page, not one of the accepted legal documents", () => {
    expect(MARKETING_PAGES.find((p) => p.id === "accessibility")).toMatchObject({
      path: "/accessibility",
      area: "site",
    });
  });

  it("has enough sections for a table of contents", () => {
    expect(accessibility.sections.length).toBeGreaterThanOrEqual(TOC_MIN_SECTIONS);
  });

  // The claims test's banned words (site/claims.test.ts, not edited here).
  it("says none of the claims test's banned phrases", () => {
    const text = JSON.stringify(accessibility);
    for (const pattern of [/early[\s-]*access/i, /hipaa/i, /free[\s-]*forever/i, /\b(in)?secure(ly|d)?\b/i]) {
      expect(text).not.toMatch(pattern);
    }
  });
});

describe("the page on deleting an account", () => {
  const steps = (page: LegalPageContent) =>
    page.sections[0]!.formal.flatMap((b) => (typeof b !== "string" && "steps" in b ? b.steps : [])).join(" ");

  it("is a site page, not one of the accepted legal documents", () => {
    expect(MARKETING_PAGES.find((p) => p.id === "delete-account")).toMatchObject({ area: "site" });
  });

  it("walks through the app by the app's own labels, in order, in both languages", () => {
    for (const [page, language] of [
      [deleteAccount, "en"],
      [deleteAccountEs, "es"],
    ] as const) {
      const t = serverText(language).t;
      const words = [
        t(`${settings.ns}:title`),
        t(`${settings.ns}:pages.account.label`),
        t(`${settings.ns}:accountTabs.data`),
        t(`${accountSettings.ns}:delete.button`),
      ];
      const text = steps(page);
      const at = words.map((word) => text.indexOf(word));
      expect(at, words.join()).not.toContain(-1);
      expect(at).toEqual([...at].sort((a, b) => a - b));
    }
  });
});

describe("notifications on a member's devices", () => {
  const sharing = (page: LegalPageContent) => page.sections.find((s) => s.id === "sharing");
  const passages = (page: LegalPageContent) => (sharing(page)?.formal ?? []).flatMap(blockTexts);

  it.each([
    ["privacy", privacy],
    ["health-data-privacy", healthData],
  ] as const)(
    "%s names Apple's, Google's and browsers' push services apart from contracted providers",
    (_, page) => {
      const push = passages(page).filter((t) => /notifications/.test(t) && /Apple/.test(t));
      expect(push.length).toBeGreaterThan(0);
      // Every kind of push, not events alone.
      expect(push.join(" ")).toMatch(/a todo is due, or that something is due or not marked yet, and when/);
      for (const text of push) {
        expect(text).toMatch(/encrypted/);
        expect(text).toMatch(/own terms/);
        expect(text).not.toMatch(/written contracts|on our behalf/);
      }
      expect(sharing(page)?.summary).toMatch(/notifications/);
    },
  );

  it("the privacy policy says a phone's notification holds only when, with its own subheading before the providers", () => {
    const formal = sharing(privacy)?.formal ?? [];
    const heading = (name: string) =>
      formal.findIndex((b) => typeof b !== "string" && "subheading" in b && b.subheading === name);
    expect(heading("Notifications on your devices")).toBeGreaterThan(-1);
    expect(heading("Notifications on your devices")).toBeLessThan(heading("Service providers"));
    const text = formal[heading("Notifications on your devices") + 1];
    expect(text).toMatch(
      /never the name of the person being cared for, a medicine, a title, a place or a contact/,
    );
  });
});

describe("inlineParts", () => {
  it("splits internal links out and leaves placeholders as text", () => {
    expect(inlineParts("Write to [privacy email] or see [the policy](/privacy#deletion).")).toEqual([
      "Write to [privacy email] or see ",
      { text: "the policy", href: "/privacy#deletion" },
      ".",
    ]);
    expect(inlineParts("[Jump](#consent)")).toEqual([{ text: "Jump", href: "#consent" }]);
    expect(inlineParts("[The demo](https://demo.caretook.com/privacy)")).toEqual([
      { text: "The demo", href: "https://demo.caretook.com/privacy" },
    ]);
    expect(inlineParts("[us](mailto:privacy@caretook.com)")).toEqual([
      { text: "us", href: "mailto:privacy@caretook.com" },
    ]);
    expect(inlineParts("[External](https://example.com)")).toEqual(["[External](https://example.com)"]);
  });
});
