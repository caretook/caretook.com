import { LINKED_TO_MEMBER_MESSAGE, ON_EMERGENCY_LIST_MESSAGE } from "../db/schema/providers/provider";

export const PROVIDERS_ERRORS = {
  "providerService:invalid": {
    message: "The contact is invalid",
    statusCode: 400,
  },
  "providerService:notFound": {
    message: "Contact not found",
    statusCode: 404,
  },
  "providerService:immutable": {
    message: "A contact's group can't change",
    statusCode: 400,
  },
  "providerService:practiceInUse": {
    message: "People are linked to this place. Move them to another place first.",
    statusCode: 400,
  },
  "providerService:practiceHasProviders": {
    message: "People are linked to this place. Move them to another place, or delete them, first.",
    statusCode: 409,
  },
  "providerService:linkedToMember": {
    message: LINKED_TO_MEMBER_MESSAGE,
    statusCode: 409,
  },
  "providerService:onEmergencyList": {
    message: ON_EMERGENCY_LIST_MESSAGE,
    statusCode: 409,
  },
  "providerService:notMembersContact": {
    message: "They aren't a member of this group anymore",
    statusCode: 409,
  },
  "contactMemberService:invalid": {
    message: "Check the form and try again",
    statusCode: 400,
  },
  "contactMemberService:notFound": {
    message: "Care group not found",
    statusCode: 404,
  },
  "contactMemberService:notAllowed": {
    message: "Only owners and admins can merge a contact with a member",
    statusCode: 403,
  },
  "contactMemberService:contactNotFound": {
    message: "That contact is gone. It may have been deleted.",
    statusCode: 404,
  },
  "contactMemberService:notMember": {
    message: "They aren't a member of this group anymore",
    statusCode: 404,
  },
  "contactMemberService:notPerson": {
    message: "Only a person can be merged with a member",
    statusCode: 400,
  },
  "contactMemberService:notInvitable": {
    message: "A place can't be invited",
    statusCode: 400,
  },
  "contactMemberService:alreadyMember": {
    message: "They're already a member of this group",
    statusCode: 409,
  },
  "contactMemberService:taken": {
    message: "That contact is already merged with another member",
    statusCode: 409,
  },
  "entryProviderService:invalid": {
    message: "The contact link is invalid",
    statusCode: 400,
  },
  "entryProviderService:entryNotFound": {
    message: "That entry is gone. It may have been deleted.",
    statusCode: 404,
  },
  "entryProviderService:providerNotFound": {
    message: "That contact is gone. They may have been deleted.",
    statusCode: 404,
  },
  "entryProviderService:wrongKind": {
    message: "Only notes and events can be linked to contacts",
    statusCode: 400,
  },
  "entryProviderService:immutable": {
    message: "A link's entry and contact must be in its care group",
    statusCode: 400,
  },
  "providerPlaceService:invalid": {
    message: "The link to a place is invalid",
    statusCode: 400,
  },
  "providerPlaceService:providerNotFound": {
    message: "That contact is gone. They may have been deleted.",
    statusCode: 404,
  },
  "providerPlaceService:immutable": {
    message: "A link's contact and place must be in its care group",
    statusCode: 400,
  },
  "providerPlaceService:badPlace": {
    message: "Choose a place in this care group that they can work at",
    statusCode: 400,
  },
  "providerModel:remove": {
    message: "Failed to delete the contact",
  },
  "providerModel:restore": {
    message: "Failed to restore the contact",
  },
  "providerModel:listNaming": {
    message: "Failed to read the saved contacts",
  },
  "providerModel:lock": {
    message: "Failed to lock the contact",
  },
  "providerModel:bringBack": {
    message: "Failed to bring the contact back",
  },
} as const;
