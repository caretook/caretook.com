import { describe, expect, test } from "vitest";
import { renderWithDevice } from "../../../../../test/device";
import { at, fx, recipientHome, TEST_TIME_ZONE } from "../../../../../test/fixtures";
import { fixClock, waitUntil } from "../../../../../test/found";
import { deviceZone, recipientTime, SECOND_ZONE } from "../../../../../test/zone";
import { rows, rowWith, setView, TIMELINE_ROUTES, TIMELINE_URL } from "./timelineWorld";
import { zonedInstant } from "@caretook/data/domain";

// Doses across midnight with the device and the recipient in different zones
// (B-372). The recipient is in Los Angeles; `web:components` runs the device
// there too, `web:components:ny` in New York, three hours ahead. A dose given
// at 22:30 in Los Angeles is 01:30 the next day in New York: the timeline
// shows it on the viewer's day at the viewer's time, with the recipient's time
// beside it, and one at 20:30 stays on the day before in both.

const inNewYork = deviceZone() === SECOND_ZONE;

const LATE = fx.medication({ name: "Sennaquil", strength: "10 mg" });
const EARLY = fx.medication({ name: "Doloramine", strength: "5 mg" });

const dayOf = (text: string) => rowWith(text)?.closest("section")?.querySelector("h3")?.textContent?.trim();
const timeOf = (text: string) => rowWith(text)?.querySelector("time")?.textContent?.trim();
const elsewhereOf = (text: string) =>
  [...(rowWith(text)?.querySelectorAll("p") ?? [])]
    .map((p) => p.textContent?.trim())
    .find((t) => t?.includes(" in "));

describe("a dose across midnight", () => {
  test("the recipient is in Los Angeles; the device in its project's zone", () => {
    expect(TEST_TIME_ZONE).toBe("America/Los_Angeles");
    expect([TEST_TIME_ZONE, SECOND_ZONE]).toContain(deviceZone());
  });

  test("the timeline puts it on the viewer's day at the viewer's time, with the recipient's time beside it in New York", async () => {
    // 13:00 on Wed Jun 9 2027 in Los Angeles (16:00 in New York).
    fixClock(zonedInstant("2027-06-09", "13:00", TEST_TIME_ZONE));
    await renderWithDevice({
      route: TIMELINE_ROUTES,
      url: TIMELINE_URL,
      role: "caretaker",
      fixtures: [
        LATE,
        EARLY,
        // Tue Jun 8, 22:30 in Los Angeles: Wed Jun 9, 01:30 in New York.
        fx.dose({ medicationId: LATE.id, occurredAt: at(recipientTime(1, 22, 30)) }),
        // Tue Jun 8, 20:30 in Los Angeles: 23:30 the same day in New York.
        fx.dose({ medicationId: EARLY.id, occurredAt: at(recipientTime(1, 20, 30)) }),
      ],
    });
    await waitUntil(() => rows().length >= 2 && dayOf("Sennaquil") && dayOf("Doloramine"), "both doses");

    if (inNewYork) {
      expect(dayOf("Sennaquil")).toBe("Today");
      expect(timeOf("Sennaquil")).toBe("1:30 AM");
      expect(elsewhereOf("Sennaquil")).toBe("10:30 PM in Los Angeles");
      expect(dayOf("Doloramine")).toBe("Yesterday");
      expect(timeOf("Doloramine")).toBe("11:30 PM");
      expect(elsewhereOf("Doloramine")).toBe("8:30 PM in Los Angeles");
    } else {
      expect(dayOf("Sennaquil")).toBe("Yesterday");
      expect(timeOf("Sennaquil")).toBe("10:30 PM");
      expect(elsewhereOf("Sennaquil")).toBeUndefined();
      expect(dayOf("Doloramine")).toBe("Yesterday");
      expect(timeOf("Doloramine")).toBe("8:30 PM");
    }
  });
});

// The recipient's time, when their zone isn't the viewer's, is the line
// right under the entry's title in both looks, above its other lines.
describe("a recipient in another zone", () => {
  const TOKYO = "Asia/Tokyo";
  const TITLE = "Clinic visit abroad";
  const TEXT = "Asked about the travel vaccines.";
  const clinic = fx.provider({ name: "Dr. Ines Ward" });
  const visit = fx.event({
    title: TITLE,
    timeZone: TOKYO,
    occurredAt: at(recipientTime(0, 9, 0)),
    text: TEXT,
  });

  test("shows their time directly below the title, before the details and text", async () => {
    fixClock(zonedInstant("2027-06-09", "13:00", TEST_TIME_ZONE));
    await renderWithDevice({
      route: TIMELINE_ROUTES,
      url: TIMELINE_URL,
      role: "caretaker",
      fixtures: [fx.recipient({ timeZone: TOKYO }), clinic, visit, fx.link(visit.id, clinic.id)],
    });
    const row = () => rowWith(TITLE);
    for (const look of ["Condensed", "Full"] as const) {
      await setView(look);
      await waitUntil(() => !!row()?.querySelector("[data-with]"), `the visit's with line (${look})`);
      const li = row()!;
      const lead = li.querySelector("time")!.closest("div.flex")!;
      const zone = lead.nextElementSibling;
      expect(zone?.matches("[data-other-zone]"), look).toBe(true);
      expect(zone?.textContent).toContain("Tokyo");
      // The details and the text come after it.
      const following = (el: Element | null) =>
        !!el && !!(zone!.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
      expect(following(li.querySelector("[data-with]")), look).toBe(true);
      const text = [...li.querySelectorAll("p")].find((p) => p.textContent === TEXT);
      expect(following(text ?? null), look).toBe(true);
    }
  });
});

// The recipient's place (their home's "City, State") names their zone
// in that line, whatever zone the entry was written in.
describe("the recipient's place", () => {
  const TOKYO = "Asia/Tokyo";
  const home = fx.event({
    title: "Walk by the river",
    timeZone: TOKYO,
    occurredAt: at(recipientTime(0, 9, 0)),
  });
  const away = fx.event({
    title: "Call from the airport",
    timeZone: "Europe/Paris",
    occurredAt: at(recipientTime(0, 8, 0)),
  });

  test("names their place and time on every entry, one written in a third zone too", async () => {
    fixClock(zonedInstant("2027-06-09", "13:00", TEST_TIME_ZONE));
    await renderWithDevice({
      route: TIMELINE_ROUTES,
      url: TIMELINE_URL,
      role: "caretaker",
      fixtures: [
        fx.recipient({ timeZone: TOKYO }),
        recipientHome({ city: "Ashford", state: "Kanto" }),
        home,
        away,
      ],
    });
    await waitUntil(
      () => elsewhereOf("Walk by the river") && elsewhereOf("Call from the airport"),
      "both rows",
    );
    // 9:00 and 8:00 in Los Angeles are 1:00 and 0:00 the next day in Tokyo.
    expect(elsewhereOf("Walk by the river")).toBe("1:00 AM in Ashford, Kanto");
    expect(elsewhereOf("Call from the airport")).toBe("12:00 AM in Ashford, Kanto");
  });
});
