/**
 * The reader's device, for showing its steps first. The rules are the app's own
 * (apps/web/app/lib/app-shell/install.ts and lib/assistant/canDictate.ts),
 * repeated because this site builds from its own folder alone: keep them the same.
 *
 * @typedef {"iphone" | "android"} Device `iphone` is an iPad too.
 * @typedef {{ userAgent: string, touchPoints: number }} Browser `navigator`'s `userAgent` and `maxTouchPoints`.
 */

/** Safari's whole tail: other iOS browsers add their own name to it, and an in-app browser lacks `Version` or `Safari`. */
const SAFARI = /\(KHTML, like Gecko\) Version\/[\d.]+ (Mobile\/\w+ )?Safari\/[\d.]+$/;
/** An Android web view (`; wv`), or an app that names itself. */
const WEB_VIEW =
  /; wv\)|\b(FB_IAB|FBAN|FBAV|Instagram|MicroMessenger|Snapchat|Pinterest|LinkedInApp|BytedanceWebview|GSA)\b|\bLine\//;

/**
 * @param {Browser} browser
 * @returns {Device | null} null on a computer. An iPad in desktop mode calls itself a Mac, but no Mac has a touch screen.
 */
function deviceOf({ userAgent, touchPoints }) {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return "iphone";
  if (/Android/i.test(userAgent)) return "android";
  return /Macintosh/i.test(userAgent) && touchPoints > 1 ? "iphone" : null;
}

/**
 * `inApp`: this is another app's own browser, known by its name or Android's web view mark.
 * `otherBrowser`: an iPhone or iPad browser that isn't Safari, in an app or not. Brave there
 * can't be told from Safari by its user agent, so it counts as Safari.
 *
 * @param {Browser} browser
 * @returns {{ device: Device | null, inApp: boolean, otherBrowser: boolean }}
 */
export function readDevice(browser) {
  const device = deviceOf(browser);
  return {
    device,
    inApp: device !== null && WEB_VIEW.test(browser.userAgent),
    otherBrowser: device === "iphone" && !SAFARI.test(browser.userAgent),
  };
}
