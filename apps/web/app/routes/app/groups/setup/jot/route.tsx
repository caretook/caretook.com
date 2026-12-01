import { TryJot } from "~/components/quick-entry";

// Shared by web + native. `setup/jot`: after the last step, Jot to try on the
// group's own records. Not a step: the layout shows its heading (`TRY_JOT_TITLE`),
// and its Next and Later both reach the Timeline.

export default function SetupJot() {
  return <TryJot />;
}
