export const APPOINTMENTS_ERRORS = {
  "appointmentSeriesService:invalid": {
    message: "The repeating series is invalid",
    statusCode: 400,
  },
  "appointmentSeriesService:notFound": {
    message: "Repeating series not found",
    statusCode: 404,
  },
  "appointmentSeriesService:immutable": {
    message: "A series' group, recipient and kind can't change",
    statusCode: 400,
  },
  "appointmentSeriesService:noRecipient": {
    message: "This care group has no care recipient yet",
    statusCode: 409,
  },
  "appointmentSeriesService:recipientNotInGroup": {
    message: "That care recipient isn't in this care group",
    statusCode: 400,
  },
  "appointmentSeriesService:providerNotInGroup": {
    message: "A series' contacts must be in this care group",
    statusCode: 400,
  },
  "timelineEntryService:seriesNotInGroup": {
    message: "A visit must belong to a series of its kind in this care group",
    statusCode: 400,
  },
  "timelineEntryService:pastVisit": {
    message: "A series edit can't change a past visit",
    statusCode: 409,
  },
  "timelineEntryService:seriesDayTaken": {
    message: "This series already has a visit that day",
    statusCode: 409,
  },
  "seriesEditService:notFound": {
    message: "That visit is gone. It may have been deleted.",
    statusCode: 404,
  },
  "seriesEditService:notSeriesVisit": {
    message: "Only a visit of a repeating event can change its series",
    statusCode: 400,
  },
  "seriesEditService:unsupported": {
    message: "Only a cancel can change a series here",
    statusCode: 400,
  },
  "seriesEditService:pastVisit": {
    message: "A past visit can't change the visits after it",
    statusCode: 409,
  },
  "seriesEditService:conflict": {
    message: "This series changed while it was being edited. Try again.",
    statusCode: 409,
  },
  "seriesRoleService:invalid": {
    message: "The role on every visit is invalid",
    statusCode: 400,
  },
  "seriesRoleService:notFound": {
    message: "That repeating event is gone. It may have been deleted.",
    statusCode: 404,
  },
  "seriesRoleService:immutable": {
    message: "A role on every visit must be in its series' care group",
    statusCode: 400,
  },
  "seriesRoleService:wrongRole": {
    message: "That role can't be needed on every visit",
    statusCode: 400,
  },
  "seriesRoleService:notMember": {
    message: "That person isn't in this care group",
    statusCode: 400,
  },
  "seriesRoleService:notNeeded": {
    message: "Nobody is needed for this on every visit anymore",
    statusCode: 409,
  },
  "seriesRoleService:taken": {
    message: "Someone else already has this on every visit",
    statusCode: 409,
  },
  "seriesRoleService:notCopied": {
    message: "That person doesn't have this on the repeating event it was copied from",
    statusCode: 409,
  },
  "seriesRoleService:copyTooLate": {
    message: "It's too late to copy this onto the repeating event it was split into",
    statusCode: 409,
  },
  "appointmentSeriesRoleModel:lockSeries": {
    message: "Couldn't lock the repeating event",
    statusCode: 500,
  },
  "appointmentSeriesRoleModel:writtenInTx": {
    message: "Couldn't read the repeating event",
    statusCode: 500,
  },
  "appointmentSeriesRoleModel:shareSeries": {
    message: "Couldn't lock the repeating event",
    statusCode: 500,
  },
  "appointmentSeriesRoleModel:holderRow": {
    message: "Couldn't save who has the role on every visit",
    statusCode: 500,
  },
  "appointmentSeriesRoleModel:removeOwn": {
    message: "Couldn't stop taking the role on every visit",
    statusCode: 500,
  },
  "appointmentSeriesModel:remove": {
    message: "Failed to delete the repeating series",
  },
  "appointmentSeriesModel:topUpZones": {
    message: "Failed to read the repeating series' time zones",
  },
  "appointmentSeriesModel:listDueForTopUp": {
    message: "Failed to read the repeating series due a top-up",
  },
} as const;
