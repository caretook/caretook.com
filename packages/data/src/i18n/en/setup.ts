import { defineNamespace } from "../namespace";

// Setting up a group, and conditions.
export const setup = defineNamespace("setup", {
  install: {
    title: "Put Caretook on your home screen",
    intro: "Caretook opens from your home screen like any other app.",
    button: "Install",
    nothing: "There's nothing to do here: go on with Next.",
    ios: {
      share: "Tap Share in your browser (it may be behind the … menu).",
      choose: "Choose Add to Home Screen.",
      add: "Tap Add.",
    },
    // Chrome's own labels, from Google's help in each language.
    chrome: {
      more: "Tap More (⋮) next to the address bar.",
      choose: "Choose Install and create shortcut, then Install.",
      follow: "Follow the steps on the screen.",
    },
    // Any other browser: the labels differ, so this names none.
    menu: {
      open: "Open your browser's menu.",
      choose: "Choose the option to install the app or add it to your home screen.",
    },
  },
});
