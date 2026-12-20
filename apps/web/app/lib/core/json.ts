/** A JSON text column as the device has it, read; null for none or bad JSON. */
export const parseJson = (text: string | null | undefined): unknown => {
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
};
