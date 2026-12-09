import { wordsOf } from "@caretook/data/i18n";
import { serverText } from "@caretook/data/i18n/server";
import { describe, expect, it } from "vitest";
import { remindSummary } from "../calendars/remindMe";
import { askedOn, connectClients, guideView } from "./connectGuide";
import { returningNote } from "./connectSuccess";

// The builders speak the language of the words they're given, and English without.
const spanish = wordsOf(serverText("es", { throwOnMissing: true }), "es");

describe("the connections builders in Spanish", () => {
  it("write a whole sentence each, with the day and the lead labels in Spanish", () => {
    expect(remindSummary({ mode: "default" }, { remindersOn: true, reminderLeads: [60] }, spanish)).toBe(
      "Correo: 1 h antes",
    );
    expect(askedOn("2026-11-21T18:00:00.000Z", undefined, "UTC", spanish)).toBe(
      "Lo pediste el 21 de noviembre",
    );
    expect(returningNote("Claude", 1000, spanish)).toBe("Te llevamos de vuelta a Claude en 1 segundo.");
    expect(returningNote("Claude", 5000, spanish)).toContain("5 segundos");
  });

  it("keep each client's steps and help link, and the guide's notes", () => {
    const [claude] = connectClients(spanish);
    expect(claude?.steps).toHaveLength(4);
    expect(claude?.help.href).toBe(connectClients()[0]?.help.href);
    expect(guideView("account", [], false, spanish)).toMatchObject({ show: "off" });
  });
});
