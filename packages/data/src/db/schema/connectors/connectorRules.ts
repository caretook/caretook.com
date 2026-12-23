// The rules for connecting a member's own AI assistant (Claude, ChatGPT…)
// to one or more care groups, shared by the server
// (connectorGrantService, /mcp) and the consent page (/connect). Pure and
// client-safe; the server stays the authority.

import type { GroupRoleName } from "../../../constants/roles";

import { isEasyRole, isWriterRole } from "../../../constants/roles";

/** What a connection may do: read the group, or read it and add to it. */
export const CONNECTOR_SCOPES = ["read", "readWrite"] as const;
export type ConnectorScope = (typeof CONNECTOR_SCOPES)[number];

export const isConnectorScope = (value: unknown): value is ConnectorScope =>
  CONNECTOR_SCOPES.some((scope) => scope === value);

/** The OAuth scopes the authorization server knows (`offline_access` brings a refresh token). */
export const CONNECTOR_OAUTH_SCOPES = {
  read: "group:read",
  write: "group:write",
  offline: "offline_access",
} as const;
export const OAUTH_SCOPES = [
  CONNECTOR_OAUTH_SCOPES.read,
  CONNECTOR_OAUTH_SCOPES.write,
  CONNECTOR_OAUTH_SCOPES.offline,
] as const;

/**
 * What the member agrees to on /connect, recorded (by version) on the
 * grant. Change the text and the version together: a recorded version must
 * always mean the words that person saw. The version names the words, not a
 * launch day: it doesn't move with the legal pages' dates, and the next one
 * must sort after it.
 */
export const CONNECTOR_CONSENT_VERSION = "2026-12-27";
export const CONNECTOR_CONSENT_TEXT =
  "I understand that connecting sends the information I can see in the care groups I tick to the AI assistant I chose, under that company's terms: each group's timeline, notes, vitals, medications, events, todos, care periods and tags; contacts, with the phone numbers, addresses and websites of clinicians, practices, pharmacies and labs; members' names and roles; the names of emergency contacts outside the group and how they are related; and the care recipient's name, age, pronouns, language, the city and state they live in, and medical profile, including allergies, conditions, blood type, code status and notes for helpers; and, where a group's owner allows it, a list of the files I can see and the pictures among them, but never files saved as an ID or insurance card. Contact details of members, the care recipient and emergency contacts are not sent, unless someone typed them into a note or other text, or they show in a picture. I can disconnect it from any of them at any time.";

/** The first consent version whose words name the city and state the care recipient lives in. */
const CONNECTOR_CONSENT_HOME_SINCE = "2026-12-19";

/**
 * Whether a grant's recorded consent version allows sending the care
 * recipient's city and state: versions are ISO dates, so any from the first
 * that named them on does.
 */
export const consentCoversHome = (version: string) => version >= CONNECTOR_CONSENT_HOME_SINCE;

/** The first consent version whose words name the group's files. */
const CONNECTOR_CONSENT_FILES_SINCE = "2026-12-24";

/** Whether a grant's recorded consent version allows sending files, where the group's owner does too. */
export const consentCoversFiles = (version: string) => version >= CONNECTOR_CONSENT_FILES_SINCE;

/** The longest client name we keep or show (names come from the client's own registration). */
export const CONNECTOR_CLIENT_NAME_MAX = 40;

/** A registered client's name as we store and show it: trimmed, at most 40 characters, never empty. */
export const connectorClientName = (name: string | null | undefined) =>
  (name ?? "").replace(/\s+/g, " ").trim().slice(0, CONNECTOR_CLIENT_NAME_MAX).trim() || "AI assistant";

/**
 * The scopes a member with `role` may grant, widest last: viewers read only,
 * and the easy roles none (setup stays with technical members, so a role
 * change to an easy role cuts a connected assistant off). A group its owner
 * set to read only narrows everyone to read.
 */
export const scopesForRole = (
  role: GroupRoleName | null | undefined,
  groupReadOnly = false,
): readonly ConnectorScope[] => {
  if (!role || isEasyRole(role)) return [];
  return isWriterRole(role) && !groupReadOnly ? CONNECTOR_SCOPES : ["read"];
};

/**
 * What a grant may do now: what was granted, narrowed by the member's
 * current role (a caretaker demoted to viewer reads only, whatever they
 * granted) and the group's read-only setting. Null when they're no longer a
 * member, or have an easy role. The stored grant never changes.
 */
export const effectiveScope = (
  granted: ConnectorScope,
  role: GroupRoleName | null | undefined,
  groupReadOnly = false,
): ConnectorScope | null => {
  const allowed = scopesForRole(role, groupReadOnly);
  if (!allowed.length) return null;
  return allowed.includes(granted) ? granted : "read";
};

/**
 * Whether the group's read-only setting is what stops this connection
 * writing: true only when it could write with the setting off. A read grant,
 * a demoted viewer or a token without the write scope is never the owner's
 * doing. `tokenCanWrite` is for /mcp, which knows the token's scopes.
 */
export const readOnlyByOwner = (
  granted: ConnectorScope,
  role: GroupRoleName | null | undefined,
  groupReadOnly: boolean,
  tokenCanWrite = true,
) => groupReadOnly && tokenCanWrite && effectiveScope(granted, role) === "readWrite";

/** The OAuth scopes a grant of `scope` puts on its tokens. */
export const oauthScopesFor = (scope: ConnectorScope): string[] =>
  scope === "readWrite"
    ? [CONNECTOR_OAUTH_SCOPES.read, CONNECTOR_OAUTH_SCOPES.write, CONNECTOR_OAUTH_SCOPES.offline]
    : [CONNECTOR_OAUTH_SCOPES.read, CONNECTOR_OAUTH_SCOPES.offline];

/** A grant's scope as plain words (the consent page, Settings → Devices). */
export const CONNECTOR_SCOPE_LABELS: Record<ConnectorScope, string> = {
  read: "Read only",
  readWrite: "Read and add entries",
};

/** Why a connection can only read when the group's owner chose it (every screen, and /mcp's refusal). */
export const CONNECTOR_READ_ONLY_BY_OWNER_LABEL = "Read only, set by the group owner";
