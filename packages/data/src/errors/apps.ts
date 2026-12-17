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
} as const;
