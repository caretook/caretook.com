import type { entryWords } from "../en/entryWords";
import type { Translation } from "../namespace";

export default {
  ns: "entryWords",
  reviewed: false,
  text: {},
} satisfies Translation<typeof entryWords>;
