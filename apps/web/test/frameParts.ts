import type { Device } from "./device";

import { waitUntil } from "./found";

/**
 * Waits until the /app frame's lazy parts (`lazyChunks.ts`) have loaded and their first answers show.
 * `settle()` alone knows nothing of a chunk on its way. The group menu needs it before it's opened: open,
 * it keeps its rows, so a "Finish setting up" that comes late stays out until the next open (`SetupMenuStep.tsx`).
 */
export const framePartsIn = async (device: Pick<Device, "settle">) => {
  await waitUntil(() => !window.optionalChunks, "the frame's lazy parts loaded");
  await device.settle();
};
