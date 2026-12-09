// Types for manifest.mjs, which apps/web/vite.config.ts imports.

type ModuleInfo = { importers: readonly string[]; code?: string | null } | null;

export function textImportersOf(
  ids: readonly string[],
  getModuleInfo: (id: string) => ModuleInfo,
): Record<string, string[]>;

export const TEXT_CHUNK: RegExp;
