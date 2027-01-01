import type { QuickEntryMic } from "./useQuickEntryMic";

import { jot } from "@caretook/data/i18n";
import { Button, ChipGroup, Message } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { openPhoneSettings } from "~/lib/native/dictation";

/**
 * What the box's microphone has to say, under the field: the words so far while it listens (never in the box),
 * then each doubt about the heard line as a question with the group's own names to pick, a loud room, or why
 * it couldn't listen. Nothing here stops Save: every answer only changes the line's text.
 */
export function QuickEntryHeard({
  mic,
  large,
}: {
  mic: QuickEntryMic;
  /** Easy mode's: every line as large as the help above it. */
  large: boolean;
}) {
  const t = useText(jot);
  const { state, preview, doubts, loud, failure } = mic;
  const waiting =
    state === "starting"
      ? t("heard.starting")
      : state === "finishing"
        ? t("heard.writing")
        : state === "listening" && !preview
          ? t("heard.listening")
          : "";
  if (state === "idle" && !doubts.length && !loud && !failure) return null;
  return (
    <div className={`space-y-2 ${large ? "text-base [&_p]:text-base" : "text-sm"}`} data-quick-heard="">
      {state === "listening" && preview && (
        // It changes with every word: shown, not announced.
        <p className="text-muted" aria-hidden="true" data-quick-heard-preview="">
          {preview}
        </p>
      )}
      <p className="text-muted empty:hidden" role="status">
        {waiting}
      </p>
      {doubts.map((doubt) => {
        if (doubt.kind === "cutOff")
          return (
            <p key="cutOff" className="text-muted" role="status" data-quick-doubt="cutOff">
              {t("heard.cutOff")}
            </p>
          );
        if (doubt.kind === "noMedicine") {
          const label = t("heard.whichMedicine");
          return (
            <div key={`noMedicine:${doubt.at}`} className="space-y-1.5" data-quick-doubt="noMedicine">
              <p className="text-muted">{label}</p>
              <ChipGroup
                label={label}
                actions={doubt.names.map((name) => ({
                  id: name,
                  label: name,
                  onPress: () => mic.addName(doubt, name),
                }))}
              />
            </div>
          );
        }
        const [first] = doubt.names;
        const label = !first
          ? t("heard.notOurs", { heard: doubt.heard })
          : doubt.names.length === 1
            ? t("heard.didYouSay", { name: first })
            : t("heard.didYouSayOneOf", { heard: doubt.heard });
        return (
          <div key={`${doubt.start}:${doubt.heard}`} className="space-y-1.5" data-quick-doubt={doubt.kind}>
            <p className="text-muted">{label}</p>
            {first && (
              <ChipGroup
                label={label}
                actions={[
                  ...doubt.names.map((name) => ({
                    id: name,
                    label: doubt.names.length === 1 ? t("heard.yes", { name }) : name,
                    onPress: () => mic.useName(doubt, name),
                  })),
                  // A half kept as heard would be saved without it, so there is no Keep for one.
                  ...(doubt.kind === "half"
                    ? []
                    : [
                        {
                          id: "keep",
                          label: t("heard.keep", { heard: doubt.heard }),
                          onPress: () => mic.keep(doubt),
                        },
                      ]),
                ]}
              />
            )}
          </div>
        );
      })}
      <Message tone="warning">{loud ? t("heard.loud") : undefined}</Message>
      {failure === "denied" ? (
        <div className="flex flex-wrap items-center gap-2" data-quick-heard-denied="">
          <Message tone="error">{t("heard.denied")}</Message>
          <Button variant="outlined" size="sm" onClick={() => void openPhoneSettings()}>
            {t("heard.settings")}
          </Button>
        </div>
      ) : (
        <Message tone="error">
          {failure === "unready" ? t("heard.unready") : failure ? t("heard.failed") : undefined}
        </Message>
      )}
    </div>
  );
}
