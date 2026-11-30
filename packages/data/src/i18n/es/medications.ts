import type { medications } from "../en/medications";
import type { Translation } from "../namespace";

export default {
  ns: "medications",
  reviewed: false,
  text: {},
} satisfies Translation<typeof medications>;
