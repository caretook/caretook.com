import type { CheckField, CheckValues } from "./paperCheck";

import { describe, expect, it } from "vitest";
import { inPhotos, stopWords } from "./paperCheck";
import { paperQuestions } from "./paperQuestions";

// What a paper's row asks of its values in doubt. Every medicine's row and every photo here is made up.

const WORDS = {
  ask: (key: string) => `${key}?`,
  label: (key: string) => key,
  form: (form: string) => form,
  leaveOut: "none",
  nearName: "like it",
  which: { ask: "which?", label: "which", answers: [{ value: "a", label: "A" }] },
  when: (key: string, alone: boolean) => (alone ? "when?" : `when ${key}?`),
  whenLabel: (key: string) => key,
  moments: (value: string) => `at ${value}`,
  find: (key: string) => ({ ask: `${key}?`, label: key }),
  contact: () => ({
    ask: (key: string) => `${key}?`,
    job: { ask: (title: string) => title, yes: "yes" },
    label: (key: string) => key,
    kinds: [],
    leaveOut: "leave it out",
  }),
};
const asks = (values: CheckValues, unsure: CheckField[]) =>
  paperQuestions({ values, unsure, source: "Heparin 5,000 units SC" }, () => [], WORDS);

describe("a paper's questions", () => {
  it("ask a medicine for home as a list does, and which of the group's it is after its name", () => {
    const home = asks({ part: "home", nameRead: "Zorbline" }, ["strength", "which", "name"]);
    expect(home.map(({ key }) => key)).toEqual(["name", "which", "strength"]);
    expect(home[1]).toMatchObject({ only: true, answers: [{ value: "a" }] });
  });

  it("ask a contact as a page of contacts does", () => {
    const [phone] = asks({ part: "contact", name: "Mira Lark", phone: "555-010-0000" }, ["phone"]);
    expect(phone).toMatchObject({ key: "phone", ask: "phone?" });
  });

  it("ask a stay's and a visit's moment in doubt, and nothing where none was read", () => {
    const stay = { part: "stay", name: "hospital", from: "2026-12-18", to: "2026-12-21" };
    expect(asks(stay, ["to"])).toMatchObject([
      { key: "to", ask: "to?", opens: true, answers: [{ value: "2026-12-21", label: "at 2026-12-21" }] },
    ]);
    expect(asks({ part: "visit", name: "Dr. Sample" }, ["when"])).toEqual([]);
  });

  it("offer a day and time read whole but in doubt", () => {
    const [whole] = asks({ part: "given", first: "2026-12-18T21:00" }, ["first"]);
    expect(whole).toMatchObject({
      ask: "when?",
      opens: true,
      answers: [{ value: "2026-12-18T21:00", label: "at 2026-12-18T21:00" }],
    });
  });
});

it("knows which photo of several a row was read from, and says none where it stands in no one of them", () => {
  const line = (text: string, y: number) => ({ text, box: { x: 10, y, width: 400, height: 20 } });
  const photo = (...lines: string[]) => ({
    photo: new Blob(),
    lines: lines.map((text, i) => line(text, i * 40)),
  });
  const row = (source: string) => ({ reading: { values: {}, unsure: [] }, source });
  const pictures = [
    photo("Metoprolol 25 mg tablet", "Page one of two"),
    photo("Heparin 5,000 units SC", "Page one of two"),
  ];
  const rows = [row("Heparin 5,000 units SC"), row("Page one of two"), row("Furosemide 40 mg")];
  expect(inPhotos(rows, pictures).map(({ photo }) => photo)).toEqual([1, -1, -1]);
  expect(inPhotos(rows, pictures.slice(1))[0]).not.toHaveProperty("photo");
});

it("finds the words that say stop: the row's own, else the heading over it", () => {
  const lines = ["Continue taking", "Metoprolol 25 mg", "STOP taking these", "Lisinopril 10 mg"].map(
    (text) => ({
      text,
    }),
  );
  expect(stopWords("Lisinopril 10 mg", lines)).toBe("STOP taking these\nLisinopril 10 mg");
  expect(stopWords("Stop lisinopril", lines)).toBe("Stop lisinopril");
  expect(stopWords("Naproxen 220 mg", lines)).toBe("Naproxen 220 mg");
});
