import { MAX_FILE_SIZE_TEXT } from "../domain/documents/fileLimit";

export const DOCUMENTS_ERRORS = {
  "documentService:invalid": {
    message: "Check the document and try again",
    statusCode: 400,
  },
  "documentService:notFound": {
    message: "Document not found",
    statusCode: 404,
  },
  "documentService:notAllowed": {
    message: "Only owners, admins and caretakers can add or remove documents",
    statusCode: 403,
  },
  "documentService:notAdder": {
    message: "Only the member who added this document can finish adding it",
    statusCode: 403,
  },
  "documentService:notYours": {
    message: "Only the member who removed this document can bring it back",
    statusCode: 403,
  },
  "documentService:exists": {
    message: "This document was already added",
    statusCode: 409,
  },
  "documentService:storageUnavailable": {
    message: "File storage isn't set up yet",
    statusCode: 409,
  },
  "documentService:tooLarge": {
    message: `This file is over ${MAX_FILE_SIZE_TEXT}`,
    statusCode: 400,
  },
  "documentService:notAllowedType": {
    message: "Only photos (JPEG, PNG, WebP) and PDFs can be added",
    statusCode: 400,
  },
  "documentService:notImage": {
    message: "Only a photo can be marked disturbing",
    statusCode: 400,
  },
  "documentService:audienceNotAllowed": {
    message: "You can't choose that audience for this file",
    statusCode: 403,
  },
  "documentService:groupFull": {
    message: "This care group's storage is full. Remove a document to make room.",
    statusCode: 409,
  },
  "documentService:personFull": {
    message: "You've used all your storage. Remove a document you added to make room.",
    statusCode: 409,
  },
  "documentService:textFull": {
    message: "Search is full: the words just read weren't kept.",
    statusCode: 409,
  },
  "documentService:sizeMismatch": {
    message: "The upload didn't finish. Try adding the document again.",
    statusCode: 409,
  },
  "documentService:keyUnavailable": {
    message: "The care group's file key couldn't be opened",
    statusCode: 500,
  },
  "recipientDocumentModel:remove": {
    message: "Failed to delete the document",
  },
} as const;
