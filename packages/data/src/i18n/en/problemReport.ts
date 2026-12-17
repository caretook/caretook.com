import { defineNamespace } from "../namespace";

// "Report a problem": what a signed-in person sends the team from inside the app.
export const problemReport = defineNamespace("problemReport", {
  refusedToast:
    "A problem report couldn't be sent. What you wrote is still on this device. You can email us at {{email}}.",
  refusedOpen: "Open it",
  question: "What happened?",
  leaveOut: "Please leave out health details, like conditions or medications, and people's names.",
  needsWords: "Say what happened first.",
  refusedBefore: "This report couldn't be sent. You can send it again, or discard it.",
  discardTitle: "Discard this report?",
  discardMessage: "What you wrote will be deleted from this device.",
  mayEmail: "You can send me an email to discuss this problem",
  send: "Send",
  sending: "Sending…",
  refused: "We couldn't take your report. What you wrote is still here. You can email us at {{email}}.",
  unreachable:
    "Your report couldn't be sent, or saved on this device. What you wrote is still here: try again, or email us at {{email}}.",
  sent: "Thanks for telling us. We got your report.",
  waiting:
    "Thanks. Your report is saved on this device. It goes by itself when you're back online, or the next time you open Caretook.",
  picture: {
    warning:
      "A picture may show health information about the person you care for, and Caretook staff will see it.",
    add: "Add a picture",
    remove: "Remove",
    alt: "The picture that will be sent with your report",
    needsConnection: "A picture needs a connection. Words you write can wait until you're back online.",
    refused: {
      notAllowedType: "Only a photo or a screenshot can be added here.",
      heicUnsupported: "This phone can't read that picture. Take it again as a JPEG, or choose another.",
      tooLarge: "That picture is too big. Choose a smaller one.",
      unreadable: "That picture couldn't be read. Try again, or choose another.",
    },
  },
  unreachablePicture:
    "Your report and picture couldn't be sent. What you wrote is still here: try again, or remove the picture and send the words on their own. You can also email us at {{email}}.",
  details: {
    title: "Sent with your report",
    appVersion: "App version",
    screen: "Screen",
    browser: "Browser",
    os: "System",
    unknown: "Unknown",
    online: "Online",
    yes: "Yes",
    no: "No",
    sync: "Sync",
    // The state, then how many changes wait to upload.
    syncWaiting_one: "{{state}}, {{count}} change waiting",
    syncWaiting_other: "{{state}}, {{count}} changes waiting",
    state: {
      unknown: "Unknown",
      offline: "Offline",
      ok: "Working",
      failing: "Failing",
    },
    errorCodes: "Recent errors",
    none: "None",
  },
});
