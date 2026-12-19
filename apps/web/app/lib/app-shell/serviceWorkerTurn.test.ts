import { describe, expect, it, onTestFinished, vi } from "vitest";

import { INSTALL_TURN_EVERY_MS, INSTALL_TURN_LIMIT_MS, installTurn } from "./serviceWorkerTurn";

/** A clock moved by hand, and whether its one timer is running. */
function fakeClock() {
  let now = 0;
  let run: (() => void) | null = null;
  return {
    now: () => now,
    setInterval: (next: () => void) => {
      run = next;
      return 1;
    },
    clearInterval: () => {
      run = null;
    },
    running: () => run !== null,
    /** Moves on by `ms`, looks once, and lets what the look started settle. */
    look: async (ms = INSTALL_TURN_EVERY_MS) => {
      now += ms;
      run?.();
      await new Promise((resolve) => setImmediate(resolve));
    },
  };
}

/** An install asking for its turn: on `/app`, uncontrolled and not synced unless told otherwise. */
async function ask(options: {
  controlled?: boolean;
  path?: string;
  synced?: () => boolean | Promise<boolean>;
}) {
  const clock = fakeClock();
  const page = { path: options.path ?? "/app" };
  const synced = vi.fn(options.synced ?? (() => false));
  const turn = { come: false };
  void installTurn({ controlled: options.controlled ?? false, path: () => page.path, synced, clock }).then(
    () => (turn.come = true),
  );
  await Promise.resolve();
  return { clock, page, synced, turn };
}

describe("installTurn", () => {
  it.each([
    ["a controlled page", { controlled: true, path: "/app/groups/1/timeline" }],
    ["the sign-in page", { path: "/sign-in" }],
    ["a public page whose path only starts like the app's", { path: "/apple" }],
  ])("comes at once on %s", async (_name, options) => {
    const { clock, synced, turn } = await ask(options);
    expect(turn.come).toBe(true);
    expect(clock.running()).toBe(false);
    expect(synced).not.toHaveBeenCalled();
  });

  it("waits under /app until the first sync is done", async () => {
    let done = false;
    const { clock, turn } = await ask({ synced: () => Promise.resolve(done) });
    await clock.look();
    expect(turn.come).toBe(false);
    done = true;
    await clock.look();
    expect(turn.come).toBe(true);
    expect(clock.running()).toBe(false);
  });

  it("comes once the page leaves /app", async () => {
    const { clock, page, turn } = await ask({ path: "/app/groups/1/timeline" });
    await clock.look();
    expect(turn.come).toBe(false);
    page.path = "/sign-in";
    await clock.look();
    expect(turn.come).toBe(true);
    expect(clock.running()).toBe(false);
  });

  it.each([
    ["is never done", () => false],
    ["never answers", () => new Promise<boolean>(() => undefined)],
  ])("comes at the limit when the first sync %s, and asks nothing after", async (_name, answer) => {
    const { clock, synced, turn } = await ask({ synced: answer });
    await clock.look(INSTALL_TURN_LIMIT_MS - 1);
    expect(turn.come).toBe(false);
    await clock.look(1);
    expect(turn.come).toBe(true);
    const asked = synced.mock.calls.length;
    await clock.look();
    expect(synced).toHaveBeenCalledTimes(asked);
    expect(clock.running()).toBe(false);
  });

  it("takes a failed question as not yet, warns once, and asks again", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    onTestFinished(() => warn.mockRestore());
    const failure = new Error("no database");
    const answers = [
      () => {
        throw failure;
      },
      () => Promise.reject(new Error("no chunk")),
      () => true,
    ];
    const { clock, turn } = await ask({ synced: () => answers.shift()!() });
    await clock.look();
    await clock.look();
    expect(turn.come).toBe(false);
    expect(warn).toHaveBeenCalledExactlyOnceWith(expect.any(String), failure);
    await clock.look();
    expect(turn.come).toBe(true);
  });
});
