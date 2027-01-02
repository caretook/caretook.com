import type { Review, Text } from "./namespace";

import { describe, expect, it } from "vitest";
import { MAX_FILE_SIZE_TEXT } from "../domain/documents/fileLimit";
import { LANGUAGES } from "../db/schema/app-shell/language";
import { INVITE_TTL_DAYS } from "../db/schema/care-groups/inviteRules";
import { ENGLISH, serverText, TRANSLATIONS } from "./server";

/** Every entry by its dotted key. */
const flat = (text: Text, prefix = ""): Record<string, string> =>
  Object.fromEntries(
    Object.entries(text).flatMap(([key, value]) =>
      typeof value === "string" ? [[prefix + key, value]] : Object.entries(flat(value, `${prefix}${key}.`)),
    ),
  );
const placeholders = (text: string) =>
  [...new Set([...text.matchAll(/\{\{\s*([^},\s]+)[^}]*\}\}/g)].map((m) => m[1]))].sort();

/** The English entry a translation's answers to: an extra plural form (`_many`) answers to `_other`. */
const sourceKey = (key: string, english: Record<string, string>) =>
  key in english ? key : key.replace(/_[a-z]+$/, "_other");

/** What's wrong with a translation of `english`, by key. */
const problems = (language: string, english: Record<string, string>, translated: Record<string, string>) => {
  const found: string[] = [];
  for (const [key, value] of Object.entries(translated)) {
    const source = english[sourceKey(key, english)];
    if (source === undefined) found.push(`${key}: not in English`);
    else if (placeholders(source).join() !== placeholders(value).join())
      found.push(`${key}: placeholders differ`);
    if (!value.trim()) found.push(`${key}: empty`);
  }
  const forms = new Intl.PluralRules(language).resolvedOptions().pluralCategories;
  for (const key of Object.keys(english).filter((k) => k.endsWith("_other")))
    for (const form of forms) {
      const wanted = key.replace(/_other$/, `_${form}`);
      if (!(wanted in translated)) found.push(`${wanted}: missing plural form`);
    }
  for (const key of Object.keys(english)) if (!(key in translated)) found.push(`${key}: missing`);
  return found;
};

describe.each(Object.entries(TRANSLATIONS))("the %s catalog", (language, namespaces) => {
  it("has every English namespace, once", () => {
    expect(namespaces.map((n) => n.ns).sort()).toEqual(ENGLISH.map((n) => n.ns).sort());
  });

  it("marks every namespace as unreviewed, or names who reviewed it and when", () => {
    // A cast or spread can drop the marker the type asks for: read what each namespace really holds.
    const marked = (reviewed: Review | undefined) =>
      reviewed === false || Boolean(reviewed?.by.trim() && reviewed.on.trim());
    const unmarked = namespaces.filter((n) => !marked(n.reviewed as Review | undefined)).map((n) => n.ns);
    expect(unmarked).toEqual([]);
  });

  it.each(namespaces.map((n) => [n.ns, n] as const))("matches English: %s", (ns, namespace) => {
    const english = ENGLISH.find((n) => n.ns === ns);
    expect(problems(language, flat(english?.text ?? {}), flat(namespace.text))).toEqual([]);
  });
});

describe("the parity check", () => {
  it("names a wrong placeholder, a missing plural form, and a key on one side only", () => {
    const english = {
      sent: "To {{email}}",
      days_one: "{{count}} day",
      days_other: "{{count}} days",
      gone: "x",
    };
    const spanish = {
      sent: "A {{correo}}",
      days_one: "{{count}} día",
      days_other: "{{count}} días",
      extra: "x",
    };
    expect(problems("es", english, spanish)).toEqual([
      "sent: placeholders differ",
      "extra: not in English",
      "days_many: missing plural form",
      "gone: missing",
    ]);
  });
});

describe("an instance", () => {
  it("speaks its own language, whatever others are made", () => {
    const [english, spanish] = LANGUAGES.map((language) => serverText(language, { throwOnMissing: true }));
    const say = (text: typeof english) =>
      text?.t("messages.emailChanged", { ns: "auth", email: "a@example.com" });
    expect(say(english)).toBe("Your email is changed. It's now a@example.com.");
    expect(say(spanish)).toBe("Tu correo cambió. Ahora es a@example.com.");
  });

  it("falls back to English when the language has no entry", () => {
    const text = serverText("es", { throwOnMissing: true });
    text.addResourceBundle("en", "auth", { onlyEnglish: "English only" }, true);
    // @ts-expect-error -- not a key: the catalogs' types refuse it
    expect(text.t("onlyEnglish", { ns: "auth" })).toBe("English only");
  });

  it.each([
    ["en", ["See it in timeline", "See both in timeline", "See all 3 in timeline"]],
    ["es", ["Verlo en la cronología", "Ver los dos en la cronología", "Ver los 3 en la cronología"]],
  ] as const)("says both for two things, and a number only past that: %s", (language, wanted) => {
    const text = serverText(language, { throwOnMissing: true });
    const say = (count: number) => text.t("results.seeTimeline", { ns: "search", count });
    expect([1, 2, 3].map(say)).toEqual(wanted);
  });

  it("counts two like any other number where a text has no words for both", () => {
    const text = serverText("en", { throwOnMissing: true });
    expect(text.t("labs.count", { ns: "scan", count: 2 })).toBe("2 results");
    // With a plain word beside its counted forms too.
    expect(text.t("paper.files", { ns: "scan", count: 2 })).toBe("2 files");
    expect(text.t("paper.files", { ns: "scan" })).toBe("Files");
  });

  it("throws where a text is asked for by a context or an ordinal, which none has", () => {
    const text = serverText("en", { throwOnMissing: true });
    const ask = (by: object) => () => text.t("paper.files", { ns: "scan", count: 1, ...by } as never);
    expect(ask({ context: "short" })).toThrow("no text has a context or an ordinal");
    expect(ask({ ordinal: true })).toThrow("no text has a context or an ordinal");
  });

  it("throws on a missing key where asked to, and shows the key otherwise", () => {
    expect(() =>
      // @ts-expect-error -- not a key: the catalogs' types refuse it
      serverText("en", { throwOnMissing: true }).t("no.such.key", { ns: "auth" }),
    ).toThrow("no.such.key");
    // @ts-expect-error -- not a key: the catalogs' types refuse it
    expect(serverText("en").t("no.such.key", { ns: "auth" })).toBe("no.such.key");
  });
});

