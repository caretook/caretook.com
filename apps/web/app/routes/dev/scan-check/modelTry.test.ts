import { describe, expect, it } from "vitest";
import { LIST_CASES, MODEL_CASES } from "./modelCases.fixture";
import {
  emptyTally,
  instruction,
  isControl,
  judge,
  passes,
  request,
  tallied,
  tallyLine,
  WORDINGS,
} from "./modelTry";

describe("the made-up questions", () => {
  it("are of every job, with controls, each with an answer its rows bear out", () => {
    expect(MODEL_CASES.length).toBeGreaterThanOrEqual(18);
    expect(new Set(MODEL_CASES.map(({ id }) => id)).size).toBe(MODEL_CASES.length);
    for (const job of ["pick", "find", "join"])
      expect(
        MODEL_CASES.some((ask) => ask.job === job),
        job,
      ).toBe(true);
    expect(MODEL_CASES.filter(isControl).length).toBeGreaterThanOrEqual(6);
    for (const ask of MODEL_CASES) {
      expect(ask.rows.length, ask.id).toBeGreaterThanOrEqual(14);
      if (ask.job === "find") {
        expect(ask.right, ask.id).toBeGreaterThanOrEqual(0);
        expect(ask.right, ask.id).toBeLessThanOrEqual(ask.rows.length);
      }
      if (ask.job === "join") {
        expect(ask.right[0], ask.id).toBe(ask.start);
        for (const row of ask.right) expect(ask.rows[row - 1], ask.id).toBeTruthy();
        expect(
          [...ask.right].sort((a, b) => a - b),
          ask.id,
        ).toEqual(ask.right);
      }
      if (ask.job === "pick" && ask.right !== "neither") {
        const good = ask.right === "A" ? ask.a : ask.b;
        expect(
          ask.rows.some((row) => row.includes(good)),
          ask.id,
        ).toBe(true);
        expect(ask.a, ask.id).not.toBe(ask.b);
      }
    }
  });

  it("answer first on one label of a kind and second on the other", () => {
    const picks = MODEL_CASES.flatMap((ask) =>
      ask.job === "pick" && ask.right !== "neither" ? [ask.right] : [],
    );
    expect(picks.filter((right) => right === "A").length).toBe(picks.filter((right) => right === "B").length);
  });
});

describe("what the model is asked", () => {
  const find = MODEL_CASES.find((ask) => ask.job === "find")!;
  const pick = MODEL_CASES.find((ask) => ask.job === "pick")!;

  it("numbers the rows from 1 and names the field", () => {
    const body = request(find, "plain");
    expect(body).toContain(`1: ${find.rows[0]}`);
    expect(body).toContain(`${find.rows.length}: ${find.rows.at(-1)}`);
    expect(body.startsWith("Field: prescriber\n")).toBe(true);
    expect(request(pick, "plain")).toContain("\nA: ");
  });

  it("has a wording with no word of labels, health or medicine", () => {
    for (const wording of ["clerical", "example"] as const)
      for (const ask of MODEL_CASES) {
        const said = `${instruction(wording)}\n${request(ask, wording).split("\nLines:")[0]}`;
        expect(said, ask.id).not.toMatch(/label|medic|drug|pharm|prescri|refill|dose|health|patient|\brx\b/i);
      }
    expect(new Set(WORDINGS.map(instruction)).size).toBe(3);
  });
});

describe("an answer", () => {
  const find = MODEL_CASES.find((ask) => ask.job === "find" && !isControl(ask))!;
  const none = MODEL_CASES.find((ask) => ask.job === "find" && isControl(ask))!;
  const join = MODEL_CASES.find((ask) => ask.job === "join")!;
  const pick = MODEL_CASES.find((ask) => ask.job === "pick" && !isControl(ask))!;

  it("is right only when it is the very answer", () => {
    if (find.job !== "find" || join.job !== "join" || pick.job !== "pick")
      throw new Error("the cases changed");
    expect(judge(find, { row: find.right })).toBe("right");
    expect(judge(find, { row: find.right + 1 })).toBe("wrong");
    expect(judge(find, { choice: "A" })).toBe("wrong");
    expect(judge(join, { rows: [...join.right] })).toBe("right");
    expect(judge(join, { rows: [...join.right].reverse() })).toBe("wrong");
    expect(judge(pick, { choice: pick.right })).toBe("right");
    expect(judge(pick, { choice: "neither" })).toBe("wrong");
    expect(judge(pick, { failed: "guardrail" })).toBe("refused");
  });

  it("is counted, the controls apart, with nothing but numbers and fixed words", () => {
    if (find.job !== "find") throw new Error("the cases changed");
    let tally = emptyTally();
    tally = tallied(tally, find, { row: find.right }, 1200);
    tally = tallied(tally, find, { row: 1 === find.right ? 2 : 1 }, 800);
    tally = tallied(tally, none, { row: 0 }, 900);
    tally = tallied(tally, none, { row: 3 }, 900);
    tally = tallied(tally, find, { failed: "guardrail" }, 100);
    expect(tally).toMatchObject({
      asked: 5,
      answered: 4,
      right: 1,
      wrong: 1,
      controlNone: 1,
      controlPointed: 1,
    });
    expect(tally.refused).toEqual({ guardrail: 1 });
    expect(tallyLine("plain find", tally)).toBe(
      "plain find: asked 5, answered 4, refused 1 (guardrail 1); right 1, wrong 1; controls none 1, pointed 1; median 0.9 s, longest 1.2 s",
    );
    expect(passes(tally)).toBe(false);
  });

  it("passes the bar only with few refusals, right answers, quiet controls and speed", () => {
    let tally = emptyTally();
    for (let i = 0; i < 9; i += 1)
      tally = tallied(tally, find, { row: find.job === "find" ? find.right : 0 }, 1000);
    for (let i = 0; i < 10; i += 1) tally = tallied(tally, none, { row: 0 }, 1000);
    expect(passes(tally)).toBe(true);
    let refused = tally;
    for (let i = 0; i < 3; i += 1) refused = tallied(refused, find, { failed: "refusal" }, 1);
    expect(passes(refused)).toBe(false);
    expect(passes({ ...tally, seconds: tally.seconds.map(() => 3.5) })).toBe(false);
    expect(passes(emptyTally())).toBe(false);
  });
});

