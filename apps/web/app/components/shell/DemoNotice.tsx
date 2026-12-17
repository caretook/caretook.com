import { frame } from "@caretook/data/i18n";
import { Notice } from "~/components/ui";
import { BUILD_APP_ENV, isDemoBuild } from "~/lib/marketing/noindex";
import { useText } from "~/lib/i18n/useText";

/**
 * The demo build's warning on every /app page, first in the frame's
 * announcement region: enter no real health information; expect everything
 * added to be deleted every few days. The kit `Notice` in the warning tone, as
 * on the demo's start form, still a polite `status`, with no dismiss: it stays for the whole visit. Any other build renders nothing.
 */
export function DemoNotice({
  appEnv = BUILD_APP_ENV,
}: {
  /** The build's `APP_ENV`; tests pass one, as the build's is fixed when it's made. */
  appEnv?: string;
}) {
  const t = useText(frame);
  if (!isDemoBuild(appEnv)) return null;
  return (
    <Notice tone="warning" className="mx-4 mt-3 lg:mx-6" data-demo-notice="">
      {t("demo.notice")}
    </Notice>
  );
}
