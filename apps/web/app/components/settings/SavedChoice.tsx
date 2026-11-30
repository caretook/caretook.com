import { useRef, useState } from "react";
import { Message } from "~/components/ui";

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
  return (
    <div className="min-h-5">
      <Message tone="success">
        {status === "saved"
          ? "Saved."
          : status === "pending"
            ? "Saved on this device. It'll sync when you're back online."
            : null}
      </Message>
      {status === "failed" && <Message tone="error">Couldn't save that. Try again.</Message>}
    </div>
  );
}
