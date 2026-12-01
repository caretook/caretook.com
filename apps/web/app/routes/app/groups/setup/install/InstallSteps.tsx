import { Download } from "lucide-react";
import { Button, Card, Message } from "~/components/ui";
import { promptInstall, useInstallWay } from "~/lib/app-shell/install";
import { INSTALL_INTRO, INSTALL_NOTHING, INSTALL_STEPS } from "./installCopy";

/**
 * How to install Caretook on this device: the browser's own prompt behind a
 * button, or the steps to take in the browser; when it can't be installed, or
 * just was, that there's nothing to do (announced, as the button is gone by
 * then). The page that hosts it has the heading (`INSTALL_TITLE`).
 */
export function InstallSteps() {
  const way = useInstallWay();
  return (
    <Card data-setup-install={way ?? "none"}>
      {way && <p>{INSTALL_INTRO}</p>}
      {way === "prompt" && (
        <Button
          variant="primary"
          icon={Download}
          className="self-start"
          onClick={promptInstall}
          data-install-button=""
        >
          Install
        </Button>
      )}
      {(way === "ios" || way === "menu") && (
        <ol className="list-decimal space-y-1 ps-5" data-install-steps="">
          {INSTALL_STEPS[way].map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      )}
      <Message>{way ? "" : INSTALL_NOTHING}</Message>
    </Card>
  );
}
