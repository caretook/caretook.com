import { common } from "@caretook/data/i18n";
import { SUPPORT_EMAIL } from "~/lib/app-shell/supportEmail";
import { useText } from "~/lib/i18n/useText";

/** An error page's line for someone who can't report from the app: the support address, as an email link. */
export function SupportHelp({ className }: { className?: string }) {
  // Only `common`: a signed-out page shows this too.
  const t = useText(common);
  return (
    <p className={className}>
      {t("errorPage.help")}{" "}
      <a href={`mailto:${SUPPORT_EMAIL}`} className="link">
        {SUPPORT_EMAIL}
      </a>
    </p>
  );
}
