import type { shellText } from "../en/shellText";
import type { Translation } from "../namespace";

export default {
  ns: "shellText",
  reviewed: false,
  text: {
    writing_one: "{{names}} está escribiendo",
    writing_many: "{{names}} están escribiendo",
    writing_other: "{{names}} están escribiendo",
    writingIn_one: "{{names}} está escribiendo: {{title}}",
    writingIn_many: "{{names}} están escribiendo: {{title}}",
    writingIn_other: "{{names}} están escribiendo: {{title}}",
    liveDot_one: "{{names}} está escribiendo aquí ahora",
    liveDot_many: "{{names}} están escribiendo aquí ahora",
    liveDot_other: "{{names}} están escribiendo aquí ahora",
    editing_one: "{{names}} está editando",
    editing_many: "{{names}} están editando",
    editing_other: "{{names}} están editando",
    someone: "Alguien",
    removedProvider: "Profesional de salud eliminado",
    with: "con {{names}}",
    withMore_one: "con {{names}} y {{count}} más",
    withMore_many: "con {{names}} y {{count}} más",
    withMore_other: "con {{names}} y {{count}} más",
  },
} satisfies Translation<typeof shellText>;
