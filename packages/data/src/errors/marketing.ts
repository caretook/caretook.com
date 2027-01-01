export const MARKETING_ERRORS = {
  "publicForms:invalid": {
    message: "Check the form and try again",
    statusCode: 400,
  },
  "waitlistEntryModel:upsertByEmail": {
    message: "Failed to save the waitlist entry",
  },
  "waitlistEntryModel:search": {
    message: "Failed to search the waitlist",
  },
  "waitlistEntryModel:invite": {
    message: "Failed to record the waitlist invite",
  },
  "waitlistEntryModel:getByInviteCodeId": {
    message: "Failed to look up the waitlist invite",
  },
  "waitlistService:notFound": {
    message: "That person isn't on the waitlist",
    statusCode: 404,
  },
  // 409, not 403: the page shows the message as it is.
  "waitlistService:suppressed": {
    message: "We don't email that address: it bounced or marked our mail as spam. Nothing was sent.",
    statusCode: 409,
  },
} as const;
