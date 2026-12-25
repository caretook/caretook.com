import type { QuickEntrySize } from "./QuickEntryBox";
import type { MicState } from "./useQuickEntryMic";

import { jot } from "@caretook/data/i18n";
import { Mic, Square } from "lucide-react";
import { IconButton } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { BUTTON_PLACE, BUTTON_SIZE } from "./QuickEntryScanButton";

/**
 * The box's own microphone, an icon inside its border beside the scan and suggestions buttons: a tap starts
 * listening and it turns into Stop (pressed); while the phone gets ready, or writes the words down, it waits.
 */
export function QuickEntryMicButton({
  size,
  beside,
  state,
  onPress,
}: {
  size: QuickEntrySize;
  /** How many of the box's other buttons show. */
  beside: 0 | 1 | 2;
  state: MicState;
  onPress: () => void;
}) {
  const t = useText(jot);
  const listening = state === "listening";
  return (
    <IconButton
      label={listening ? t("heard.stop") : t("heard.speak")}
      icon={listening ? Square : Mic}
      size={BUTTON_SIZE[size]}
      className={`absolute ${BUTTON_PLACE[size][beside]}`}
      // A toggle only while on: off, it looks as the buttons beside it do.
      pressed={listening || undefined}
      disabled={state === "starting" || state === "finishing"}
      data-quick-mic={state}
      onPress={onPress}
    />
  );
}
