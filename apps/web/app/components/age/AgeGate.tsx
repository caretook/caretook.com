import { auth, common } from "@caretook/data/i18n";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "~/components/ui/plain";
import { useLanguage, useText } from "~/lib/i18n/useText";
import { AuthCard } from "~/routes/account/AuthCard";

/** How long the phone may take before there is a way on: Not now, or Try again once more. */
const SLOW_MS = 10_000;

/** The website's page on deleting an account, in the language on screen: the app has none of its own. */
const deletePage = (language: string) =>
  `${import.meta.env.VITE_API_ORIGIN || window.location.origin}${language === "es" ? "/es" : ""}/delete-account`;

/**
 * The page before the app at its first start: why it asks the phone for an age group, and Continue. `stopped`: the
 * phone said under 13, so the way to delete an account, and Try again. There is no router above it, so no `Link`.
 */
export function AgeGate({
  stopped,
  ask,
  onNotNow,
}: {
  stopped: boolean;
  /** Asks the phone; resolves once its answer has been acted on. Never rejects. */
  ask: () => Promise<void>;
  onNotNow: () => void;
}) {
  const t = useText(auth);
  const tKit = useText(common);
  const language = useLanguage();
  const page = useRef<HTMLDivElement>(null);
  const [stoppedBefore] = useState(stopped);
  /** The ask being waited for, or null. */
  const waiting = useRef<object | null>(null);
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);

  const press = useCallback(async () => {
    if (waiting.current) return;
    const mine = (waiting.current = {});
    setBusy(true);
    await ask();
    if (waiting.current !== mine) return;
    waiting.current = null;
    setBusy(false);
    setSlow(false);
  }, [ask]);

  // Opened while already stopped: the age may have been corrected since.
  useEffect(() => {
    if (stoppedBefore) void press();
  }, [stoppedBefore, press]);

  useEffect(() => {
    if (!busy) return;
    const timer = setTimeout(() => {
      if (!stopped) return setSlow(true);
      waiting.current = null;
      setBusy(false);
    }, SLOW_MS);
    return () => clearTimeout(timer);
  }, [busy, stopped]);

  // The button that was pressed is gone: a screen reader goes to the new page's start.
  useEffect(() => {
    if (stopped) page.current?.querySelector("main")?.focus();
  }, [stopped]);

  return (
    <div
      ref={page}
      lang={language}
      data-age-gate={stopped ? "stopped" : "question"}
      className="fixed inset-0 z-50 overflow-y-auto bg-base-200"
    >
      {stopped ? (
        <AuthCard title={t("ageCheck.stopTitle")}>
          <p>{t("ageCheck.stopWhy")}</p>
          <p>
            {t("ageCheck.haveAccount")}{" "}
            {/* Another site's link: the app opens it in the phone's browser (`installNativeLinks`). */}
            <Button variant="link" href={deletePage(language)}>
              {t("ageCheck.deleteIt")}
            </Button>
          </p>
          <p>{t("ageCheck.ageWrong")}</p>
          <div className="flex justify-end">
            <Button busy={busy} onClick={() => void press()}>
              {tKit("kit.tryAgain")}
            </Button>
          </div>
        </AuthCard>
      ) : (
        <AuthCard title={t("ageCheck.title")}>
          <p>{t("ageCheck.why")}</p>
          {slow && (
            <div>
              <Button variant="link" className="min-h-11" onClick={onNotNow}>
                {t("passkeyOffer.notNow")}
              </Button>
            </div>
          )}
          <div className="flex justify-end">
            <Button variant="primary" busy={busy} onClick={() => void press()}>
              {t("signIn.continue")}
            </Button>
          </div>
        </AuthCard>
      )}
    </div>
  );
}
