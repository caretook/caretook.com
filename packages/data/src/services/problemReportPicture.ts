import { sql } from "drizzle-orm";
import { problemReportSchema } from "../db/schema";
import { linkSubkey } from "../utils/linkToken";
import { openWith, sealWith } from "../utils/seal";

// A problem report's picture as the table keeps it: its JPEG's base64, sealed
// for the report's id. The sender's service seals and the staff's opens, both
// here, so the two can't come to use different keys.

/** The key's purpose. Changing it leaves every stored picture unreadable. */
const PURPOSE = "problem-report-picture";

/** `picture` sealed for report `id`, or null without a key here. */
export const sealReportPicture = (picture: string, id: string) => {
  const key = linkSubkey(PURPOSE);
  return key && sealWith(key, picture, id);
};

/** The picture sealed for report `id` (as Postgres keeps the id), or null when it doesn't open here. */
export const openReportPicture = (sealed: string, id: string) => {
  const key = linkSubkey(PURPOSE);
  return key && openWith(key, sealed, id);
};

/** Whether a report has a picture, as a column to select. */
export const hasPicture = sql<boolean>`${problemReportSchema.pictureSealed} IS NOT NULL`;
