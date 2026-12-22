import type { FormEvent } from "react";

import { afterEach, expect, test, vi } from "vitest";
import { renderHook } from "vitest-browser-react";

import { holdTimers } from "../../../test/holdTimers";
import { HOLD_MS } from "./useHold";
import { useSaveOnce } from "./useSaveOnce";

// When a save's answer frees the next one: a refusal at once (try again), a
// form's success only `HOLD_MS` later, so the rest of a double press that
// lands after the answer, while the sheet is still closing, writes nothing; a
// button's (`saveOnce`) at once, as its next press may be another action. The
// screens' own double click tests are beside them.

type Fetcher = { state: "idle" | "submitting"; data?: { ok: boolean } };

afterEach(() => {
  vi.restoreAllMocks();
});

/** A form and a button on one fetcher, pressed and answered by hand; a press says whether it saved. */
const saving = async () => {
  const hold = holdTimers(HOLD_MS);
  const idle: Fetcher = { state: "idle" };
  const hook = await renderHook((props?: Fetcher) => useSaveOnce(props?.state ?? "idle", props?.data), {
    initialProps: idle,
  });
  return {
    hold,
    submit: () => {
      const event = new Event("submit", { cancelable: true });
      hook.result.current.submitOnce()(event as unknown as FormEvent<HTMLFormElement>);
      return !event.defaultPrevented;
    },
    press: () => {
      const save = vi.fn();
      hook.result.current.saveOnce(save);
      return save.mock.calls.length === 1;
    },
    answer: async (ok: boolean) => {
      await hook.rerender({ state: "submitting" });
      await hook.rerender({ state: "idle", data: { ok } });
    },
  };
};

test("a form's submit just after its save went through is dropped; one past the hold saves", async () => {
  const { hold, submit, answer } = await saving();
  expect(submit()).toBe(true);
  await answer(true);
  expect(submit()).toBe(false);
  hold.run();
  expect(submit()).toBe(true);
});

test("a form's submit just after a refusal saves", async () => {
  const { submit, answer } = await saving();
  expect(submit()).toBe(true);
  await answer(false);
  expect(submit()).toBe(true);
});

test("a button's next press saves as soon as the last is answered", async () => {
  const { press, answer } = await saving();
  expect(press()).toBe(true);
  expect(press()).toBe(false);
  await answer(true);
  expect(press()).toBe(true);
});
