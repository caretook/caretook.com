import { describe, expect, it } from "vitest";
import {
  deviceKindSaid,
  isDevicePhoto,
  isDeviceWord,
  saysDevice,
  showsName,
  WORDY_PHOTO,
} from "./deviceWords";
import { drugNames, matchDrug, nearDrug } from "./drugMatch";

// Every word here is what a device or a label prints; every number is made up.
const text = (...lines: string[]) => ({ lines: lines.map((said) => ({ text: said })) });
const clutter = (count: number) =>
  text(...Array.from({ length: count }, (_, at) => `word${"abcdefghij"[at % 10]}x`));

describe("saysDevice", () => {
  it.each([
    ["a cuff's words spelled out", ["SYSTOLIC", "DIASTOLIC", "PULSE"]],
    ["a cuff's short words with their unit", ["SYS mmHg", "DIA mmHg"]],
    ["one word with its unit", ["PULSE", "mmHg"]],
    ["an oximeter's", ["%SpO2", "PRbpm"]],
    ["a cuff's buttons beside one of its words", ["START", "STOP", "MEMORY", "SYS"]],
  ])("%s say a device", (_, lines) => expect(saysDevice(text(...lines))).toBe(true));

  it.each([
    ["one device word alone", ["SYSTOLIC"]],
    ["one said twice", ["mmHg", "mmHg"]],
    ["words a label prints too", ["CHECK YOUR PULSE BEFORE TAKING", "STOP IF DIZZY", "START WITH 1 TABLET"]],
    ["a label", ["LISINOPRIL 10 MG TABLET", "TAKE 1 TABLET BY MOUTH DAILY", "QTY 30"]],
    ["a label's directions on the heart rate", ["HOLD IF", "HEART RATE < 60 BPM"]],
    ["a Spanish label's directions", ["TOME 1 TABLETA AL DIA", "30 MIN ANTES DE COMER"]],
    ["nothing", []],
  ])("%s say none", (_, lines) => expect(saysDevice(text(...lines))).toBe(false));
});

describe("deviceKindSaid", () => {
  it.each([
    ["cuff", ["SYSTOLIC", "DIASTOLIC", "PULSE"]],
    ["cuff", ["SYS mmHg", "DIA mmHg"]],
    ["oximeter", ["%SpO2", "PRbpm"]],
    ["oximeter", ["SpO2", "PULSE", "bpm"]],
  ] as const)("names a %s by the words only it prints", (kind, lines) =>
    expect(deviceKindSaid(text(...lines))).toBe(kind),
  );

  it.each([
    ["words both kinds print", ["PULSE", "bpm"]],
    ["both kinds' words in view", ["SYS mmHg", "%SpO2"]],
    ["one word alone, which says no device", ["SYSTOLIC"]],
    ["a label", ["LISINOPRIL 10 MG TABLET", "TAKE 1 TABLET BY MOUTH DAILY"]],
  ])("names none for %s", (_, lines) => expect(deviceKindSaid(text(...lines))).toBeNull());
});

describe("isDevicePhoto", () => {
  const cuff = text("SYSTOLIC mmHg", "118", "DIASTOLIC mmHg", "76", "PULSE /min", "64");
  it("is a device's by its words, whatever stands behind it, unless a reader surely took it", () => {
    const behind = { lines: [...cuff.lines, ...clutter(60).lines] };
    expect(isDevicePhoto(cuff, "none")).toBe(true);
    expect(isDevicePhoto(behind, "none")).toBe(true);
    expect(isDevicePhoto(behind, "maybeLabel")).toBe(true);
    expect(isDevicePhoto(behind, "label")).toBe(false);
    expect(isDevicePhoto(behind, "page")).toBe(false);
  });
  it("is a device's when no reader takes it, short of a page of words or of written lines", () => {
    expect(isDevicePhoto(text("98.6", "°F"), "none")).toBe(true);
    expect(isDevicePhoto(clutter(WORDY_PHOTO - 1), "none")).toBe(true);
    expect(isDevicePhoto(clutter(WORDY_PHOTO), "none")).toBe(false);
    // A short note: few words, in lines of them.
    const note = text(
      "Call the clinic about Tuesday morning",
      "Bring the blue folder along with you",
      "Ask about the new schedule",
    );
    expect(isDevicePhoto(note, "none")).toBe(false);
    // Next to no words: a device's, whatever a reader made of its digits.
    expect(isDevicePhoto(text("118", "76", "64 QTY"), "mention")).toBe(true);
    expect(isDevicePhoto(cuff, "mention")).toBe(true);
  });
  it("is a device's when it only may be a label on a name the photo does not print", () => {
    const front = text("LISINOPRIL", "10 MG");
    expect(isDevicePhoto(front, "maybeLabel", true)).toBe(false);
    expect(isDevicePhoto(front, "maybeLabel", false)).toBe(true);
    expect(isDevicePhoto(front, "label", false)).toBe(false);
  });
});

describe("showsName", () => {
  const side = text("TABLETS", "24 COUNT");
  it("holds for a name the photo prints, a listed name by its first word, and for no name at all", () => {
    expect(showsName(side, undefined)).toBe(true);
    expect(showsName(text("METOPROLOL SUCC ER", "25 MG"), "Metoprolol succinate")).toBe(true);
  });
  it("holds for a listed name written with a hyphen where the label prints a space", () => {
    const label = text("SULFAMETHOXAZOLE TRIMETHOPRIM", "800 MG");
    expect(showsName(label, "Sulfamethoxazole-trimethoprim")).toBe(true);
  });
  it("fails for a name nothing in the photo gives: a near one's", () => {
    expect(showsName(side, "Lisinopril")).toBe(false);
  });

  it("finds a name printed run together with its neighbor, never a short one inside another word", () => {
    expect(showsName(text("LISINOPRILTABLETS USP", "10 MG"), "Lisinopril")).toBe(true);
    expect(showsName(text("RxLISINOPRIL", "10 MG"), "Lisinopril")).toBe(true);
    expect(showsName(text("KEEP OUT OF THE ENVIRONMENT"), "Iron")).toBe(false);
    // A cuff's SYSTOLIC is no Bystolic.
    expect(showsName(text("SYSTOLIC mmHg", "PULSE"), "Bystolic")).toBe(false);
  });
});

describe("a device's words and the medicine names", () => {
  const NAMES = drugNames(["Nebivolol (Bystolic)", "Lisinopril", "Pulmicort", "Stopain"]);
  it("are never read as a medicine a letter off; the medicine itself, a letter off, still is", () => {
    expect(nearDrug("SYSTOLIC", NAMES)).toBeNull();
    expect(nearDrug("BYSTOLIG", NAMES)).toBe("Bystolic");
    expect(matchDrug("BYSTOLIC", NAMES)).toBe("Bystolic");
    for (const word of [
      "systolic",
      "diastolic",
      "pulse",
      "sys",
      "dia",
      "mmHg",
      "bpm",
      "memory",
      "start",
      "stop",
    ])
      expect([word, isDeviceWord(word), nearDrug(word, NAMES)]).toEqual([word, true, null]);
  });
});
