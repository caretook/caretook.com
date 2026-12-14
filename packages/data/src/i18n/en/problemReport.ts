import { defineNamespace } from "../namespace";

// "Report a problem": what a signed-in person sends the team from inside the app.
export const problemReport = defineNamespace("problemReport", {
  refusedToast:
    "A problem report couldn't be sent. What you wrote is still on this device. You can email us at {{email}}.",
});
