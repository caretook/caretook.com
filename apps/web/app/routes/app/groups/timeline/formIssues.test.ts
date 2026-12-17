import type { UnitChoices } from "@caretook/data/schema";

import { wordsOf } from "@caretook/data/i18n";
import { serverText } from "@caretook/data/i18n/server";
import { BP_ORDER_MESSAGE, DEFAULT_UNITS, VITALS } from "@caretook/data/schema";
import { describe, expect, it } from "vitest";
import { issueFor, issueForIn, readingsIssue, vitalFieldIssue } from "./formIssues";

const SPANISH = wordsOf(serverText("es", { throwOnMissing: true }), "es");

const METRIC: UnitChoices = {
  temperature: "c",
  weight: "kg",
  glucose: "mg/dL",
  volume: "mL",
  energy: "kcal",
};
const field = (type: keyof typeof VITALS, i = 0) => VITALS[type].fields[i]!;

describe("issueFor", () => {
  it("is undefined without an issue on those paths", () => {
    expect(issueFor([], "body")).toBeUndefined();
    expect(issueFor([{ path: "title", message: "x" }], "body")).toBeUndefined();
  });

  it("uses plain words for the fields people most often miss", () => {
    const name = issueFor([{ path: "details.name", message: "Too small" }], "details.name", "details");
    expect(name).toBeDefined();
    expect(name).not.toBe("Too small");
    expect(issueFor([{ path: "details", message: "Invalid input" }], "details.name", "details")).toBe(name);
    const when = issueFor([{ path: "occurredAt", message: "Invalid" }], "occurredAt");
    expect(when).toBeDefined();
    expect(when).not.toBe("Invalid");
  });

  it("passes other messages through", () => {
    expect(issueFor([{ path: "body", message: "Too long" }], "body")).toBe("Too long");
  });
});

describe("readingsIssue", () => {
  it("names the list problem, or nothing", () => {
    expect(readingsIssue([])).toBeUndefined();
    expect(readingsIssue([{ path: "details.readings.0.value", message: "x" }])).toBeUndefined();
    const list = readingsIssue([{ path: "details.readings", message: "x" }]);
    expect(list).toBeDefined();
    expect(list).not.toBe("x");
    expect(readingsIssue([{ path: "details", message: "x" }])).toBeDefined();
  });
});

describe("vitalFieldIssue", () => {
  it("is undefined for another reading or field", () => {
    const issues = [{ path: "details.readings.1.value", message: "x" }];
    expect(vitalFieldIssue(issues, 0, field("heartRate"), DEFAULT_UNITS)).toBeUndefined();
    expect(
      vitalFieldIssue(
        [{ path: "details.readings.0.diastolic", message: "x" }],
        0,
        field("bloodPressure", 0),
        DEFAULT_UNITS,
      ),
    ).toBeUndefined();
  });

  it("names the range in the user's units", () => {
    const issues = [{ path: "details.readings.0.value", message: "Too big" }];
    expect(vitalFieldIssue(issues, 0, field("temperature"), DEFAULT_UNITS)).toMatch(/\b77\b.*\b113 °F/);
    expect(vitalFieldIssue(issues, 0, field("temperature"), METRIC)).toMatch(/\b25\b.*\b45 °C/);
    expect(vitalFieldIssue(issues, 0, field("heartRate"), DEFAULT_UNITS)).toMatch(/\b20\b.*\b300 bpm/);
  });

  it("says an optional field may be left blank", () => {
    const issues = [{ path: "details.readings.2.value", message: "x" }];
    const optional = vitalFieldIssue(issues, 2, field("urineOutput"), METRIC);
    expect(optional).toMatch(/\b0\b.*\b5,000 mL/);
    expect(optional).toMatch(/blank/i);
  });

  it("counts an issue on the whole reading for each of its fields", () => {
    const issues = [{ path: "details.readings.0", message: "Invalid" }];
    expect(vitalFieldIssue(issues, 0, field("bloodPressure", 1), DEFAULT_UNITS)).toMatch(
      /\b20\b.*\b200 mmHg/,
    );
  });

  it("shows blood pressure's order rule as it is", () => {
    const issues = [{ path: "details.readings.0.diastolic", message: BP_ORDER_MESSAGE }];
    expect(vitalFieldIssue(issues, 0, field("bloodPressure", 1), DEFAULT_UNITS)).toBe(BP_ORDER_MESSAGE);
  });
});

describe("in Spanish", () => {
  it("words the missed fields and the readings list", () => {
    expect(issueForIn(SPANISH, [{ path: "details.name", message: "x" }], "details.name")).toBe(
      "Ponle nombre al síntoma.",
    );
    expect(issueForIn(SPANISH, [{ path: "body", message: "Too long" }], "body")).toBe("Too long");
    expect(readingsIssue([{ path: "details.readings", message: "x" }], SPANISH)).toBe(
      "Agrega al menos una medición, y solo una de cada tipo.",
    );
  });

  it("names the range in the user's units, whole or optional", () => {
    const at = (type: keyof typeof VITALS, i: number, path: string, units = METRIC) =>
      vitalFieldIssue([{ path, message: "x" }], 0, field(type, i), units, SPANISH);
    expect(at("heartRate", 0, "details.readings.0.value")).toBe("Escribe un número entero de 20 a 300 bpm.");
    expect(at("temperature", 0, "details.readings.0.value")).toMatch(/^Escribe un número de 25 a 45 °C\.$/);
    expect(at("urineOutput", 0, "details.readings.0.value")).toBe(
      "Déjalo en blanco o escribe un número de 0 a 5,000 mL.",
    );
  });
});