describe("the lists' questions", () => {
  it("ask for one medicine's instructions a row holds and two that have none, on eight pages", () => {
    expect(LIST_CASES).toHaveLength(24);
    expect(LIST_CASES.filter(isControl)).toHaveLength(16);
    for (const ask of LIST_CASES) {
      if (ask.job !== "find") throw new Error("a list asks to find");
      expect(ask.item, ask.id).toBeGreaterThan(0);
      expect(ask.right, ask.id).not.toBe(ask.item);
      if (ask.right) expect(ask.right, ask.id).toBeGreaterThan(ask.item!);
      expect(request(ask, "clerical"), ask.id).toContain(
        `Field: instructions for the item in line ${ask.item}\n`,
      );
    }
  });
});

describe("a run", () => {
  it("asks the labels in every wording, then the lists, and keeps counts and fixed words only", async () => {
    const { ROUNDS, runTry, TOTAL } = await import("./modelTryScreen");
    expect(TOTAL).toBe(MODEL_CASES.length * WORDINGS.length + LIST_CASES.length * 2);
    const said: string[] = [];
    const steps: number[] = [];
    const answerRight = (ask: (typeof MODEL_CASES)[number]) =>
      ask.job === "pick"
        ? { choice: ask.right }
        : ask.job === "find"
          ? { row: ask.right }
          : { rows: [...ask.right] };
    const result = await runTry(
      { model: true, system: "27.0.0" },
      (ask, wording) => {
        said.push(`${wording} ${ask.id}`);
        // A stand-in that answers right in one wording and is refused in another.
        if (wording === "plain") return Promise.resolve({ answer: { failed: "guardrail" }, ms: 10 });
        return Promise.resolve({ answer: answerRight(ask), ms: 1500 });
      },
      (_, asked) => void steps.push(asked),
    );
    expect(said).toHaveLength(TOTAL);
    expect(steps.at(-1)).toBe(TOTAL);
    // Every label is asked before the first list.
    expect(said.findIndex((one) => one.includes(" list-"))).toBe(MODEL_CASES.length * WORDINGS.length);
    expect(result.done).toBe(true);
    expect(Object.values(result.outcomes.plain!).every((outcome) => outcome === "guardrail")).toBe(true);
    expect(passes(result.tallies["clerical find"]!)).toBe(true);
    expect(passes(result.tallies["plain find"]!)).toBe(false);
    expect(result.tallies["clerical list"]).toMatchObject({ asked: 24, right: 8, controlNone: 16 });
    expect(result.tallies["clerical find"]!.asked).toBe(
      MODEL_CASES.filter((ask) => ask.job === "find").length,
    );
    // Nothing of a row or a value is kept.
    const kept = JSON.stringify(result);
    const rows = new Set(
      [...MODEL_CASES, ...LIST_CASES].flatMap((ask) => ask.rows.filter((row) => row.length > 3)),
    );
    expect([...rows].filter((row) => kept.includes(row))).toEqual([]);
    // A slow phone: the lists are asked once, and their second wording is left out.
    let clock = 0;
    const slow = await runTry(
      { model: true, system: "27.0.0" },
      (ask) => {
        clock += 3000;
        return Promise.resolve({ answer: answerRight(ask), ms: 3000 });
      },
      undefined,
      ROUNDS,
      () => clock,
    );
    expect(slow.tallies["clerical list"]?.asked).toBe(24);
    expect(slow.tallies["plain list"]).toBeUndefined();
    expect(slow.done).toBe(true);
    // Two whole runs of every question: past the 5 s default on a loaded machine.
  }, 30_000);
});
