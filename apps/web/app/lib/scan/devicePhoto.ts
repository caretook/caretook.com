import type { PhotoTaken } from "@caretook/data/domain";
import type { Still } from "./readStill";
import type { ScreenReader } from "./scanFound";

import { isDevicePhoto, showsName, whatIsIt } from "@caretook/data/domain";
import { forOne, hasText } from "./readStill";
import { isOne } from "./scanFound";

/**
 * Whether a photo's words say it is a device's screen, for the reader of pictures, and no page or label of
 * `readers`': one with no words at all is. The one rule wherever a photo is read: on the scanner's screen
 * (`useScan`), or behind it in Jot's list.
 *
 * It goes by what the readers made of it: a page's rows and a sure label are never a device; the rest is weighed by
 * the device's own words, by a name the photo doesn't even print, and by how many words it holds.
 */
export function ofDevice<Kind extends string>(
  still: Still,
  readers: readonly ScreenReader<Kind>[],
  matches: readonly ScreenReader<Kind>[] = whatIsIt(still.text, readers),
): boolean {
  if (!hasText(still)) return true;
  const most = matches[0];
  const one = most && isOne(most) ? forOne(most, still) : null;
  const draft =
    most && isOne(most) && one
      ? (most.target.toDraft(most.target.read(one), one) as { maybe?: true; name?: string })
      : null;
  // Words no reader takes, in which one still read a value of its own (a note that names a medicine).
  const mentions = () =>
    readers.some(
      (reader) => isOne(reader) && Object.keys(reader.target.read(forOne(reader, still)).values).length > 0,
    );
  const taken: PhotoTaken = !most
    ? mentions()
      ? "mention"
      : "none"
    : !draft
      ? "page"
      : draft.maybe
        ? "maybeLabel"
        : "label";
  const rows = still.text.lines.map((line) => line.text);
  const medicine = readers.some((reader) => reader.namesMedicine?.(rows));
  return isDevicePhoto(still.text, taken, showsName(still.text, draft?.name), medicine);
}
