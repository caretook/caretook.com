import type { QuickEntryReading } from "@caretook/data/schema";

import { expect, test } from "vitest";
import { buildCards, cardsAnnouncement } from "./quickEntryCards";

const at = "2026-03-01T09:00:00.000Z";
const none = { chosen: new Map<string, number>(), removed: new Set<string>() };
const titleOf = (r: QuickEntryReading) => r.label;

const vital = (value: number, warnings: QuickEntryReading["warnings"]): QuickEntryReading => ({
  kind: "vital",
  label: "Vital",
  actions: [{ type: "logVital", readings: [{ type: "heartRate", value }], occurredAt: at }],
  confidence: 0.95,
  warnings,
});

test("a card with notices is announced with them after its title, in the order shown", () => {
  const cards = buildCards(
    [
      {
        text: "hr 190",
        readings: [
          vital(190, [
            { message: "Heart rate is unusually high", blocking: false },
            { message: "Check the time", blocking: false },
          ]),
        ],
      },
      { text: "hr 70", readings: [vital(70, [])] },
    ],
    none,
    titleOf,
  );
  expect(cards[0]!.notices).toEqual(["Heart rate is unusually high", "Check the time"]);
  expect(cardsAnnouncement(cards, titleOf)).toBe(
    "2 cards: Vital, Vital, Heart rate is unusually high, Check the time; Vital, Vital",
  );
});
