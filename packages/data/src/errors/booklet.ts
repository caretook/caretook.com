// The booklet: the saved records of printed sheets, and what the Timeline sheet shows.
export const BOOKLET_ERRORS = {
  "printedSheetService:invalid": {
    message: "The printed sheet's record is invalid",
    statusCode: 400,
  },
  "printedSheetService:codeTaken": {
    message: "The group already has a printed sheet with that code",
    statusCode: 409,
  },
  "printedSheetService:immutable": {
    message: "A printed sheet's record can't change",
    statusCode: 400,
  },
  "sheetChoiceService:invalid": {
    message: "What the Timeline sheet shows is invalid",
    statusCode: 400,
  },
  "sheetChoiceService:notFound": {
    message: "Group not found",
    statusCode: 404,
  },
} as const;
