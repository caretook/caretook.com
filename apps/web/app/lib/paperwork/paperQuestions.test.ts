import type { CheckField, CheckValues } from "./paperCheck";

import { describe, expect, it } from "vitest";
import { inPhotos } from "./paperCheck";
import { paperQuestions } from "./paperQuestions";

// What a paper's row asks of its values in doubt. Every medicine's row and every photo here is made up.

const WORDS = {
  ask: (key: string) => `${key}?`,
  label: (key: string) => key,
  form: (form: string) => form,
  leaveOut: "none",
  which: { ask: "which?", label: "which", answers: [{ value: "a", label: "A" }] },
  when: (key: string, alone: boolean) => (alone ? "when?" : `when ${key}?`),
  whenLabel: (key: string) => key,
  moments: (value: string) => `at ${value}`,
  noDose: (count: number) => `none of ${count}`,
};
const asks = (values: CheckValues, unsure: CheckField[]) =>
  paperQuestions({ values, unsure, source: "Heparin 5,000 units SC" }, () => [], WORDS);

describe("a paper's questions", () => {
  it("ask a medicine for home as a list does, and which of the group's it is after its name", () => {
    const home = asks({ part: "home", nameRead: "Zorbline" }, ["strength", "which", "name"]);
    expect(home.map(({ key }) => key)).toEqual(["name", "which", "strength"]);
    expect(home[1]).toMatchObject({ only: true, answers: [{ value: "a" }] });
  });

  it("offer a day and time read whole, and never one short of its day or its time", () => {
    const [whole] = asks({ part: "given", first: "2026-12-18T21:00" }, ["first"]);
    expect(whole).toMatchObject({
      ask: "when?",
      opens: true,
      answers: [{ value: "2026-12-18T21:00", label: "at 2026-12-18T21:00" }],
    });
    const [day] = asks({ part: "given", first: "2026-12-18" }, ["first"]);
    expect(day?.answers).toEqual([{ value: "", label: "none of 1", values: { first: "" } }]);
  });

  it("leave out a first and a last with one answer, and ask of the one the paper prints", () => {
    const [both] = asks({ part: "given", first: "2026-12-18", last: "2026-12-20" }, ["first", "last"]);
    expect(both).toMatchObject({
      key: "first",
      answers: [{ label: "none of 2", values: { first: "", last: "" } }],
    });
    const [last] = asks({ part: "given", last: "2026-12-20" }, ["first", "last"]);
    expect(last).toMatchObject({ key: "last", answers: [{ label: "none of 1" }] });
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
