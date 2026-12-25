import type { QuickEntrySize } from "./QuickEntryBox";
import type { MicState } from "./useQuickEntryMic";

import { jot } from "@caretook/data/i18n";
import { Mic, Square } from "lucide-react";
import { IconButton } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

const BUTTON_SIZE = { md: "sm", lg: "md" } as const;
/** Where it sits inside the box's border, by how many buttons are at its right. */
const PLACE: Record<QuickEntrySize, readonly [string, string, string]> = {
  md: ["top-1.5 right-1.5", "top-1.5 right-12", "top-1.5 right-22.5"],
  lg: ["top-3 right-3", "top-3 right-16", "top-3 right-29"],
};

const LISTENING = "border-primary bg-primary text-primary-content hover:bg-primary active:bg-primary";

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
      // Listening is the one state nobody may miss: the main colour, in light and dark.
      className={`absolute ${PLACE[size][beside]} ${listening ? LISTENING : ""}`}
      // A toggle only while on: off, it looks as the buttons beside it do.
      pressed={listening || undefined}
      disabled={state === "starting" || state === "finishing"}
      data-quick-mic={state}
      onPress={onPress}
    />
  );
}
