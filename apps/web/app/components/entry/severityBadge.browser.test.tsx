import { describe, expect, test } from "vitest";

import { textContrast } from "../../../test/contrast";
import { renderInRouter } from "../../../test/device";
import { at, fx } from "../../../test/fixtures";
import { found, waitUntil } from "../../../test/found";
import { openTimeline, rows, rowWith, setView } from "../../routes/app/groups/timeline/timelineWorld";
import { DaySummaryLine } from "../../routes/app/groups/timeline/DaySummaryLine";
import { SeverityBadge } from "./index";

// A symptom's severity is a colored "n/10" badge on its row in both looks; an
// unrated symptom and a vital have none. The badge's words stay readable at
// the green, amber and red ends in both themes.

// Minutes before the test clock's noon on 2027-06-08.
const earlier = (m: number) => at(new Date(Date.UTC(2027, 5, 8, 18, 0) - m * 60_000));
const FIXTURES = [
  fx.symptom({ occurredAt: earlier(5), name: "Headache", severity: 7 }),
  fx.symptom({ occurredAt: earlier(10), name: "Dizzy", severity: 0 }),
  fx.symptom({ occurredAt: earlier(15), name: "Cough", severity: null as never }),
  fx.vital({ occurredAt: earlier(20), readings: [{ type: "heartRate", value: 66 }] } as never),
];

/** The rows' badges alone: the day's summary above them draws its own. */
const rowBadges = () => rows().flatMap((li) => [...li.querySelectorAll("[data-severity]")]);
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
      expect(rowBadges().length, look).toBe(2);
    }
  });
});

describe("the compact badge in a day's summary", () => {
  test("keeps the line and the expanded list as tall as an unrated symptom's", async () => {
    const unrated = { kind: "symptom" as const, text: "Cough" };
    const rated = { ...unrated, text: "Cough 10", rating: { value: 10, start: 6 } };
    await renderInRouter(
      <>
        {[unrated, rated].map((part) => (
          <DaySummaryLine
            key={part.text}
            summary={{ parts: [part], highlights: [part], lines: [{ label: "Symptoms", parts: [part] }] }}
          />
        ))}
      </>,
    );
    const [plain, badged] = [...document.querySelectorAll("[data-day-summary]")].map((summary) => ({
      badges: summary.querySelectorAll("[data-severity]").length,
      heights: [...summary.querySelectorAll("button, li")].map((el) => el.getBoundingClientRect().height),
    }));
    expect(plain?.badges).toBe(0);
    expect(badged?.badges, "one in the line, one in the list").toBe(2);
    expect(plain?.heights[0]).toBeGreaterThan(0);
    expect(badged?.heights).toEqual(plain?.heights);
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