describe("a confirmation that we've emailed you a link (B-3058)", () => {
  // Each names the spam folder, where a first email from us often lands. An invite sent to someone
  // else isn't one: its reader isn't the one opening the email.
  const KEYS = [
    ["auth", "messages.signInSent"],
    ["auth", "messages.resetSent"],
    ["auth", "messages.verifySent"],
    ["auth", "messages.emailChangeApproved"],
    ["joining", "verify.pending"],
    ["joining", "verify.pendingNoEmail"],
    ["accountSettings", "email.asked"],
  ] as const;

  it.each([["en", ENGLISH] as const, ...Object.entries(TRANSLATIONS)])(
    "says check spam in %s",
    (_, namespaces) => {
      for (const [ns, key] of KEYS) {
        const text = flat(namespaces.find((n) => n.ns === ns)?.text ?? {})[key];
        expect(text, `${ns}:${key}`).toMatch(/spam/i);
      }
    },
  );
});

describe("the invite lifetime in the invite wording", () => {
  // Each says how long an invite works for: the number comes from the caller, never the catalog.
  const KEYS = [
    ["auth", "appInvite.closed.expired.message"],
    ["auth", "appInvites.intro"],
    ["emails", "groupInvite.footer"],
    ["emails", "appInvite.footer"],
    ["emails", "ownerInvite.footer"],
    ["joining", "invite.closed.expired.message"],
    ["members", "invite.intro"],
  ] as const;

  it.each([["en", ENGLISH] as const, ...Object.entries(TRANSLATIONS)])(
    "takes {{days}} in %s",
    (_, namespaces) => {
      for (const [ns, key] of KEYS) {
        const text = flat(namespaces.find((n) => n.ns === ns)?.text ?? {})[key];
        expect(text, `${ns}:${key}`).toContain("{{days}}");
        expect(text, `${ns}:${key}`).not.toMatch(/\d/);
      }
    },
  );

  it.each(LANGUAGES)("says the invite lifetime in %s", (language) => {
    const text = serverText(language, { throwOnMissing: true });
    expect(text.t("invite.intro", { ns: "members", days: INVITE_TTL_DAYS })).toContain(
      String(INVITE_TTL_DAYS),
    );
  });
});

describe("the file size in the documents wording", () => {
  const say = (language: (typeof LANGUAGES)[number]) => {
    const text = serverText(language, { throwOnMissing: true });
    return {
      fileHelp: text.t("documents.sheet.fileHelp", { ns: "profilePages" }),
      tooLarge: text.t("documents.refused.tooLarge", { ns: "profilePages" }),
      tooLargeError: text.t("codes.documentService.tooLarge", { ns: "errors" }),
      uploadFailed: text.t("documents.refused.uploadFailed", { ns: "profilePages" }),
      sizeMismatch: text.t("codes.documentService.sizeMismatch", { ns: "errors" }),
    };
  };

  it.each(LANGUAGES)("says the shared size text in %s", (language) => {
    const { fileHelp, tooLarge, tooLargeError } = say(language);
    for (const rendered of [fileHelp, tooLarge, tooLargeError])
      expect(rendered).toContain(MAX_FILE_SIZE_TEXT);
  });

  it("holds no literal size in megabytes in either catalog", () => {
    const literalSize = /\d\s*MB\b/;
    for (const namespaces of Object.values(TRANSLATIONS))
      for (const { text } of namespaces) expect(JSON.stringify(text)).not.toMatch(literalSize);
    for (const { text } of ENGLISH) expect(JSON.stringify(text)).not.toMatch(literalSize);
  });

  it.each(LANGUAGES)("words a failed upload apart from a size mismatch in %s", (language) => {
    const { uploadFailed, sizeMismatch } = say(language);
    expect(uploadFailed).not.toBe(sizeMismatch);
  });
});
