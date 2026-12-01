import { InstallSteps } from "~/components/install";

// Shared by web + native. `setup/install`: after Try Jot, how to put Caretook on
// this device's home screen. Not a step: the layout shows its heading
// (`install.title`) and comes here only when the device can install it; its Next
// and Later both reach the Timeline.

export default function SetupInstall() {
  return <InstallSteps />;
}
