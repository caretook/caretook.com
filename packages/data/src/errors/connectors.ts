// Connecting a member's own AI assistant to one care group:
// connectorGrantService, the group switch and /mcp.
import { CONNECTOR_READ_ONLY_BY_OWNER_LABEL } from "../db/schema/connectors/connectorRules";

export const CONNECTORS_ERRORS = {
  "connectorGrantService:disabled": {
    message: "This care group doesn't allow assistants. Ask an owner to turn Assistants on.",
    statusCode: 403,
  },
  "connectorGrantService:notMember": {
    message: "Care group not found",
    statusCode: 404,
  },
  "connectorGrantService:scopeNotAllowed": {
    message: "Your role in this care group can connect an assistant for reading only",
    statusCode: 403,
  },
  "connectorGrantService:groupReadOnly": {
    message: `${CONNECTOR_READ_ONLY_BY_OWNER_LABEL}. An assistant can connect to this care group to read only.`,
    statusCode: 403,
  },
  "connectorGrantService:invalid": {
    message: "The connection is invalid",
    statusCode: 400,
  },
  "connectorGrantService:notFound": {
    message: "Connection not found",
    statusCode: 404,
  },
  "connectorGrantService:notAllowed": {
    message: "You can't disconnect that assistant",
    statusCode: 403,
  },
  // Every way a token stops reaching the group reads the same to the
  // assistant: it has to reconnect (a 401 with the bearer challenge).
  "connectorGrantService:invalidToken": {
    message: "The access token is invalid, expired or disconnected",
    statusCode: 401,
  },
  // assistantRequestService: asking the owners to turn assistants on.
  "assistantRequestService:notMember": {
    message: "Care group not found",
    statusCode: 404,
  },
  "assistantRequestService:owner": {
    message: "You're an owner, so you can turn Assistants on yourself in the group's settings",
    statusCode: 403,
  },
  "assistantRequestService:alreadyOn": {
    message: "Assistants are already on for this care group",
    statusCode: 409,
  },
  "assistantRequestModel:lockMembership": { message: "Failed to look up the membership" },
  "connectorImportKeyModel:findKeys": { message: "Failed to look up the import keys" },
  "connectorImportKeyModel:findKey": { message: "Failed to look up the import key" },
  "connectorImportKeyModel:keysOfImport": { message: "Failed to load the import's keys" },
  "connectorImportKeyModel:setImport": { message: "Failed to record what the import added" },
  "connectorImportKeyModel:removeKeysOf": { message: "Failed to remove the import keys" },
  "connectorImportModel:lockForGroup": { message: "Failed to look up the import" },
  "connectorImportModel:countsByKind": { message: "Failed to list the imports" },
  // Another group's import, or another member's, reads the same as one that doesn't exist.
  "connectorImportService:importNotFound": {
    message: "You have no import with this id in this care group",
    statusCode: 404,
  },
  "connectorImportService:importTooOld": {
    message: "This import began too long ago to add to",
    statusCode: 409,
  },
  "connectorImportService:importFull": {
    message: "This call would take the import past the most records one import can add",
    statusCode: 409,
  },
  // An import the member may not undo reads the same as one that doesn't exist.
  "connectorImportUndoService:notFound": {
    message: "You have no import with this id to undo in this care group",
    statusCode: 404,
  },
  "connectorImportUndoService:tooOld": {
    message: "This import began too long ago to undo",
    statusCode: 409,
  },
  "connectorImportUseModel:useOf": { message: "Failed to look up what uses the imported records" },
  "connectorImportUseModel:ownRowsOf": { message: "Failed to look up what the record's own save made" },
  "connectorImportUseModel:changeEntriesOf": { message: "Failed to look up the imported records' changes" },
  "connectorImportService:keyLost": { message: "The import key was removed while importing" },
  // Ends a trial import's transaction, so it rolls back; `importEach` answers in its place.
  "connectorImportService:trialRun": { message: "A trial import was undone, as it always is" },
  "careGroupService:connectorsOwnerOnly": {
    message: "Only an owner can change this care group's Assistants settings",
    statusCode: 403,
  },
  // A read tool's input that its schema can't check (a day before today, in the recipient's zone).
  "connectorTool:invalid": {
    message: "The tool's arguments are invalid",
    statusCode: 400,
  },
  // import_records' trial: a record naming one neither stored nor in the call, which a later call may add.
  "connectorTool:notImportedYet": {
    message: "Names a record that isn't in Caretook yet",
    statusCode: 409,
  },
  // The file tools: the owner's switch, the consent the connection was made under, and a stored picture that won't open.
  "connectorTool:filesOff": {
    message:
      "Files are off for this care group's assistants. An owner can turn them on in Caretook: Group settings, Assistants.",
    statusCode: 403,
  },
  "connectorTool:filesReconnect": {
    message:
      "This connection was made before it could include files. To allow them, disconnect it in Caretook (Settings, Devices), then connect again and agree to files.",
    statusCode: 403,
  },
  "connectorTool:pictureUnavailable": {
    message: "The picture couldn't be opened. Look at it in Caretook.",
    statusCode: 409,
  },
  // cancel_event on a note, a lab result or any other kind but an event.
  "connectorTool:onlyEvents": {
    message: "Only events can be cancelled",
    statusCode: 409,
  },
  // assistantActionService.run: an action the batch can't carry out. `meta.index` names it.
  "assistantActionService:invalid": {
    message: "This action can't be saved as it is",
    statusCode: 400,
  },
  "assistantActionService:medicationGone": {
    message: "That medication is gone. It may have been deleted.",
    statusCode: 404,
  },
  "assistantActionService:medicationStopped": {
    message:
      "That medication had stopped by then. Only doses from before it stopped, or on the day it stopped, can be logged.",
    statusCode: 409,
  },
  "assistantActionService:providerGone": {
    message: "That contact is gone. It may have been deleted.",
    statusCode: 404,
  },
  "assistantActionService:passGone": {
    message: "That med time is gone. It may have been deleted.",
    statusCode: 404,
  },
  "assistantActionService:passEmpty": {
    message: "That med time has no medications.",
    statusCode: 409,
  },
  "assistantActionService:nothingLeft": {
    message: "Nothing is left to give in that med time today.",
    statusCode: 409,
  },
  // Edits: an entry not in the group reads the same as one that doesn't exist.
  "assistantActionService:entryNotFound": {
    message: "That entry wasn't found in this care group.",
    statusCode: 404,
  },
  "assistantActionService:entryDeleted": {
    message: "That entry was deleted, so it can't be changed.",
    statusCode: 409,
  },
  "assistantActionService:notEditable": {
    message:
      "Only notes, events and lab results can be changed this way. Change symptoms, vitals and doses in the app.",
    statusCode: 409,
  },
  // Conditions: one not in the group reads the same as one that doesn't exist.
  "assistantActionService:conditionNotFound": {
    message: "That condition wasn't found in this care group.",
    statusCode: 404,
  },
  "assistantActionService:conditionDeleted": {
    message: "That condition was deleted, so it can't be changed.",
    statusCode: 409,
  },
  // The grant model's own queries (database failures).
  "connectorGrantModel:revoke": { message: "Failed to revoke the connection" },
  "connectorGrantModel:revokeAll": { message: "Failed to revoke connections" },
  "connectorGrantModel:revokeTokens": { message: "Failed to revoke a connection's tokens" },
  "connectorGrantModel:endConsent": { message: "Failed to end a connection's consent" },
  "connectorGrantModel:listLive": { message: "Failed to load the connection" },
  "connectorGrantModel:touch": { message: "Failed to record the connection's use" },
  "connectorGrantModel:getClient": { message: "Failed to load the assistant's registration" },
} as const;
