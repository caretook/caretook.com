import { HeartPulse } from "lucide-react";
import { useEffect, useState } from "react";
import { expect, test } from "vitest";
import { renderInRouter } from "../../../../../test/device";
import { found } from "../../../../../test/found";
import { TodayRow } from "./TodayRow";

// An expandable collapsed Today row measures its line (scrollWidth/clientWidth) only when the line's shown
// text changes: a rerender with the same content reads no layout, while new content that overflows still
// brings Show all. The row's look and its Show all/Show less are todayCard.browser.test.tsx's.

const SHORT = "BP 120/80";
const LONG = Array.from({ length: 40 }, (_, i) => `Reading ${i + 1}`).join(" · ");

/** The harness's state setters, handed out once it mounts. */
const handles = { setText: (_text: string) => {}, bump: () => {} };
/** The last render whose effects ran: `Done` sits after the row, so its effect runs after the row's. */
let committed = -1;

function Done({ tick }: { tick: number }) {
  useEffect(() => {
    committed = tick;
  }, [tick]);
  return null;
}

function Harness() {
  const [text, set] = useState(SHORT);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    handles.setText = set;
    handles.bump = () => setTick((n) => n + 1);
  }, []);
  return (
    <ul>
      <TodayRow row="vitals" status="neutral" Icon={HeartPulse} expandable>
        <span>{text}</span>
      </TodayRow>
      <Done tick={tick} />
    </ul>
  );
}

/** Counts the line's layout reads from now on. */
function countReads(el: HTMLElement) {
  const reads = { count: 0 };
  for (const prop of ["scrollWidth", "clientWidth"] as const) {
    const own = Object.getOwnPropertyDescriptor(Element.prototype, prop);
    Object.defineProperty(el, prop, {
      configurable: true,
      get() {
        reads.count += 1;
        return own?.get?.call(this) as number;
      },
    });
  }
  return reads;
}

const showAll = () => document.querySelector("[data-today-row] button[data-show-all]");

test("a rerender with the same content reads no layout; new content that overflows brings Show all", async () => {
  await renderInRouter(<Harness />);
  const line = await found(() => document.querySelector<HTMLElement>("[data-today-line]"));
  await expect.poll(() => committed).toBe(0);
  // The width observer's first callback comes with the next frame: let two pass before counting.
  for (let i = 0; i < 2; i++) await new Promise((done) => requestAnimationFrame(done));
  expect(showAll()).toBeNull();

  const reads = countReads(line);
  handles.bump();
  await expect.poll(() => committed).toBe(1);
  handles.bump();
  await expect.poll(() => committed).toBe(2);
  expect(reads.count).toBe(0);

  handles.setText(LONG);
  await expect.poll(showAll).not.toBeNull();
  expect(reads.count).toBeGreaterThan(0);
});
