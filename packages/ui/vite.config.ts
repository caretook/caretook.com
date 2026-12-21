import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

// The kit's own component tests (Vitest's `ui:components` project): Tailwind and
// daisyUI through the kit's theme, one React. An app builds the kit with its own config.
export default defineConfig({
  plugins: [tailwindcss()],
  resolve: { dedupe: ["react", "react-dom"] },
  optimizeDeps: { include: ["@internationalized/date"] },
});
