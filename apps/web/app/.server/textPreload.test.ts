import { describe, expect, it } from "vitest";
import { DEFAULT_LANGUAGE, LANGUAGES } from "@caretook/data/language";
import { preloadLink, textPreloads } from "./textPreload";

const other = LANGUAGES.find((language) => language !== DEFAULT_LANGUAGE)!;
const publicChunk = `/assets/text-${other}-public-Ab_1.js`;
const appChunk = `/assets/text-${other}-app-Cd-2.js`;
// What a client build records: chunk names, then their addresses.
const chunks = { [`text-${other}-public`]: [publicChunk], [`text-${other}-app`]: [appChunk] };

describe("textPreloads", () => {
  it("names the language's chunk of each of the page's groups", () => {
    expect(textPreloads(other, ["public"], chunks)).toEqual([publicChunk]);
    expect(textPreloads(other, ["public", "app"], chunks)).toEqual([publicChunk, appChunk]);
  });

  it("names none for English, nor for a group the build has no chunk of", () => {
    expect(textPreloads(DEFAULT_LANGUAGE, ["public", "app"], chunks)).toEqual([]);
    expect(textPreloads(other, ["unknown"], chunks)).toEqual([]);
  });
});

describe("preloadLink", () => {
  it("preloads each address as a module, and is null for none", () => {
    expect(preloadLink([publicChunk, appChunk])).toBe(
      `<${publicChunk}>; rel=modulepreload, <${appChunk}>; rel=modulepreload`,
    );
    expect(preloadLink([])).toBeNull();
  });
});
