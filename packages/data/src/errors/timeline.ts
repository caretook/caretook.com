export const TIMELINE_ERRORS = {
  "timelineEntryService:invalid": {
    message: "The timeline entry is invalid",
    statusCode: 400,
  },
  "timelineEntryService:notFound": {
    message: "Timeline entry not found",
    statusCode: 404,
  },
  "timelineEntryService:noRecipient": {
    message: "This care group has no care recipient yet",
    statusCode: 409,
  },
  "timelineEntryService:duplicateRecord": {
    message: "Couldn't record a duplicate dose upload",
    statusCode: 500,
  },
  "timelineEntryService:immutable": {
    message: "An entry's group, recipient and kind can't change",
    statusCode: 400,
  },
  "timelineEntryService:recipientNotInGroup": {
    message: "That care recipient isn't in this care group",
    statusCode: 400,
  },
  "timelineEntryService:medicationNotInGroup": {
    message: "That medication isn't in this care group",
    statusCode: 400,
  },
  "timelineEntryService:systemWrittenKind": {
    message: "Medication changes are written with the medication, not by hand",
    statusCode: 403,
  },
  "timelineEntryService:loggerOnly": {
    message: "This role can only log notes, events, symptoms, vitals and doses",
    statusCode: 403,
  },
  "timelineEntryService:rescheduledToNotInGroup": {
    message: "A rescheduled event must point at another event in this care group",
    statusCode: 400,
  },
  "symptomTypeService:invalid": {
    message: "The symptom name is invalid",
    statusCode: 400,
  },
  "symptomTypeService:backfill": {
    message: "Couldn't fill in the symptom catalog",
    statusCode: 500,
  },
  "symptomTypeService:notFound": {
    message: "That symptom isn't in this care group's list",
    statusCode: 404,
  },
  "symptomTypeService:merged": {
    message: "That symptom was merged into another and can't be archived or brought back",
    statusCode: 409,
  },
  "symptomTypeService:sameSymptom": {
    message: "A symptom can't be replaced by itself",
    statusCode: 400,
  },
  "symptomTypeService:replacementNotFound": {
    message: "The replacement symptom isn't in this care group's list",
    statusCode: 404,
  },
  "symptomTypeService:replacementMerged": {
    message: "The replacement symptom was itself merged into another",
    statusCode: 409,
  },
  "entryMemberService:invalid": {
    message: "The person on the entry is invalid",
    statusCode: 400,
  },
  "entryMemberService:entryNotFound": {
    message: "That entry is gone. It may have been deleted.",
    statusCode: 404,
  },
  "entryMemberService:wrongRole": {
    message: "That role doesn't fit this kind of entry",
    statusCode: 400,
  },
  "entryMemberService:notMember": {
    message: "That person isn't in this care group",
    statusCode: 400,
  },
  "entryMemberService:immutable": {
    message: "A person's entry must be in its care group, and their row can't change",
    statusCode: 400,
  },
  "entryMemberService:taken": {
    message: "Someone else already has this",
    statusCode: 409,
  },
  "entryMemberService:notNeeded": {
    message: "Nobody is needed for this anymore",
    statusCode: 409,
  },
  "timelineEntryMemberModel:lockEntry": {
    message: "Couldn't lock the entry",
    statusCode: 500,
  },
  "timelineEntryMemberModel:restoreName": {
    message: "Couldn't put the name back",
    statusCode: 500,
  },
  "timelineEntryMemberModel:lockRow": {
    message: "Couldn't lock the person on the entry",
    statusCode: 500,
  },
  "timelineEntryMemberModel:setFillers": {
    message: "Couldn't record who put the member on the entry",
    statusCode: 500,
  },
  "timelineEntryMemberModel:claimRow": {
    message: "Couldn't put the member on the event",
    statusCode: 500,
  },
  "timelineEntryMemberModel:removeOwnClaim": {
    message: "Couldn't take the member off the event",
    statusCode: 500,
  },
  "timelineEntryMemberModel:removeForRelog": {
    message: "Couldn't take the deleted dose's people off it",
    statusCode: 500,
  },
  "entryNeedService:invalid": {
    message: "The need on the event is invalid",
    statusCode: 400,
  },
  "entryNeedService:entryNotFound": {
    message: "That event is gone. It may have been deleted.",
    statusCode: 404,
  },
  "entryNeedService:wrongRole": {
    message: "That role can't be needed on this kind of entry",
    statusCode: 400,
  },
  "entryNeedService:immutable": {
    message: "A need's event must be in its care group",
    statusCode: 400,
  },
  "groupRoleService:invalid": {
    message: "The role's name is invalid",
    statusCode: 400,
  },
  "groupRoleService:notFound": {
    message: "That role isn't in this care group",
    statusCode: 404,
  },
  "groupRoleService:immutable": {
    message: "A role's group and built-in can't change",
    statusCode: 400,
  },
  "groupRoleService:entryNotFound": {
    message: "That entry is gone. It may have been deleted.",
    statusCode: 404,
  },
  "groupRoleService:wrongEntry": {
    message: "Only a note or an event in the role's care group takes a role of its own",
    statusCode: 400,
  },
  "groupRoleModel:restoreName": {
    message: "Couldn't put the role's name back",
    statusCode: 500,
  },
  "timelineEntryEventModel:removeForRelog": {
    message: "Couldn't take the deleted dose's events off it",
    statusCode: 500,
  },
  "entryEventService:invalid": {
    message: "The link to the event is invalid",
    statusCode: 400,
  },
  "entryEventService:entryNotFound": {
    message: "That entry is gone. It may have been deleted.",
    statusCode: 404,
  },
  "entryEventService:eventNotFound": {
    message: "That event is gone. It may have been deleted.",
    statusCode: 404,
  },
  "entryEventService:wrongKind": {
    message: "Only vitals, doses, symptoms, notes, lab results and paperwork can be linked to an event",
    statusCode: 400,
  },
  "entryEventService:immutable": {
    message: "A link's entry and event must be in its care group",
    statusCode: 400,
  },
  "entryMedicationService:invalid": {
    message: "The link to the medication is invalid",
    statusCode: 400,
  },
  "entryMedicationService:entryNotFound": {
    message: "That entry is gone. It may have been deleted.",
    statusCode: 404,
  },
  "entryMedicationService:medicationNotFound": {
    message: "That medication is gone. It may have been deleted.",
    statusCode: 404,
  },
  "entryMedicationService:wrongKind": {
    message: "Only paperwork can be linked to a medication",
    statusCode: 400,
  },
  "entryMedicationService:immutable": {
    message: "A link's entry and medication must be in its care group",
    statusCode: 400,
  },
  "timelineEntryModel:badCursor": {
    message: "Invalid page cursor",
    statusCode: 400,
  },
  "timelineEntryModel:list": {
    message: "Failed to list timeline entries",
  },
  "timelineEntryModel:latestReadings": {
    message: "Failed to load the latest vitals",
  },
  "timelineEntryModel:remove": {
    message: "Failed to delete the timeline entry",
  },
  "timelineEntryModel:mayChange": {
    message: "Failed to check access to the timeline entry",
  },
  "timelineEntryModel:restore": {
    message: "Failed to restore the timeline entry",
  },
  "timelineEntryModel:lock": {
    message: "Failed to lock the timeline entry",
  },
} as const;
