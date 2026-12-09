import type { jot } from "../en/jot";
import type { Translation } from "../namespace";

export default {
  ns: "jot",
  reviewed: false,
  text: {
    alreadyLogged: "Ya estaba registrado.",
    plainBox: {
      placeholder: "Escribe una nota",
      help: "Lo que escribas se guarda como una nota, tal como lo escribiste.",
    },
  },
} satisfies Translation<typeof jot>;
