import type { ReminderLead } from "@caretook/data/schema";
import type { RemindChoice, RemindSettings } from "~/lib/calendars/remindMe";

import { entries } from "@caretook/data/i18n";
import { MAX_REMINDER_LEADS } from "@caretook/data/schema";
import { ORPCError } from "@orpc/client";
import { useEffect, useState } from "react";
import { CheckField, FormFooter, Loading, Message, Sheet } from "~/components/ui";
import { FIELD_LABEL } from "~/components/ui/styles";
import { useGroup } from "~/lib/app-shell/group";
import { feltSave } from "~/lib/core/savedTap";
import { remindSummary } from "~/lib/calendars/remindMe";
import { rpc } from "~/lib/core/rpc";
import { leadChoices, withLead } from "~/lib/calendars/reminderChoices";
import { errorText } from "~/lib/i18n/errorText";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";

type Mode = RemindChoice["mode"];

const MODES: readonly Mode[] = ["default", "mute", "extra"];

type Loaded = { settings: RemindSettings; choice: RemindChoice };

/**
 * "Remind me" for one appointment, from its ⋯ menu: Use my
 * settings, No reminders for this one, or Also remind me (lead choices, up to
 * three), with a line saying what will be sent. The member's own choice, any
 * role. It lives on the server only, so offline the sheet says it needs a
 * connection. Its calls name the user the group was opened for.
 */
export function RemindMeSheet({
  groupId,
  entryId,
  title,
  onClose,
}: {
  groupId: string;
  entryId: string;
  title: string;
  onClose: () => void;
}) {
  const t = useText(entries);
  const words = useWords();
  const { userId } = useGroup();
  const [loaded, setLoaded] = useState<Loaded | "offline" | "loading">(() =>
    typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "loading",
  );
  const [mode, setMode] = useState<Mode>("default");
  const [leads, setLeads] = useState<ReminderLead[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (loaded !== "loading") return;
    let alive = true;
    void Promise.all([
      rpc.calendars.settings.get({ groupId }, { context: { forUser: userId } }),
      rpc.calendars.overrides.get({ groupId, entryId }, { context: { forUser: userId } }),
    ]).then(
      ([settings, choice]) => {
        if (!alive) return;
        setLoaded({ settings, choice });
        setMode(choice.mode);
        setLeads(choice.mode === "extra" ? choice.leads : []);
      },
      () => alive && setLoaded("offline"),
    );
    return () => {
      alive = false;
    };
  }, [loaded, userId, groupId, entryId]);

  const current = (): RemindChoice =>
    mode === "extra" ? { mode, leads } : mode === "mute" ? { mode } : { mode: "default" };

  const save = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await rpc.calendars.overrides.set(
        { groupId, entryId, choice: current() },
        { context: { forUser: userId } },
      );
      feltSave("form");
      onClose();
    } catch (e) {
      setBusy(false);
      setError(
        e instanceof TypeError
          ? t("remind.offline")
          : e instanceof ORPCError && e.message
            ? errorText(e)
            : t("remind.failed"),
      );
    }
  };

  const ready = typeof loaded === "object";
  return (
    <Sheet
      guardChanges
      isOpen
      onOpenChange={(open) => !open && onClose()}
      title={t("remind.title", { title })}
    >
      {loaded === "offline" ? (
        <Message data-remind-offline="">{t("remind.offline")}</Message>
      ) : !ready ? (
        <Loading label={t("remind.loading")} />
      ) : (
        <form
          className="space-y-3"
          data-remind-sheet=""
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <fieldset className="space-y-2">
            <legend className="sr-only">{t("remind.legend")}</legend>
            {MODES.map((m) => (
              <label key={m} className="flex cursor-pointer items-center gap-3">
                <input
                  type="radio"
                  name="remind-mode"
                  className="radio radio-sm"
                  value={m}
                  checked={mode === m}
                  onChange={() => setMode(m)}
                />
                <span>{t(`remind.${m}`)}</span>
              </label>
            ))}
          </fieldset>
          {mode === "extra" && (
            <fieldset className="flex flex-col gap-2 pl-8" data-remind-leads="">
              <legend className={FIELD_LABEL}>{t("remind.when")}</legend>
              {leadChoices(leads, words).map((choice) => (
                <CheckField
                  key={choice.lead}
                  label={choice.label}
                  checked={choice.checked}
                  disabled={choice.disabled}
                  onChange={(e) => setLeads(withLead(leads, choice.lead, e.target.checked))}
                />
              ))}
              <p className="text-muted text-sm">{t("remind.cap", { max: MAX_REMINDER_LEADS })}</p>
            </fieldset>
          )}
          <p className="text-muted text-sm" data-remind-summary="" aria-live="polite">
            {remindSummary(current(), loaded.settings, words)}
          </p>
          {error && <Message tone="error">{error}</Message>}
          <FormFooter
            submitLabel={t("remind.save")}
            busy={busy}
            busyLabel={t("remind.saving")}
            submitDisabled={mode === "extra" && !leads.length}
          />
        </form>
      )}
    </Sheet>
  );
}
