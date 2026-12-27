import { describe, expect, it } from "vitest";
import { saysTwoWays } from "./twoWays";

describe("directions that say two things side by side", () => {
  it.each([
    "1 puff 2 puffs every 4 hours as needed",
    "1 tablet every 8 hours every 12 hours",
    "1 tablet daily BID",
    "Take 1 tablet once daily twice daily",
    "1 capsule three times a day BID",
    "Take 1 tablet by mouth twice daily daily at bedtime",
    "Take 1 tablet by mouth three times daily daily with breakfast",
    "1 tablet every 6 hours daily at bedtime",
    "1 tablet twice daily daily",
    "1 tablet twice daily, daily at noon",
    "5 ml 10 ml daily",
    "1 teaspoon, 2 teaspoons daily",
    "1 tablet every day twice a day",
    "1 tablet nightly twice daily",
    "1 tablet every night BID",
    "1 tablet daily, BID",
    "1 puff, 2 puffs daily",
  ])("%j does", (directions) => {
    expect(saysTwoWays(directions)).toBe(true);
  });

  it.each([
    "1 tablet twice daily",
    "1 tablet BID every 12 hours",
    "1 tablet once daily every 24 hours",
    "1 tablet daily at bedtime",
    "Take 2 tablets daily, then 1 tablet twice daily",
    "1 tablet every 4 hours up to 4 times a day",
    "1-2 tablets every 4-6 hours as needed",
    "1 tablet in the morning 2 tablets at bedtime",
    "2 puffs 4 times a day",
    "inject 10 units daily",
    "1 tablet every day, three times a day",
    "Take 1 tablet twice daily, every day",
    "1 tablet twice a day every day",
    "1 tablet every 12 hours every day",
    "1 tablet every 8 hours, daily",
    "1 tablet once daily, every night",
    "1 tablet nightly at bedtime",
    "1 tablet twice daily, every 12 hours",
    "1 tablet in the morning, 2 tablets at bedtime",
    "Take 5 ml twice daily, 10 ml at bedtime",
    "1 tablet, 1 tablet at noon",
    "",
  ])("%j doesn't", (directions) => {
    expect(saysTwoWays(directions)).toBe(false);
  });
});
