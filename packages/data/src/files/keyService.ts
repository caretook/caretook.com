import { DecryptCommand, EncryptCommand, KMSClient } from "@aws-sdk/client-kms";
import { awsCredentialsProvider } from "@vercel/functions/oidc";

import { logConfigWarning } from "../logging";
import { isDeployedEnv } from "../utils/deployedEnvs";
import { openWith, sealingKey, sealWith } from "../utils/seal";

// Wraps a group's file key for storage (server only), with the group's id
// bound in: a wrapped key opens only for its own group. Deployed (APP_ENV
// staging or production) it is AWS KMS when FILES_KMS_KEY_ARN and
// FILES_AWS_ROLE_ARN are both set, signed in through Vercel's OIDC token (no
// stored AWS keys), else none. Dev, tests and CI use the stand-in, which seals
// the key under FILES_MASTER_KEY (a dev key when unset).

export type KeyService = {
  wrap: (groupKey: Uint8Array, groupId: string) => Promise<string>;
  /** The key wrapped for `groupId`; rejects when it doesn't open. */
  unwrap: (wrapped: string, groupId: string) => Promise<Uint8Array>;
};

/** The part of the KMS client the service uses, so a test can pass a fake. */
export type KmsClient = {
  send: (command: EncryptCommand | DecryptCommand) => Promise<{
    CiphertextBlob?: Uint8Array;
    Plaintext?: Uint8Array;
    KeyId?: string;
  }>;
};

const DEV_KEY = "caretook-dev-files-master-key (never in production)";

/** The KMS key service: `Encrypt` and `Decrypt` under `keyId`, with the context `{ groupId }`. */
export const kmsKeyService = ({ client, keyId }: { client: KmsClient; keyId: string }): KeyService => ({
  wrap: async (groupKey, groupId) => {
    const out = await client.send(
      new EncryptCommand({ KeyId: keyId, Plaintext: groupKey, EncryptionContext: { groupId } }),
    );
    if (!out.CiphertextBlob) throw new Error("KMS returned no ciphertext");
    return Buffer.from(out.CiphertextBlob).toString("base64url");
  },
  unwrap: async (wrapped, groupId) => {
    const out = await client.send(
      new DecryptCommand({
        KeyId: keyId,
        CiphertextBlob: Buffer.from(wrapped, "base64url"),
        EncryptionContext: { groupId },
      }),
    );
    if (!out.Plaintext) throw new Error("Could not unwrap the key");
    return new Uint8Array(out.Plaintext);
  },
});

/** The region in a KMS key ARN (`arn:aws:kms:<region>:<account>:key/<id>`), or null. */
export const kmsRegion = (keyArn: string) => {
  const [arn, , service, region] = keyArn.split(":");
  return arn === "arn" && service === "kms" && region ? region : null;
};

// One client per key and role, so its signed-in credentials are reused.
let cached: { id: string; service: KeyService } | undefined;
let badArnLogged = false;

const deployedKeyService = (keyArn: string, roleArn: string): KeyService | null => {
  const region = kmsRegion(keyArn);
  if (!region) {
    // Logged, not thrown: documents answer `storageUnavailable` as with no settings.
    if (!badArnLogged)
      logConfigWarning("files: FILES_KMS_KEY_ARN is not a KMS key ARN, so documents are off");
    badArnLogged = true;
    return null;
  }
  const id = `${keyArn} ${roleArn}`;
  if (cached?.id !== id) {
    const client = new KMSClient({
      region,
      credentials: awsCredentialsProvider({ roleArn, clientConfig: { region } }),
    });
    cached = { id, service: kmsKeyService({ client, keyId: keyArn }) };
  }
  return cached.service;
};

const standInKeyService = (env: NodeJS.ProcessEnv): KeyService | null => {
  const key = sealingKey(env.FILES_MASTER_KEY, DEV_KEY, env);
  if (!key) return null;
  return {
    wrap: (groupKey, groupId) =>
      Promise.resolve(sealWith(key, Buffer.from(groupKey).toString("base64url"), groupId)),
    unwrap: (wrapped, groupId) => {
      const text = openWith(key, wrapped, groupId);
      if (text === null) return Promise.reject(new Error("Could not unwrap the key"));
      return Promise.resolve(new Uint8Array(Buffer.from(text, "base64url")));
    },
  };
};

export const keyService = (env: NodeJS.ProcessEnv = process.env): KeyService | null => {
  const deployed = isDeployedEnv(env.APP_ENV);
  if (!deployed) return standInKeyService(env);
  const keyArn = env.FILES_KMS_KEY_ARN?.trim();
  const roleArn = env.FILES_AWS_ROLE_ARN?.trim();
  return keyArn && roleArn ? deployedKeyService(keyArn, roleArn) : null;
};
