import type { timeline } from "../en/timeline";
import type { Translation } from "../namespace";

export default {
  ns: "timeline",
  reviewed: false,
  text: {
    today: {
      yourNext: "Tu próximo: {{role}} · {{title}} · {{when}}",
      yourNextAll: "Ver todo lo tuyo en el Planificador",
      need_one: "Falta «{{role}}» en {{count}} evento",
      need_many: "Falta «{{role}}» en {{count}} eventos",
      need_other: "Falta «{{role}}» en {{count}} eventos",
      needAll: "Ver los eventos a los que les falta alguien en el Planificador",
    },
  },
} satisfies Translation<typeof timeline>;
