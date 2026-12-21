// The kit's motion (theme.css), shortened for component tests. Every sheet, dialog, menu
// and Collapse opens on `--motion` (240 ms), sheets, menus and popovers close on
// `--motion-exit` (150 ms) and feedback moves on `--motion-fast` (120 ms), and a
// sheet's exit holds its close or navigation for as long as its transition
// (`useSheetExit`'s `exitMs`). Tests open and close overlays many times each,
// so waiting the real length cost the component tier minutes. Here all three
// (every length the theme names) run at a tenth of their length: still a
// transition (the same code paths, `transitionend` and the held exit), only
// shorter. A test that measures the motion itself takes it back at its real
// length with `realMotion()`, for the test or (in a `beforeEach`) its file.

const ID = "test-fast-motion";
/** Exported for motion.test.ts: every motion length the theme names, at a tenth. */
export const FAST = ":root:root { --motion: 24ms; --motion-fast: 12ms; --motion-exit: 15ms; }";

/** Shorten the motion (test/setup.ts, before each test). */
export const fastMotion = () => {
  if (document.getElementById(ID)) return;
  const style = document.createElement("style");
  style.id = ID;
  style.textContent = FAST;
  document.head.append(style);
};

/** The real motion lengths for the rest of this test. */
export const realMotion = () => {
  document.getElementById(ID)?.remove();
};
