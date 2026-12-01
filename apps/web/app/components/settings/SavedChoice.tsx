import { settings } from "@caretook/data/i18n";
import { useRef, useState } from "react";
import { Message } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

type SaveStatus = "saving" | "saved" | "pending" | "failed";

/**
 * A setting saved as soon as it's chosen (`saveSettings`), and how that went.
 * `value` is the settings store's (`useMySettings`), which the save publishes
 * to at once, as does a background refresh bringing another device's change.
 */
export function useSavedChoice<T>(value: T, save: (next: T) => Promise<"saved" | "pending">) {
  const [status, setStatus] = useState<SaveStatus | null>(null);
  // Only the latest choice reports its outcome.
  const latest = useRef(0);
  const choose = (next: T) => {
    if (next === value) return;
    const mine = ++latest.current;
    setStatus("saving");
    save(next).then(
      (outcome) => mine === latest.current && setStatus(outcome),
      () => mine === latest.current && setStatus("failed"),
    );
  };
  return { value, status, choose };
}

/** How the latest choice's save went. */
export function SaveStatusLine({ status }: { status: SaveStatus | null }) {
  const t = useText(settings);
  return (
    <div className="min-h-5">
      <Message tone="success">
        {status === "saved" ? t("saved.done") : status === "pending" ? t("saved.pending") : null}
      </Message>
      {status === "failed" && <Message tone="error">{t("saved.failed")}</Message>}
    </div>
  );
}
