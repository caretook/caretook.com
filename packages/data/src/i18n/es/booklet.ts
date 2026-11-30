import type { booklet } from "../en/booklet";
import type { Translation } from "../namespace";

export default {
  ns: "booklet",
  reviewed: false,
  text: {},
} satisfies Translation<typeof booklet>;
