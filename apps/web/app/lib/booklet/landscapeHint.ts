// Whether a landscape sheet's page tells a person to pick landscape in the print dialog. Pure; unit-tested in web:unit.

/**
 * True in a browser whose print is Safari's: it ignores a page's own size, so the wide pages lose columns on
 * upright paper unless the person turns it. That is every browser on an iPhone or iPad (Apple's engine whatever
 * its name; an iPad calls itself a Mac, one with a touch screen) and Safari on a Mac. Not the iPhone app, which
 * turns the paper itself, nor Chrome, Edge or Firefox elsewhere.
 */
export const needsLandscapeHint = (userAgent: string, maxTouchPoints: number, platform: string): boolean => {
  if (platform !== "web") return false;
  if (/iPhone|iPad|iPod/.test(userAgent)) return true;
  if (!/Macintosh/.test(userAgent)) return false;
  return maxTouchPoints > 1 || (/Safari\//.test(userAgent) && !/Chrome|Chromium|Edg|Firefox/.test(userAgent));
};
