import type { passText } from "../en/passText";
import type { Translation } from "../namespace";

export default {
  ns: "passText",
  reviewed: false,
  text: {
    removed: "Ronda eliminada",
    due_one: "cada hora, desde la hora prevista",
    due_many: "cada {{count}} de horas, desde la hora prevista",
    due_other: "cada {{count}} horas, desde la hora prevista",
    given_one: "cada hora, desde que se dio",
    given_many: "cada {{count}} de horas, desde que se dio",
    given_other: "cada {{count}} horas, desde que se dio",
  },
} satisfies Translation<typeof passText>;
