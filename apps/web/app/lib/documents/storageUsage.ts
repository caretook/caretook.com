/** The unit and size a byte count reads best in: megabytes under a gigabyte, else gigabytes. */
export const storageAmount = (bytes: number) =>
  bytes >= 1024 ** 3
    ? { unit: "gigabyte" as const, value: bytes / 1024 ** 3 }
    : { unit: "megabyte" as const, value: bytes / 1024 ** 2 };

/** A byte count as "12 MB" or "1 GB" in the locale given, one decimal at most. */
export const formatStorage = (bytes: number, locale: string) => {
  const { unit, value } = storageAmount(bytes);
  return new Intl.NumberFormat(locale, {
    style: "unit",
    unit,
    unitDisplay: "short",
    maximumFractionDigits: 1,
  }).format(value);
};
