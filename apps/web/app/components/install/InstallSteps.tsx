import { setup } from "@caretook/data/i18n";
import { Download } from "lucide-react";
import { Button, Card, Message } from "~/components/ui";
import { promptInstall, useInstallWay } from "~/lib/app-shell/install";
import { useText } from "~/lib/i18n/useText";
import { installSteps } from "./installCopy";

/**
 * How to install Caretook on this device: the browser's own prompt behind a
 * button, or the steps to take in the browser; when it can't be installed, or
 * just was, that there's nothing to do (announced, as the button is gone by
 * then). The page that hosts it has the heading (`install.title`).
 */
export function InstallSteps() {
  const t = useText(setup);
  const way = useInstallWay();
  return (
    <Card data-setup-install={way ?? "none"}>
      {way && <p>{t("install.intro")}</p>}
      {way === "prompt" && (
        <Button
          variant="primary"
          icon={Download}
          className="self-start"
          onClick={() => promptInstall()}
          data-install-button=""
        >
          {t("install.button")}
        </Button>
      )}
      {way && way !== "prompt" && (
        <ol className="list-decimal space-y-1 ps-5" data-install-steps="">
          {installSteps(way, t).map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      )}
      <Message>{way ? "" : t("install.nothing")}</Message>
    </Card>
  );
}
