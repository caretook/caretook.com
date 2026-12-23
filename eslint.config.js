// @ts-check
import js from "@eslint/js";
import prettier from "eslint-config-prettier";
import reactHooks from "eslint-plugin-react-hooks";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";
import jsxA11y from "eslint-plugin-jsx-a11y";
import tseslint from "typescript-eslint";
import caretook, {
  ceilingRules,
  kitGuard,
  platformGuard,
  roleGuard,
  textGuard,
} from "./scripts/eslint/plugin.mjs";

export default defineConfig(
  globalIgnores([
    "**/node_modules/",
    "**/build/",
    "**/coverage/",
    "**/.react-router/",
    "apps/docs/dist/",
    "apps/docs/.astro/",
    "**/db/migrations/",
    ".postgres/",
    ".loops/",
    ".claude/worktrees/",
    // The native projects (Capacitor's, with the web build copied in).
    "apps/web/ios/",
    "apps/web/android/",
    // Type-aware rule tests' fixtures, each folder with its own tsconfig.
    "scripts/eslint/fixtures/",
  ]),

  js.configs.recommended,

  // Type-aware rules: they catch floating promises and unsafe `any`, which
  // matter here because errors are returned values, not exceptions.
  tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      globals: globals.node,
      // One program for the whole repo (tsconfig.eslint.json), not the project service's program per
      // tsconfig: each package's program re-checked @caretook/data's source, and the five held 7.7 GB
      // at once against 3.2 GB for one (B-1423). `pnpm typecheck` still checks each package on its own.
      parserOptions: {
        project: ["./tsconfig.eslint.json"],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/consistent-type-imports": [
        "error",
        { prefer: "type-imports", fixStyle: "separate-type-imports" },
      ],
      // React Router's templates write `meta({}: Route.MetaArgs)`.
      "no-empty-pattern": ["error", { allowObjectPatternsAsParameters: true }],
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", destructuredArrayIgnorePattern: "^_" },
      ],
    },
  },

  {
    files: ["apps/web/**/*.{ts,tsx}", "packages/ui/**/*.{ts,tsx}"],
    // jsx-a11y 6.10 declares ESLint ≤9 as its peer; it runs on 10 (checked by `pnpm lint`).
    extends: [reactHooks.configs.flat.recommended, jsxA11y.flatConfigs.recommended],
    languageOptions: { globals: globals.browser },
    rules: {
      // React Router's idiom: `throw redirect(...)` (a Response) from loaders and actions.
      "@typescript-eslint/only-throw-error": [
        "error",
        {
          allow: [
            { from: "lib", name: "Response" },
            { from: "package", package: "react-router", name: "DataWithResponseInit" },
          ],
        },
      ],
    },
  },

  // The component-test harness's rules (scripts/eslint/plugin.mjs). A real exception carries
  // `// eslint-disable-next-line caretook/<rule> -- <reason>`.
  {
    files: [
      "apps/web/**/*.browser.test.tsx",
      "apps/web/test/**",
      "apps/web/**/*World.tsx",
      "packages/ui/**/*.browser.test.tsx",
      "packages/ui/test/**",
    ],
    plugins: { caretook },
    rules: {
      "caretook/no-call-timeout": "error",
      "caretook/no-non-null-user-event": "error",
      "caretook/no-non-null-in-expect": "error",
      "caretook/no-fixed-sleep": "error",
    },
  },

  // The kit's guard: React Aria only in the kit (packages/ui) and ui/, no hand-written kit classes (lists: scripts/eslint/kit-guard.mjs).
  ...kitGuard,

  // The role guard: no role-name comparisons outside the role module (lists: scripts/eslint/role-guard.mjs).
  ...roleGuard,

  // The platform guard: platform, shared and product code import only what they may (scripts/eslint/platform-boundary.mjs).
  ...platformGuard,

  // The text guard: no words written in the JSX of the app (exemptions: scripts/eslint/text-guard.mjs).
  ...textGuard,

  // Rules held to per-file ceilings: an old file may not add more, a new one starts at 0 (scripts/eslint/ceiling.mjs).
  ...ceilingRules,

  // Vitest's config doesn't type-check under the strict base (it imports .mjs and .ts paths), so it
  // keeps TypeScript's default project, as before.
  {
    files: ["vitest.config.ts"],
    languageOptions: {
      parserOptions: { project: false, projectService: { allowDefaultProject: ["vitest.config.ts"] } },
    },
  },

  // Plain JS config files aren't in any tsconfig.
  { files: ["**/*.{js,mjs,cjs}"], extends: [tseslint.configs.disableTypeChecked] },

  // Browser-check specs hand functions to the page (page.evaluate): Node's and the browser's globals.
  {
    files: ["scripts/browser-checks/*.{js,mjs}"],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },

  // Last: turns off every rule that would fight Prettier's formatting.
  prettier,
);
