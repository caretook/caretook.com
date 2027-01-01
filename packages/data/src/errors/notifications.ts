export const NOTIFICATIONS_ERRORS = {
  "emailSuppression:invalid": {
    message: "Check the suppression's details",
    statusCode: 400,
  },
  "emailSuppression:notFound": {
    message: "That address isn't suppressed",
    statusCode: 404,
  },
  "emailSuppression:query": {
    message: "Failed to read or write the email suppressions",
  },
  "notify:invalidData": {
    message: "The notification's data is invalid",
    statusCode: 400,
  },
  "notify:render": {
    message: "Failed to render the notification",
  },
  "notify:enqueue": {
    message: "Failed to queue the notification",
  },
  "notify:deliver": {
    message: "Failed to deliver queued notifications",
  },
  "notify:send": {
    message: "The mail sender refused the message",
  },
  "notify:failedCount": {
    message: "Failed to count the failed mail",
  },
} as const;
