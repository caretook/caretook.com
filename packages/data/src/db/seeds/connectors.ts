import { eq } from "drizzle-orm";
import { getDb } from "../client";
import { careGroupSchema } from "../schema";
import { DEV_GROUP_ID } from "./careGroups";

// Connectors: All the bells and whistles allows assistants, so the
// /connect flow can be tried locally; Lou's Family and the other groups keep
// the default (off). No grants are seeded: connecting makes them.
export const seed = async () => {
  await getDb()
    .update(careGroupSchema)
    .set({ connectorsEnabled: true })
    .where(eq(careGroupSchema.id, DEV_GROUP_ID));
};
