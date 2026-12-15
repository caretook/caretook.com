import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";

/**
 * A sidebar group that lists every page in a folder of src/content/docs, so a
 * new page needs no entry here. A page's `sidebar.order` sets its place.
 * @param {string} label
 * @param {string} directory
 */
const folder = (label, directory) => ({ label, items: [{ autogenerate: { directory } }] });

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
        folder("Get started", "start"),
        folder("Jot", "jot"),
        folder("AI assistants", "assistants"),
      ],
    }),
  ],
});
