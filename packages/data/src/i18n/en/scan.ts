import { defineNamespace } from "../namespace";

// Scanning printed text with the phone: the camera's screen, the mark on what it filled, and what each scan
// is for (`label`: a medicine label). The Android notice is the privacy page's promise in short: change them together.
export const scan = defineNamespace("scan", {
  starting: "Starting the camera…",
  looking: "Looking for words…",
  read_one: "{{count}} field read",
  read_other: "{{count}} fields read",
  readingFile: "Reading the file…",
  sorting: "Filling in the form…",
  notReadYet: "not read yet",
  isRead: "read",
  inDoubt: "read, but not sure",
  done: "Done",
  startOver: "Start over",
  cancel: "Cancel",
  file: "Photo or PDF",
  camera: "Use the camera",
  firstPages: "Read the first {{read}} of {{pages}} pages.",
  noWords: "No words found in that file. Try a sharper photo.",
  unreadable: "Couldn't read that file. Try another.",
  denied: "Caretook can't use the camera. Turn it on in your phone's settings, or use a photo or PDF.",
  restricted: "This phone doesn't allow the camera. You can use a photo or PDF.",
  failed: "The camera stopped. Start over, or use a photo or PDF.",
  left: "The scan stopped when you left the app. Start over when you're ready.",
  settings: "Open settings",
  mark: { scanned: "Scanned: check it", proposed: "Proposed: check it", doubt: "Not sure: check it" },
  notice: {
    title: "Your phone reads the label.",
    body: "The picture and the words stay on this phone until you save. Google's reader does the reading, and it sends Google usage numbers, such as your phone's model and how fast it ran. Never the picture or the words.",
    start: "Start scanning",
    privacy: "Privacy",
  },
  label: {
    button: "Scan label",
    title: "Scan label",
    how: "Use a plain background with no other words in view. Turn a bottle slowly, or lay the flat printed copy down.",
    nameRead: "Read as “{{text}}”. Is it one of these?",
    nameReadOnly: "Read as “{{text}}”. Type the name if that's not right.",
    picks: "Nearest medicine names",
  },
});
