// The install page's words, apart from its component so a layout can have the heading alone.

export const INSTALL_TITLE = "Put Caretook on your home screen";

export const INSTALL_INTRO = "Caretook opens from your home screen like any other app.";

/** What to do in the browser, for a device whose browser has no prompt we can open. */
export const INSTALL_STEPS = {
  ios: ["Tap Share in your browser (it may be behind the … menu).", "Choose Add to Home Screen.", "Tap Add."],
  menu: ["Open your browser's menu.", "Choose Install app or Add to Home screen."],
} as const;

export const INSTALL_NOTHING = "There's nothing to do here: go on with Next.";
