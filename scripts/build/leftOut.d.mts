// Types for leftOut.mjs, which apps/web/vite.config.ts imports. Vite isn't
// resolvable from scripts/, so the config names the plugin type.

export function leaveOut<Plugin>(): Plugin;
