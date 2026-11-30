import type { auth } from "./en/auth";
import type { common } from "./en/common";

/** Every English namespace's text, by name. A new namespace adds its line. */
export type Catalogs = {
  common: (typeof common)["text"];
  auth: (typeof auth)["text"];
};

/** A namespace's name. */
export type CatalogName = keyof Catalogs;

// i18next's own hook for types: it checks every `t` key and its placeholders against the English text.
declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "common";
    resources: Catalogs;
  }
}
