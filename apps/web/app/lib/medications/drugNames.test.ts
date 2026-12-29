import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

type Answer = { ok: boolean; status: number; text: () => Promise<string> };

const answers: Record<"drugNames" | "supplementNames", { resolve: (answer: Answer) => void }[]> = {
  drugNames: [],
  supplementNames: [],
};
const file = (text: string): Answer => ({ ok: true, status: 200, text: () => Promise.resolve(text) });
const missing: Answer = { ok: false, status: 404, text: () => Promise.resolve("") };

/** The module afresh, for it keeps what it loaded, and what a screen has of it. */
async function loader() {
  vi.resetModules();
  const names = await import("./drugNames");
  const seen = () => {
    let all = { medicine: false, supplement: false, loading: false };
    const Screen = () => {
      const { suggestedFor, supplements } = names.useDrugNames();
      const suggested = suggestedFor(null).names;
      all = {
        medicine: suggested.includes("Examplol"),
        supplement: supplements.find("Madeup root") !== null,
        loading: names.useDrugNamesLoading(),
      };
      return null;
    };
    renderToStaticMarkup(createElement(Screen));
    return all;
  };
  return { load: names.loadDrugNames, seen };
}

beforeEach(() => {
  answers.drugNames = [];
  answers.supplementNames = [];
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.stubGlobal(
    "fetch",
    (at: string) =>
      new Promise<Answer>((resolve) => {
        answers[at.includes("supplementNames") ? "supplementNames" : "drugNames"].push({ resolve });
      }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("has each long list from when it comes, and waits for the medicines alone", async () => {
  const { load, seen } = await loader();
  const all = load();
  expect(seen()).toEqual({ medicine: false, supplement: false, loading: true });
  answers.drugNames[0]!.resolve(file("Examplol"));
  await vi.waitFor(() => expect(seen()).toEqual({ medicine: true, supplement: false, loading: false }));
  answers.supplementNames[0]!.resolve(file("Madeup root"));
  await all;
  expect(seen()).toEqual({ medicine: true, supplement: true, loading: false });
});

it("keeps the list it has when the other fails, says which, and asks again for that one alone", async () => {
  const { load, seen } = await loader();
  const first = load();
  answers.drugNames[0]!.resolve(file("Examplol"));
  answers.supplementNames[0]!.resolve(missing);
  await first;
  expect(seen()).toEqual({ medicine: true, supplement: false, loading: false });
  expect(vi.mocked(console.warn).mock.calls).toEqual([
    [expect.stringContaining("supplements"), "Error: The names answered 404"],
  ]);
  const second = load();
  expect([answers.drugNames.length, answers.supplementNames.length]).toEqual([1, 2]);
  answers.supplementNames[1]!.resolve(file("Madeup root"));
  await second;
  expect(seen()).toEqual({ medicine: true, supplement: true, loading: false });
});
