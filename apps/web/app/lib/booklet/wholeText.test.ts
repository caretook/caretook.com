import { describe, expect, it } from "vitest";
import { ownWidth, wrappedLines } from "./typeStep";
import { linedParts, wholeParts } from "./wholeText";

const whole = (text: string) => wholeParts(text).flatMap((part) => (part.whole ? [part.text] : []));

describe("wholeParts", () => {
  it.each([
    ["Discontinued May 20, 2027", ["May 20, 2027"]],
    ["Suspendido el 20 may 2027", ["20 may 2027"]],
    ["Due:May 20, 2027", ["May 20, 2027"]],
    ["Nació el 2 de junio de 1940", ["2 de junio de 1940"]],
    ["Overdue · Jun 7, 2027 2:00 PM", ["Jun 7, 2027", "2:00 PM"]],
    ["Tuesday, June 8", ["June 8"]],
    ["2.1 mIU/L (May 20), again", ["2.1 mIU/L", "(May 20),"]],
    ["¿Fue el 20 de mayo?", ["20 de mayo?"]],
    ["up to 4 in 24 hours, at least 6 hours apart", ["4 in", "24 hours,", "6 hours"]],
    ["hasta 4 en 24 horas", ["4 en", "24 horas"]],
    ["2.1 mIU/L", ["2.1 mIU/L"]],
    ["48 mL/min/1.73 m²", ["48 mL/min/1.73 m²"]],
    ["Range 8.6 to 10.2", ["8.6 to 10.2"]],
    ["Rango: de 8.6 a 10.2 mg/dL", ["8.6 a 10.2 mg/dL"]],
    ["12 doses (of 30)", ["12 doses", "(of 30)"]],
    ["12 dosis (de 30)", ["12 dosis", "(de 30)"]],
    ["97 %", ["97 %"]],
    ["Take 1-2 tablets every 4-6 hours", ["1-2 tablets", "4-6 hours"]],
    ["8.6–10.2 mg/dL", ["8.6–10.2 mg/dL"]],
    ["Example tablet 5-325 mg", ["5-325 mg"]],
    ["A 24-hour limit", ["24-hour"]],
    ["½ tablet, then 1 1/2 tablets", ["½ tablet,", "1 1/2 tablets"]],
    ["<0.5 mg/L", ["<0.5 mg/L"]],
    ["Amoxicillin 400 mg/5 mL", ["400 mg/5 mL"]],
    ["Example syrup 5-325 mg/15 mL twice", ["5-325 mg/15 mL"]],
    ["400 mg / 5 mL", ["400 mg / 5 mL"]],
    ["June 9 · 10:30 AM–11:15 AM", ["June 9", "10:30 AM–11:15 AM"]],
    ["10:30\u202fAM – 11:15\u202fAM", ["10:30\u202fAM – 11:15\u202fAM"]],
    ["10:30\u00a0a.\u00a0m. a 11:15\u00a0a.\u00a0m.", ["10:30\u00a0a.\u00a0m. a 11:15\u00a0a.\u00a0m."]],
    ["8.6 mg/dL to 10.2 mg/dL", ["8.6 mg/dL to 10.2 mg/dL"]],
    ["5 mg-325 mg", ["5 mg-325 mg"]],
    ["Since Mar 2026", ["Mar 2026"]],
    ["Desde marzo de 2026", ["marzo de 2026"]],
    ["Jun 7 – 13, 2027", ["Jun 7 – 13, 2027"]],
    ["7 – 13 jun 2027", ["7 – 13 jun 2027"]],
    ["2:00 p.m. – 9 jun 2027", ["2:00 p.m.", "9 jun 2027"]],
    ["14:00 – 9 de junio de 2027", ["9 de junio de 2027"]],
    ["5 mg - 20 may 2027", ["5 mg", "20 may 2027"]],
    ["400 mg/5 mL - 2 tablets", ["400 mg/5 mL", "2 tablets"]],
    ["1 tablet - 2 times", ["1 tablet", "2 times"]],
    ["2 tablets a 6 horas", ["2 tablets", "6 horas"]],
    ["1 tablet to 2 tablets", ["1 tablet to 2 tablets"]],
    ["11 AM – 1:30 PM", ["11 AM – 1:30 PM"]],
  ])("keeps the numbers of %j with what they count", (text, kept) => {
    expect(whole(text)).toEqual(kept);
  });

  it("leaves alone what no number stands in, a line's end, and a long name", () => {
    expect(whole("Call Maya in the morning")).toEqual([]);
    expect(whole("Suite 2\nSpringfield")).toEqual([]);
    expect(whole("2 hydroxypropylmethylcellulose")).toEqual([]);
  });

  it("loses nothing of the text", () => {
    for (const text of ["", "6", "a 6 hours b", "Jun 8, 2027 to Jun 9, 2027 (of 30)"])
      expect(
        wholeParts(text)
          .map((part) => part.text)
          .join(""),
      ).toBe(text);
  });
});

it("parts a long crossed-out range at its ends and a long date at its year, and loses nothing", () => {
  const own = (text: string) => linedParts(text).flatMap((part) => (part.whole ? [part.text] : []));
  expect(own("at 10:30 a. m.–11:15 a. m.")).toEqual(["10:30 a. m.–", "11:15 a. m."]);
  expect(own("8.6 mg/dL to 10.2 mg/dL")).toEqual(["8.6 mg/dL to", "10.2 mg/dL"]);
  expect(own("20 de septiembre de 2027")).toEqual(["20 de septiembre", "de 2027"]);
  expect(own("20 mg at night")).toEqual(["20 mg"]);
  const all = "8.6 mg/dL to 10.2 mg/dL, 20 de septiembre de 2027 b";
  expect(
    linedParts(all)
      .map((part) => part.text)
      .join(""),
  ).toBe(all);
});

it("counts a word by its own letters where asked: narrow ones take less, wide ones more", () => {
  const lines = (text: string) =>
    [undefined, ownWidth].map((widthOf) => wrappedLines(text, 50 * 0.353, 10, widthOf));
  expect(lines("illicit ill")).toEqual([2, 1]);
  expect(lines("WWMM WM")).toEqual([1, 2]);
  expect(ownWidth("día")).toBe(ownWidth("dia"));
});

it("counts a line's end where paper has it: before a date, not in it", () => {
  // Room for 20 letters: "Discontinued May 20," would fit, the date whole doesn't.
  const width = 20.5 * 10 * 0.49 * (25.4 / 72);
  expect(wrappedLines("Discontinued May 20, 2027 and a few", width, 10)).toBe(3);
});
