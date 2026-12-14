import { describe, expect, test } from "vitest";

import { textContrast } from "../../../test/contrast";
import { renderInRouter } from "../../../test/device";
import { at, fx } from "../../../test/fixtures";
import { found, waitUntil } from "../../../test/found";
import { openTimeline, rowWith, setView } from "../../routes/app/groups/timeline/timelineWorld";
import { SeverityBadge } from "./index";

// A symptom's severity is a colored "n/10" badge on its row in both looks; an
// unrated symptom and a vital have none. The badge's words stay readable at
// the green, amber and red ends in both themes.

const minutesAgo = (m: number) => at(new Date(Date.now() - m * 60_000));
const FIXTURES = [
  fx.symptom({ occurredAt: minutesAgo(5), name: "Headache", severity: 7 }),
  fx.symptom({ occurredAt: minutesAgo(10), name: "Dizzy", severity: 0 }),
  fx.symptom({ occurredAt: minutesAgo(15), name: "Cough", severity: null as never }),
  fx.vital({ occurredAt: minutesAgo(20), readings: [{ type: "heartRate", value: 66 }] } as never),
];

const badgeIn = (name: string) => rowWith(name)?.querySelector<HTMLElement>("[data-severity]") ?? null;

describe("the severity badge on rows", () => {
  test("a rated symptom shows its number out of 10, 0 included; an unrated one and a vital show none, in both looks", async () => {
    await openTimeline({ fixtures: FIXTURES });
    for (const look of ["Condensed", "Full"] as const) {
      await setView(look);
      await waitUntil(() => rowWith("Headache")?.dataset.look === look.toLowerCase(), `${look} rows`);
      expect(badgeIn("Headache")?.textContent, look).toBe("7/10");
      expect(badgeIn("Dizzy")?.textContent, look).toBe("0/10");
      expect(await found(() => rowWith("Cough")), look).not.toBeNull();
      expect(badgeIn("Cough"), look).toBeNull();
      expect(document.querySelectorAll("[data-severity]").length, look).toBe(2);
    }
  });
});

describe("the severity badge's words", () => {
  test.each(["light", "dark"] as const)("keep 4.5:1 at 0, 5 and 10 in %s", async (theme) => {
    await renderInRouter(
      <>
        {[0, 5, 10].map((n) => (
          <SeverityBadge key={n} value={n} />
        ))}
      </>,
      { theme },
    );
    for (const n of [0, 5, 10]) {
      const badge = document.querySelector<HTMLElement>(`[data-severity="${n}"]`)!;
      expect(textContrast(badge), `${n} in ${theme}`).toBeGreaterThanOrEqual(4.5);
    }
  });
});
