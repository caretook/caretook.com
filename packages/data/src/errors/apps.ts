// Apps that sign people in with their Caretook account: registeredAppService.
export const APPS_ERRORS = {
  "registeredAppService:invalid": {
    message: "Check the form and try again",
    statusCode: 400,
  },
  "registeredAppService:notFound": {
    message: "No app has that id",
    statusCode: 404,
  },
  "registeredAppService:slugTaken": {
    message: "Another app has that slug",
    statusCode: 409,
  },
  "registeredAppService:unknownAdmin": {
    message: "No account has one of those email addresses",
    statusCode: 400,
  },
  "registeredAppService:termsVersionLowered": {
    message: "The terms version can only go up",
    statusCode: 400,
  },
  "registeredAppService:logoType": {
    message: "The logo must be a PNG, JPEG or WebP image",
    statusCode: 400,
  },
  "registeredAppService:logoSize": {
    message: "The logo must be at most 256 KB",
    statusCode: 400,
  },
  "registeredAppService:disabled": {
    message: "This app isn't available",
    statusCode: 403,
  },
  "registeredAppService:insecureRedirect": {
    message: "Redirect addresses must start with https://",
    statusCode: 400,
  },
  "registeredAppService:clientRefused": {
    message: "The sign-in server refused the app's client change",
  },
  "registeredAppService:query": {
    message: "Failed to read or change the app",
  },
  // App invites: appInviteService.
  "appInviteService:invalid": {
    message: "Check the email address and try again",
    statusCode: 400,
  },
  "appInviteService:notFound": {
    message: "No such invite",
    statusCode: 404,
  },
  "appInviteService:alreadyInvited": {
    message: "That address already has an invite waiting",
    statusCode: 409,
  },
  "appInviteService:dailyLimit": {
    message: "This app has sent as many invites as it can today. Try again tomorrow.",
    statusCode: 429,
  },
  "appInviteService:wrongEmail": {
    message: "This invite is for a different email address",
    statusCode: 403,
  },
  "appInviteService:unusable": {
    message: "This invite can no longer be used",
    statusCode: 410,
  },
  "appInviteService:notAttested": {
    message: "Confirm the care recipient agreed to share with this person first",
    statusCode: 400,
  },
  "appInviteService:noConsent": {
    message: "Agree to what the care group shares before joining",
    statusCode: 400,
  },
  "appInviteService:hasRole": {
    message: "That person already has this role or a higher one",
    statusCode: 409,
  },
  "appInviteService:inCaretook": {
    message: "That person is already in the group in Caretook: change their role there",
    statusCode: 409,
  },
  "appInviteService:alreadyInGroup": {
    message: "You’re already in this care group in Caretook. Ask an owner to change your role there.",
    statusCode: 409,
  },
  "appInviteModel:getByToken": {
    message: "Failed to look up the invite",
  },
  "appInviteService:query": {
    message: "Failed to read or change the invite",
  },
  // Care groups in an app and the roles people have there: appGroupService.
  "appGroupService:invalid": {
    message: "Check the form and try again",
    statusCode: 400,
  },
  "appGroupService:notFound": {
    message: "No such care group",
    statusCode: 404,
  },
  "appGroupService:managersOnly": {
    message: "Only the group's owners and admins can do this",
    statusCode: 403,
  },
  "appGroupService:managedInCaretook": {
    message: "Owners and admins are changed in Caretook",
    statusCode: 409,
  },
  "registeredAppGroupModel:endRolesOf": {
    message: "Failed to end the app roles",
  },
  "appGroupService:query": {
    message: "Failed to read or change the group's apps",
  },
  // Every way an app's token stops working reads the same to the app: it
  // refreshes once, then asks the person to sign in (a 401).
  "appCallerService:invalidToken": {
    message: "The access token is invalid, expired or revoked",
    statusCode: 401,
  },
} as const;
