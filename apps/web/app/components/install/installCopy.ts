// The steps to install the app, apart from their component so the install tip has the same ones.

/** The keys, in `setup`, of what to do in the browser, for each way that has no prompt we can open. */
export const INSTALL_STEPS = {
  ios: ["install.ios.share", "install.ios.choose", "install.ios.add"],
  chrome: ["install.chrome.more", "install.chrome.choose", "install.chrome.follow"],
  samsung: ["install.samsung.menu", "install.samsung.add", "install.samsung.home"],
  edge: ["install.edge.menu", "install.edge.add", "install.edge.follow"],
  firefox: ["install.firefox.menu", "install.firefox.add", "install.firefox.confirm"],
  menu: ["install.menu.open", "install.menu.choose"],
} as const;

type StepKey = (typeof INSTALL_STEPS)[keyof typeof INSTALL_STEPS][number];

/** The steps for a way, with `useText(setup)` or `textOf(setup)`. */
export const installSteps = (way: keyof typeof INSTALL_STEPS, t: (key: StepKey) => string): string[] =>
  INSTALL_STEPS[way].map((key) => t(key));
