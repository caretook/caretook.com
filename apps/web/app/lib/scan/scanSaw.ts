import type { Reading, ScanCue, ScanText } from "@caretook/data/domain";
import type { CaptureReader } from "~/lib/native/textCapture";
import type { CaptureState } from "./useCapture";
import type { ScanKind } from "./useScan";

/**
 * What a running scan saw and said, told as it happens and changing nothing. Only the label check listens, to
 * record a scan (routes/dev/scan-check); no screen of Caretook's own does (scripts/scan-check/recorderScope.test.mjs).
 * `at`: the scan's own clock, which stands while a scan that stopped rests. What has none is told as it is.
 */
export type ScanSaw =
  /** The scan is made, with the readers there are now: a moment after its screen was asked for. */
  | { saw: "made" }
  /** What came into view, as it was given to the reading. */
  | { saw: "view"; at: number; text: ScanText }
  /** It was read. `known`: it was known for a label by then, which a turn's clock waits for. */
  | { saw: "read"; at: number; known: boolean; reading: Reading }
  /** A photo, a file or pasted words were read in the camera's place. A page's `reading` is empty: it has rows. */
  | { saw: "still"; text: ScanText; photo: boolean; reading: Reading }
  /**
   * A photo was taken or picked and read, whatever the scan then makes of it: its picture as it came, and the text
   * off it, or why there is none. `told`: what the phone says of how its camera took it.
   */
  | ({ saw: "photo"; picture: Blob; text: ScanText | null; why?: string } & PhotoHow)
  /** What the scan made of the photo it last told of. The last said of one stands. */
  | { saw: "use"; as: PhotoUse }
  /**
   * What was read so far is dropped, and the reading starts from nothing (Start over, the app left), or from the
   * `last` views alone: they turned out to be another reader's.
   */
  | { saw: "fresh"; last?: true }
  /** The scan stopped by itself, and why: its turn `held` or ran to its `limit`, or all was read. */
  | { saw: "over"; why: "held" | "limit" | "enough" }
  /** It went on after that: "Keep scanning", or by itself where nothing ends it (`endless`). */
  | { saw: "on"; at: number }
  | { saw: "camera"; state: CaptureState; reader?: CaptureReader }
  | { saw: "panel"; moment: PanelMoment }
  /** Whether the phone's light was asked for, as the camera starts. */
  | { saw: "light"; wanted: unknown }
  /** What the phone answered to a tap on the light. What it does by itself it tells on its own (`watchLight`). */
  | { saw: "lit"; on: boolean }
  /** Done was tapped, over what the screen last said. */
  | { saw: "done" }
  /** What the screen takes the thing for and the word it shows in its band now, with the fields that word names. */
  | { saw: "says"; kind: ScanKind | null; cue: ScanCue | "none" | null; lacks: readonly string[] };
/**
 * On a facts panel's way to its photo: first seen; `whole` in view, again each time it moved; `still` long enough;
 * the photo `asked` of the camera with no tap; the camera has it (`shot`, a tap's too).
 */
export type PanelMoment = "known" | "whole" | "still" | "asked" | "shot";
/** How a photo came: the running camera's own (`live`), taken just now (`taken`), by the scan with no tap (`byItself`). */
export type PhotoHow = { live: boolean; taken: boolean; byItself?: boolean; told?: object };
/** `joined` with what the scan had, `alone` in its place, or `refused`, with what it had left as it was. */
export type PhotoUse = "joined" | "alone" | "refused";
export type OnSaw = (seen: ScanSaw) => void;
