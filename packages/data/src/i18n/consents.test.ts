import { describe, expect, it } from "vitest";
import {
  ATTESTATION_TEXT,
  CONNECTOR_CONSENT_TEXT,
  CONSENT_TEXT,
  DETAILS_CONSENT_TEXT,
  SHARED_WITH_MEMBERS,
} from "../db/schema";
import { LEGAL_CHECKBOX_PARTS, LEGAL_DOCUMENTS, legalCheckboxText } from "../domain";
import { consents } from "./en/consents";
import es from "./es/consents";
import { serverText } from "./server";

const { text } = consents;
const documents = LEGAL_CHECKBOX_PARTS.flatMap((part) => (typeof part === "string" ? [] : [part.document]));

/** The tags of a sentence, each with what it holds. */
const tagged = (sentence: string) =>
  [...sentence.matchAll(/<(\w+)>(.*?)<\/\1>/g)].map(([, tag, held]) => [tag, held]);

describe("the consents' English", () => {
  it("is word for word each versioned constant", () => {
    expect(text.join).toBe(CONSENT_TEXT);
    expect(text.attestation).toBe(ATTESTATION_TEXT);
    expect(text.calendarDetails).toBe(DETAILS_CONSENT_TEXT);
    expect(text.connector).toBe(CONNECTOR_CONSENT_TEXT);
  });

  it("lists what a group shares, in order, each keyed by its own word", () => {
    expect(Object.entries(text.shared)).toEqual(
      SHARED_WITH_MEMBERS.map((word) => [word.toLowerCase(), word]),
    );
  });

  it("has the legal checkbox's parts as one sentence, a tag per document", () => {
    const sentence = LEGAL_CHECKBOX_PARTS.map((part) =>
      typeof part === "string"
        ? part
        : `<${part.document}>${LEGAL_DOCUMENTS[part.document].label}</${part.document}>`,
    ).join("");
    expect(text.legal.agree).toBe(sentence);
    expect(text.legal.agree.replace(/<\/?\w+>/g, "")).toBe(legalCheckboxText());
  });

  it("names each legal document by its label", () => {
    expect(Object.entries(text.legal.documents)).toEqual(
      Object.entries(LEGAL_DOCUMENTS).map(([document, { label }]) => [document, label]),
    );
  });
});

describe("the consents' Spanish", () => {
  it("links the same documents as the checkbox, each by the name it has elsewhere", () => {
    expect(tagged(es.text.legal.agree)).toEqual(
      documents.map((document) => [document, es.text.legal.documents[document]]),
    );
  });

  it("is what a Spanish reader is shown", () => {
    const spanish = serverText("es", { throwOnMissing: true });
    const shown = spanish.t("join", { ns: "consents" });
    expect(shown).toBe(es.text.join);
    expect(shown).not.toBe(CONSENT_TEXT);
  });
});
