import { existsSync, readdirSync } from "node:fs";
import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";

/**
 * A sidebar group that lists every page in a folder of src/content/docs, so a
 * new page needs no entry here. A page's `sidebar.order` sets its place. A
 * folder with no page yet gets no group.
 * @param {string} label
 * @param {string} directory
 */
function folder(label, directory) {
  const path = new URL(`./src/content/docs/${directory}/`, import.meta.url);
  const hasPages =
    existsSync(path) && readdirSync(path, { recursive: true }).some((file) => String(file).endsWith(".mdx"));
  return hasPages ? [{ label, items: [{ autogenerate: { directory } }] }] : [];
}

export default defineConfig({
  site: "https://help.caretook.com",
  integrations: [
    starlight({
      title: "Caretook Help",
      locales: { root: { label: "English", lang: "en" } },
      logo: { light: "./src/assets/mark-light.svg", dark: "./src/assets/mark-dark.svg" },
      customCss: ["./src/styles/brand.css"],
      sidebar: [
        { slug: "index" },
        ...folder("Get started", "start"),
        ...folder("How it fits together", "how"),
        ...folder("Every day", "everyday"),
        ...folder("Jot", "jot"),
        ...folder("Paper and emergencies", "paper"),
        ...folder("For someone who finds apps hard", "easy"),
        ...folder("Staying in step", "staying-in-step"),
        ...folder("AI assistants", "assistants"),
        ...folder("Your account and your data", "account"),
        ...folder("When something's wrong", "trouble"),
      ],
    }),
  ],
});
