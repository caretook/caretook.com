import type { settings } from "../en/settings";
import type { Translation } from "../namespace";

export default {
  ns: "settings",
  reviewed: false,
  text: {},
} satisfies Translation<typeof settings>;
