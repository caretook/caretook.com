const formats = new Map<string, Intl.DateTimeFormat>();

/**
 * One `Intl.DateTimeFormat` per locale and options, made on first use: building one is slow
 * on a phone and the lists format many dates. The key is the locale ("" for the device's)
 * and the options' entries sorted by name, so their order doesn't matter.
 */
export const dateTimeFormat = (
  locale: string | undefined,
  options: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat => {
  const key = `${locale ?? ""}|${Object.entries(options)
    .filter(([, value]) => value !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([name, value]) => `${name}=${String(value)}`)
    .join(",")}`;
  let format = formats.get(key);
  if (!format) {
    format = new Intl.DateTimeFormat(locale, options);
    formats.set(key, format);
  }
  return format;
};

/**
 * `dateTimeFormat` for options that never change, for a place that formats many dates: made
 * once with them, asked with a locale and a zone (the device's without one). It finds its
 * formatter by those two alone, where `dateTimeFormat` reads every option on each call.
 */
export const dateTimeFormatOf = (options: Omit<Intl.DateTimeFormatOptions, "timeZone">) => {
  const made = new Map<string, Intl.DateTimeFormat>();
  return (locale: string | undefined, timeZone?: string): Intl.DateTimeFormat => {
    const key = `${locale}|${timeZone}`;
    let format = made.get(key);
    if (!format) made.set(key, (format = dateTimeFormat(locale, { ...options, timeZone })));
    return format;
  };
};
