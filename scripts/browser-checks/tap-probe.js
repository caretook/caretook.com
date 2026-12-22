// The page-side timer of the tap checks (tap-speed.spec.mjs in a browser,
// tap-speed-app.mjs in the iPhone app): a classic script, put in the page before
// the app starts, with the taps of tap-list.mjs handed to it (`tapSource`).
// It gets the page ready and says where to press; the check does the pressing
// (a mouse with a short hold, or a real touch); it times what follows:
//
// - `response`, from `pointerdown`: the first frame where the pressed control
//   (it, what's in it, or the row around it) has another fill, text colour,
//   opacity, scale or shadow than before the press, or the result shows.
// - `settled`, from `pointerup`, where the action starts (the hold isn't the
//   app's time): the first frame where the tap's result shows (its `done`).
//   0 when it shows before the release (a menu that opens on the press).
// - `marks`: a tap's other moments (`also`), from `pointerup`.
// - `gap`: the longest time between two frames, from the press until settled.
//
// A frame counts once it has been drawn: seen in its animation frame, timed when
// its style and layout are done, plus `PAINT` for the rest.
(() => {
  /** What drawing a frame takes after its layout, ms: 3 to 8 in the simulator. */
  const PAINT = 8;
  const all = (selector, root = document) => [...root.querySelectorAll(selector)];
  const shown = (el) =>
    !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));

  /** What the taps of tap-list.mjs are written with. */
  const page = {
    all,
    shown,
    /** The first element of `selector` that shows. */
    one: (selector, root) => all(selector, root).find(shown),
    /** The first button or link that shows, by its name or a pattern of it. */
    named(name, root = document) {
      const fits = (text) => (name instanceof RegExp ? name.test(text) : text === name);
      return all('button, a, [role^="menuitem"]', root).find(
        (el) => shown(el) && fits(el.getAttribute("aria-label") ?? el.textContent.trim()),
      );
    },
    title: () => document.querySelector("main h1")?.textContent?.trim() ?? "",
    path: () => location.pathname,
    /** One of the four main screens, its first screenful drawn (`long`: a list that runs past the screen). */
    screen(title, { long = false } = {}) {
      if (page.title() !== title) return false;
      const rows = all("main li");
      if (rows.length < 5) return false;
      return !long || rows.at(-1).getBoundingClientRect().bottom >= innerHeight;
    },
    toastButton: (name) =>
      all("[data-toast]:not([data-exiting]) button").find((b) => b.textContent.trim() === name),
    /** Type into a field as a person's keys do, for React to hear. */
    type(field, value) {
      const proto = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
      Object.getOwnPropertyDescriptor(proto.prototype, "value").set.call(field, value);
      field.dispatchEvent(new InputEvent("input", { bubbles: true, data: value, inputType: "insertText" }));
      field.dispatchEvent(new Event("change", { bubbles: true }));
    },
    escape() {
      const at = document.activeElement ?? document.body;
      for (const type of ["keydown", "keyup"])
        at.dispatchEvent(
          new KeyboardEvent(type, { key: "Escape", code: "Escape", bubbles: true, cancelable: true }),
        );
    },
    async until(test, what = String(test), ms = 15_000) {
      const end = performance.now() + ms;
      for (;;) {
        const got = test();
        if (got) return got;
        if (performance.now() > end) throw new Error(`waited for ${what} at ${location.pathname}`);
        await sleep(30);
      }
    },
    /** Go to a page of the seeded group, by the app's own router, and wait for it. */
    async go(path, ready) {
      const to = `${page.group}${path}`;
      if (location.pathname + location.search !== to) {
        await window.__reactRouterDataRouter.navigate(to);
        // The old screen can still be there for a moment, and pass for the new one.
        await page.quiet(100);
      }
      await page.until(ready, `${path} to show`);
    },
    /** Nothing in the page changes or moves, and frames come on time, for a while. */
    async quiet(ms = 250) {
      let last = performance.now();
      const seen = new MutationObserver(() => (last = performance.now()));
      seen.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
      const end = last + 6000;
      let before = performance.now();
      // An on-screen keyboard coming or going moves what is placed from the bottom.
      const view = () => [innerHeight, visualViewport.height, visualViewport.offsetTop].join();
      let shown = view();
      while (performance.now() - last < ms && performance.now() < end) {
        await frame();
        const now = performance.now();
        const moving = document
          .getAnimations()
          .some((a) => a.playState === "running" && a.effect?.getComputedTiming().endTime !== Infinity);
        if (moving || now - before > 50 || view() !== shown) last = now;
        shown = view();
        before = now;
      }
      seen.disconnect();
    },
  };

  /** How the pressed control looks: it, what's in it, and the row around it. */
  const looks = (elements) =>
    elements
      .map((el) => {
        const s = getComputedStyle(el);
        return [s.backgroundColor, s.color, s.opacity, s.scale, s.transform, s.boxShadow, s.width].join();
      })
      .join("|");
  const around = (target) => {
    const list = [target, ...all("*", target).slice(0, 12)];
    for (let el = target.parentElement, up = 0; el && up < 6; el = el.parentElement, up++) {
      if (el.matches("main, nav, ol, ul, body, form, [role=menu], [role=dialog]")) break;
      list.push(el);
    }
    return list;
  };

  let run = null;
  const tap = (name) => window.__taps.find((t) => t.name === name);

  window.__tap = {
    page,
    /** Get the page ready for the tap; resolves to where to press. */
    async start(name, group) {
      page.group = group;
      const it = tap(name);
      const memo = {};
      await it.before(page, memo);
      const find = () => it.target(page, memo);
      const clear = (el) => {
        const box = el.getBoundingClientRect();
        // Above the keyboard: as it rises, a toast follows it up a moment later.
        if (box.top < 0 || box.bottom > visualViewport.height) return false;
        // Clear of the header and the tab bar (or in one of them, or over the page).
        return (
          !!el.closest("header, nav, [role=dialog], [role=menu], [data-toast]") ||
          (box.top >= 140 && box.bottom <= innerHeight - 140)
        );
      };
      // Again when the page moved meanwhile (a scroll restored late).
      for (let i = 0; i < 4; i++) {
        const target = await page.until(find, `${name}'s target`);
        if (!clear(target) && !target.closest("[data-toast]")) target.scrollIntoView({ block: "center" });
        await page.quiet();
        if (find()?.isConnected && clear(find())) break;
      }
      const el = find();
      run = { it, memo, el, elements: around(el) };
      const r = el.getBoundingClientRect();
      const x = r.x + (it.at?.x ?? r.width / 2);
      const y = r.y + r.height / 2;
      const under = document.elementFromPoint(x, y);
      if (!under || !(el.contains(under) || under.closest("label")?.contains(el) || under.contains(el)))
        throw new Error(`${name}: something else is under the finger: ${under?.outerHTML.slice(0, 200)}`);
      return { x, y };
    },
    /** Time the next press. Call it once a mouse has come to rest on the target. */
    arm() {
      const mine = run;
      const { it, memo } = mine;
      const out = { marks: {} };
      let down;
      let up;
      // Until the press, the target there now: the app may draw its row anew after `start`.
      const aim = () => {
        const el = it.target(page, memo);
        if (el && el !== mine.el) Object.assign(mine, { el, elements: around(el) });
      };
      aim();
      let base = looks(mine.elements);
      let previous = performance.now();
      // Not a task after the frame: React's own work (a new page's effects) can be ahead of it in
      // the queue, up to 80 ms after the screen was drawn.
      const drawn = (note) => {
        document.documentElement.getBoundingClientRect();
        note(performance.now() + PAINT);
      };
      const events = new AbortController();
      // The target moved from under the finger: nothing was timed.
      addEventListener(
        "pointerdown",
        ({ target }) => {
          aim();
          const { el } = mine;
          out.missed = !(el.contains(target) || target.contains(el) || target.closest("label")?.contains(el));
        },
        { capture: true, once: true, signal: events.signal },
      );
      const listen = (type, note) =>
        addEventListener(type, (e) => note(Math.min(e.timeStamp || Infinity, performance.now())), {
          capture: true,
          once: true,
          signal: events.signal,
        });
      listen("pointerdown", (at) => (down = at));
      listen("pointerup", (at) => (up = at));
      // A touch the page takes for a scroll or a long press.
      listen("pointercancel", () => (out.cancelled = true));
      // Only the app has an on-screen keyboard to wait for.
      const wanted = Object.keys(it.also ?? {}).filter(
        (key) => key !== "keyboard" || !!window.Capacitor?.isNativePlatform?.(),
      );
      out.wanted = wanted;
      const pending = new Set(["response", "settled", ...wanted]);
      const noted = new Set();
      const note = (key, set) => {
        if (noted.has(key)) return;
        noted.add(key);
        drawn((at) => {
          set(at);
          pending.delete(key);
        });
      };
      mine.done = new Promise((resolve) => {
        const step = () => {
          const now = performance.now();
          if (down === undefined) {
            aim();
            base = looks(mine.elements);
          } else {
            // Before `done` is noted: the frame that shows the result counts too.
            if (pending.has("settled")) out.gap = Math.max(out.gap ?? 0, now - previous);
            const done = it.done(page, memo);
            if (!noted.has("response") && (done || looks(mine.elements) !== base))
              note("response", (at) => (out.response = at - down));
            if (done) note("settled", (at) => (out.settled = Math.max(0, at - (up ?? at))));
            for (const key of wanted)
              if (up !== undefined && it.also[key](page, memo))
                note(key, (at) => (out.marks[key] = Math.max(0, at - up)));
          }
          previous = now;
          if (
            (pending.size === 0 && up !== undefined) ||
            out.cancelled ||
            out.missed ||
            (down !== undefined && now - down > 4000)
          ) {
            events.abort();
            resolve(out);
          } else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });
    },
    /**
     * The timed tap, once its result shows (4 s at most), with what the tap leaves put back.
     * `missed`: it landed beside its target; press again, from `start`.
     */
    async result() {
      const out = await run.done;
      if (out.missed) return out;
      if (out.settled === undefined)
        throw new Error(
          `${run.it.name}: ${out.cancelled ? "the press was cancelled" : "no result in 4 s"} at ${location.pathname}${location.search}`,
        );
      await run.it.after?.(page, run.memo);
      return out;
    },
  };
})();
