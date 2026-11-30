import type { entries } from "../en/entries";
import type { Translation } from "../namespace";

export default {
  ns: "entries",
  reviewed: false,
  text: {},
} satisfies Translation<typeof entries>;
