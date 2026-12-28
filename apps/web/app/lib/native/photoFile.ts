// A picked photo the page can't decode, decoded by the phone (android/…/PhotoFilePlugin.kt): Android's web view
// reads no HEIC, while Android itself does from 9, and both of its pickers hand the file over as it is. An iPhone's
// web view reads HEIC itself. A failure is logged by its kind, never with the photo.

import { fromBase64Url, toBase64Url } from "@caretook/data/domain";
import { errorKind } from "../scan/errorKind";
import { nativePlatform } from "./platform";

type PhotoFilePlugin = {
  /** `photo` is base64url; the answer is plain base64. */
  toJpeg(options: { photo: string; maxSide: number }): Promise<{ jpeg: string } | { failed: string }>;
};

/** Once, and in an object, never bare: the plugin is a proxy whose `then` never answers. */
let plugin: Promise<{ PhotoFile: PhotoFilePlugin }> | undefined;
const load = () =>
  (plugin ??= import("@capacitor/core").then(({ registerPlugin }) => ({
    PhotoFile: registerPlugin<PhotoFilePlugin>("PhotoFile"),
  })));

/** The photo as an upright JPEG, its longest side at most `maxSide`; null where the phone can't, or isn't Android. */
export async function phoneJpeg(photo: Uint8Array, maxSide: number): Promise<Uint8Array<ArrayBuffer> | null> {
  if (nativePlatform() !== "android") return null;
  try {
    const answer = await (await load()).PhotoFile.toJpeg({ photo: toBase64Url(photo), maxSide });
    // Plain base64 has no "-" or "_", so the base64url decoder reads it as is.
    if ("jpeg" in answer) return fromBase64Url(answer.jpeg);
    console.warn("The phone couldn't decode a photo", answer.failed);
    return null;
  } catch (error) {
    // An app from before the plugin was in it, say.
    console.warn("The phone couldn't be asked to decode a photo", errorKind(error));
    return null;
  }
}
