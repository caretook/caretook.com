import type { auth } from "./en/auth";
import type { common } from "./en/common";
import type { errors } from "./en/errors";
import type { labels } from "./en/labels";
import type { planText } from "./en/planText";
import type { passText } from "./en/passText";
import type { medicationText } from "./en/medicationText";

/** Every English namespace's text, by name. A new namespace adds its line. */
export type Catalogs = {
  common: (typeof common)["text"];
  auth: (typeof auth)["text"];
  errors: (typeof errors)["text"];
  labels: (typeof labels)["text"];
  planText: (typeof planText)["text"];
  passText: (typeof passText)["text"];
  medicationText: (typeof medicationText)["text"];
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
