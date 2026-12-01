import { TryJot } from "~/components/quick-entry";
// For the build only (the layouts above load it): the one route that would reach the settings and
// recent actions without the session, which splits its chunk in three, 1 KB more on every /app load.
import "~/lib/auth/session";

// Shared by web + native. `setup/jot`: after the last step, Jot to try on the
// group's own records. Not a step: the layout shows its heading (`TRY_JOT_TITLE`),
// and its Next and Later both reach the Timeline.

export default function SetupJot() {
  return <TryJot />;
}
