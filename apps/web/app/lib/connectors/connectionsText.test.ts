import { connections, ENGLISH, wordsOf } from "@caretook/data/i18n";
import { serverText } from "@caretook/data/i18n/server";
import { describe, expect, it } from "vitest";
import { connectClients, guideView } from "./connectGuide";

// The guide's builders speak the language of the words they're given.
const spanish = wordsOf(serverText("es", { throwOnMissing: true }), "es");

describe("the connect guide in Spanish", () => {
  it("keeps each client's steps and help link", () => {
    const english = connectClients(ENGLISH);
    const translated = connectClients(spanish);
    expect(translated.map((c) => c.steps.length)).toEqual(english.map((c) => c.steps.length));
    expect(translated.map((c) => c.help.href)).toEqual(english.map((c) => c.help.href));
    expect(translated[0]?.steps).not.toEqual(english[0]?.steps);
  });

  it("shows the off note in its own words", () => {
    const view = guideView({ role: "caretaker", enabled: false }, false, spanish);
    expect(view).toMatchObject({ show: "off" });
    expect(view).not.toEqual({ show: "off", note: connections.text.guide.off.member });
  });
});
