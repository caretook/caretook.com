import type { todos } from "../en/todos";
import type { Translation } from "../namespace";

export default {
  ns: "todos",
  reviewed: false,
  text: {},
} satisfies Translation<typeof todos>;
