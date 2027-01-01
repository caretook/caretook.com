export const AUTH_ERRORS = {
  "userService:notFound": {
    message: "No user found",
    statusCode: 404,
  },
  "ticket:invalid": {
    message: "This invitation can't be used to create an account",
    statusCode: 403,
  },
  "ticket:emailMismatch": {
    message: "Use the email address the invitation was sent to",
    statusCode: 400,
  },
  "ticket:accountExists": {
    message: "An account with this email already exists. Sign in instead.",
    statusCode: 409,
  },
  "ticket:weakPassword": {
    message: "Use at least 12 characters",
    statusCode: 400,
  },
  "ticket:breachedPassword": {
    message: "This password has appeared in a data breach. Choose a different one.",
    statusCode: 400,
  },
  "demo:off": {
    message: "The demo isn't available here",
    statusCode: 404,
  },
  "demo:locked": {
    message: "The demo doesn't do this: it's a sample to look around in",
    statusCode: 403,
  },
  "twoFactor:required": {
    message: "Turn on two-factor sign-in in your account settings to do this",
    statusCode: 403,
  },
  "legal:required": {
    message: "Agree to Caretook's terms to do this",
    statusCode: 403,
  },
  // Staff work needs a session signed in with a passkey (staffPasskeyRule.ts).
  "passkey:required": {
    message: "Sign in with a passkey to do this. Add one in your account settings first",
    statusCode: 403,
  },
  "authKeys:failed": {
    message: "Failed to rotate the JWT signing keys",
  },
  "retentionService:purge": {
    message: "Failed to purge expired sessions, tokens or clients",
  },
  "legalAcceptanceService:query": {
    message: "Failed to read the legal acceptances",
  },
  "userModel:notFound": {
    message: "User not found",
    statusCode: 404,
  },
  "userModel:notWhole": {
    message: "Only the user's public profile is readable",
    statusCode: 403,
  },
  "userModel:getAuthFacts": {
    message: "Failed to look up the signed-in user",
  },
  "accessCodeModel:getByCode": {
    message: "Failed to look up the access code",
  },
  "accessCodeModel:countUse": {
    message: "Failed to count the access code's use",
  },
} as const;
