import { openWith, sealingKey, sealWith } from "../utils/seal";

// Wraps a group's file key for storage (server only). No key service is
// picked yet, so the stand-in seals the key under FILES_MASTER_KEY with the
// group's id as associated data: a wrapped key opens only for its own group.
// Deployed without the secret there is no service (as `linkKey` does).

export type KeyService = {
  wrap: (groupKey: Uint8Array, groupId: string) => string;
  /** The key wrapped for `groupId`; throws when it doesn't open. */
  unwrap: (wrapped: string, groupId: string) => Uint8Array;
};

const DEV_KEY = "caretook-dev-files-master-key (never in production)";

export const keyService = (env: NodeJS.ProcessEnv = process.env): KeyService | null => {
  const deployed = ["staging", "production"].includes(env.APP_ENV?.trim() ?? "");
  if (deployed && !env.FILES_MASTER_KEY?.trim()) return null;
  const key = sealingKey(env.FILES_MASTER_KEY, DEV_KEY, env);
  if (!key) return null;
  return {
    wrap: (groupKey, groupId) => sealWith(key, Buffer.from(groupKey).toString("base64url"), groupId),
    unwrap: (wrapped, groupId) => {
      const text = openWith(key, wrapped, groupId);
      if (text === null) throw new Error("Could not unwrap the key");
      return new Uint8Array(Buffer.from(text, "base64url"));
    },
  };
};
