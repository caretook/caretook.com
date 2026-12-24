import { scan } from "@caretook/data/i18n";
import { Button } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { nativePlatform, openExternal } from "~/lib/native/platform";

/** Holds only that the notice was shown on this phone. */
const SHOWN_KEY = "caretook.readerNotice";

/** The website's page: the app has none of its own. */
const privacyPage = () => `${import.meta.env.VITE_API_ORIGIN || window.location.origin}/privacy`;

/** Whether Android's reader still has to be told about: once per install, before it or the camera starts. */
export const readerNoticeDue = () => {
  if (nativePlatform() !== "android") return false;
  try {
    return localStorage.getItem(SHOWN_KEY) === null;
  } catch {
    return true;
  }
};

/** What Google's reader sends and what it never does, on Android before the first scan (the privacy page's promise). */
export function ReaderNotice({
  titleId,
  onStart,
  onCancel,
}: {
  titleId: string;
  onStart: () => void;
  onCancel?: () => void;
}) {
  const t = useText(scan);
  return (
    <div className="bg-base-100 flex h-full flex-col justify-center gap-4 px-6 pb-[env(safe-area-inset-bottom)]">
      <h2 id={titleId} className="text-xl font-semibold">
        {t("notice.title")}
      </h2>
      <p>{t("notice.body")}</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="primary"
          onClick={() => {
            try {
              localStorage.setItem(SHOWN_KEY, "1");
            } catch {
              // Shown again next time, then.
            }
            onStart();
          }}
        >
          {t("notice.start")}
        </Button>
        {onCancel && <Button onClick={onCancel}>{t("cancel")}</Button>}
        <Button variant="link" onClick={() => void openExternal(privacyPage())}>
          {t("notice.privacy")}
        </Button>
      </div>
    </div>
  );
}
