import type { ScanText } from "@caretook/data/domain";

import { expect, it } from "vitest";
import { recordSession } from "./recordSession";

const VIEW: ScanText = { lines: [{ text: "QTY: 30" }], barcodes: [] };
const READING = { values: {}, unsure: [] };

it("says the names the scan was made with, not those there were as the recorder opened", () => {
  const session = recordSession({ mode: "app", header: {} });
  const long = { medicines: 90, supplements: 5 };
  session.names({ medicines: 10, supplements: 5 }, true);
  // The long list came while the scanner still asked whether this phone can scan.
  session.names(long, false);
  session.saw({ saw: "made" });
  session.saw({ saw: "view", at: 1000, text: VIEW });
  session.saw({ saw: "read", at: 1200, known: true, reading: READING });
  const recording = session.finish([], []);
  expect(recording.names).toEqual([{ at: 0, ...long }]);
  expect(recording.events?.map(({ what }) => what)).not.toContain("fresh");
});
