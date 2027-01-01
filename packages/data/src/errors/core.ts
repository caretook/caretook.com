export const CORE_ERRORS = {
  "rateLimitService:store": {
    message: "Failed to read or write the rate limits",
  },
  "uploadReceiptService:store": {
    message: "Failed to read or write the upload receipts",
  },
  "db:missingUrl": {
    message: "DATABASE_URL is not set",
  },
  "db:connect": {
    message: "Failed to connect to the database",
  },
  "db:transaction": {
    message: "Transaction failed",
  },
  "db:migrate": {
    message: "Failed to migrate the database",
  },
  "db:migrate:skipped": {
    message: "Migrations older than the last applied one were skipped",
  },
  "db:environment": {
    message: "Failed to read or write the database's environment marker",
  },
  "db:environment:mismatch": {
    message: "Refusing: this database is marked as another environment than APP_ENV names",
  },
  "db:seed": {
    message: "Failed to seed the database",
  },
  "db:seed:production": {
    message: "Refusing to seed a production database",
  },
  "db:seed:notLocal": {
    message:
      "Refusing to seed a database that isn't on localhost (set APP_ENV=staging or demo for a hosted database)",
  },
  "db:seed:password": {
    message: "Refusing to seed staging or the demo without a secret SEED_USER_PASSWORD (not the dev default)",
  },
  "db:seed:appEnv": {
    message: 'Refusing to seed: APP_ENV must be "staging", "demo" or unset',
  },
  "db:seed:linkKey": {
    message:
      "Refusing to seed staging or the demo without INVITE_LINK_KEY (the server's key, so seeded links open)",
  },
  "db:seed:marker": {
    message: "Refusing to seed: this database is marked as another environment than APP_ENV names",
  },
  "db:seed:noMarker": {
    message: "Refusing to seed a hosted database with no environment marker (migrate it first)",
  },
  "db:seed:now": {
    message: "Refusing to seed: SEED_NOW is no time (an ISO 8601 time, or unset for the clock)",
  },
  "db:reset": {
    message: "Failed to reset staging or the demo",
  },
  "db:reset:notStaging": {
    message:
      "Refusing to reset: only staging or the demo (APP_ENV=staging or demo) can be wiped and reseeded",
  },
  "db:reset:onboarding": {
    message: "Failed to reset the onboarding test account",
  },
  "db:reset:noFileStore": {
    message:
      "Refusing to reset: documents have stored files but no file store is set (BLOB_READ_WRITE_TOKEN)",
  },
  "db:reset:cycle": {
    message: "Refusing to reset: tables reference each other in a cycle, so there is no safe delete order",
  },
  "db:clear": {
    message: "Failed to clear the database",
  },
  "db:clear:notLocal": {
    message: "Refusing to clear a database that isn't on localhost",
  },
  "db:roles": {
    message: "Failed to apply the database roles",
  },
  "baseModel:create": {
    message: "Failed to create",
  },
  "baseModel:create:nothingCreated": {
    message: "Nothing created",
  },
  "baseModel:get": {
    message: "Failed to get. Do you have permission?",
  },
  "baseModel:list": {
    message: "Failed to list. Do you have permission to access the resources you requested?",
  },
  "baseModel:noFilter": {
    message: "A filter is required for this action",
    statusCode: 400,
  },
  "baseModel:filter:unknownField": {
    message: "Unknown filter field",
    statusCode: 400,
  },
  "baseModel:filter:unknownOperator": {
    message: "Unknown filter operator",
    statusCode: 400,
  },
  "baseModel:filter:emptyGroup": {
    message: "Filter groups (and/or) need at least one condition",
    statusCode: 400,
  },
  "baseModel:orderBy:unknownField": {
    message: "Unknown orderBy field",
    statusCode: 400,
  },
  "baseModel:remove": {
    message: "Error deleting. Do you have permission?",
  },
  "baseModel:remove:nothingRemoved": {
    message: "Nothing deleted. Do you have permission?",
  },
  "baseModel:update": {
    message: "Failed to update. Do you have permission?",
  },
  "baseModel:update:nothingUpdated": {
    message: "Nothing updated. Do you have permission?",
  },
  "baseModel:upsert": {
    message: "Failed to upsert. Do you have permission?",
  },
  "baseModel:scopeCheck": {
    message: "Failed to check permissions for the data being written",
  },
  "permissions:unauthorized": {
    message: "Unauthorized",
    statusCode: 403,
  },
  "permissions:unauthenticated": {
    message: "Unauthenticated",
    statusCode: 401,
  },
  "permissions:fieldUnauthorized": {
    message: "You do not have permission to set one or more fields",
    statusCode: 403,
  },
} as const;
