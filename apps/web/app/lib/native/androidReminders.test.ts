import { ANDROID_REMINDERS_CHANNEL } from "@caretook/data/push";
import { connections, wordsOf } from "@caretook/data/i18n";
import { serverText } from "@caretook/data/i18n/server";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const res = (path: string) =>
  readFileSync(new URL(`../../../android/app/src/main/res/${path}`, import.meta.url), "utf8");
const said = (xml: string, name: string) => new RegExp(`<string name="${name}"[^>]*>([^<]*)<`).exec(xml)?.[1];

// A reminder naming a channel the app didn't make falls into Android's "Miscellaneous", silently.
it("the server sends reminders to the channel the Android app makes", () => {
  expect(said(res("values/strings.xml"), "reminders_channel_id")).toBe(ANDROID_REMINDERS_CHANNEL);
});

it("the phone's settings call that channel what the app's Reminders page is called, in each language", () => {
  for (const [language, folder] of [
    ["en", "values"],
    ["es", "values-es"],
  ] as const)
    expect(said(res(`${folder}/strings.xml`), "reminders_channel")).toBe(
      wordsOf(serverText(language), language).of(connections)("calendar.reminders.title"),
    );
});
