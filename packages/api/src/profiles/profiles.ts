import {
  careRecipientDetailsService,
  careRecipientDetailsUpdateZSchema,
  careRecipientHomeService,
  careRecipientHomeZSchema,
  emergencyContactService,
  emergencyOrderZSchema,
  contactMemberService,
  contactNoticeAnswerZSchema,
  memberDetailsZSchema,
  memberSharingService,
  outsideContactsZSchema,
  sharedFieldsZSchema,
  userContactService,
  userContactUpdateZSchema,
} from "@caretook/data";
import { hasContactDetails } from "@caretook/data/domain";
import { z } from "zod";
import { unwrap } from "../errors";
import { authedProcedure } from "../procedures";

// Profiles: the recipient's sensitive details, the emergency list, and each
// member's own contact details and the group's for them. Every
// write is online; devices read what syncs to them. A non-member gets a 404,
// the wrong role a 403. Nothing here returns a sign-in email.

const id = z.uuid();

/** The recipient's details as the API returns them: no audit fields. */
const toDetails = (details: {
  groupId: string;
  recipientId: string;
  phones: { label: string; number: string }[];
  email: string | null;
  insurance: unknown[];
  outsideContacts: unknown[];
}) => ({
  groupId: details.groupId,
  recipientId: details.recipientId,
  phones: details.phones,
  email: details.email,
  insurance: details.insurance,
  outsideContacts: details.outsideContacts,
});

const groupInput = z.object({ groupId: id });

export const profileCareGroup = {
  /** The recipient's phones, email, insurance and outside contacts (owners, admins, caretakers). */
  recipientDetails: authedProcedure.input(groupInput).handler(async ({ context, input }) => {
    return toDetails(unwrap(await careRecipientDetailsService.get(context, input.groupId)));
  }),

  /** Save the recipient's phones, email or insurance. Fields left out keep their value. */
  updateRecipientDetails: authedProcedure
    .input(careRecipientDetailsUpdateZSchema.extend({ groupId: id }))
    .handler(async ({ context, input }) => {
      const { groupId, ...data } = input;
      unwrap(await careRecipientDetailsService.update(context, groupId, data));
      return toDetails(unwrap(await careRecipientDetailsService.get(context, groupId)));
    }),

  /** Save where the recipient lives: City, State, street, ZIP and the time zone. Fields left out keep their value. */
  saveRecipientHome: authedProcedure
    .input(careRecipientHomeZSchema.extend({ groupId: id }))
    .handler(async ({ context, input }) => {
      const { groupId, ...data } = input;
      return unwrap(await careRecipientHomeService.saveHome(context, groupId, data));
    }),

  /** Replace the outside emergency contacts (owners and admins). */
  updateOutsideContacts: authedProcedure
    .input(z.object({ groupId: id, contacts: outsideContactsZSchema }))
    .handler(async ({ context, input }) => {
      unwrap(await careRecipientDetailsService.updateOutsideContacts(context, input.groupId, input.contacts));
      return toDetails(unwrap(await careRecipientDetailsService.get(context, input.groupId)));
    }),

  /** Set the whole emergency list in order (owners and admins). Members must share a phone. */
  setEmergencyContacts: authedProcedure
    .input(z.object({ groupId: id, contacts: emergencyOrderZSchema }))
    .handler(async ({ context, input }) =>
      unwrap(await emergencyContactService.setOrder(context, input.groupId, input.contacts)),
    ),

  /** Mark one member as the primary contact, or none (owners and admins). */
  setPrimaryContact: authedProcedure
    .input(z.object({ groupId: id, userId: id.nullable() }))
    .handler(async ({ context, input }) =>
      unwrap(await emergencyContactService.setPrimary(context, input.groupId, input.userId)),
    ),

  /** Merge a saved person with a member they are (owners and admins). Nothing given to either moves. */
  linkContact: authedProcedure
    .input(z.object({ groupId: id, contactId: id, userId: id }))
    .handler(async ({ context, input }) => {
      unwrap(await contactMemberService.link(context, input));
      return { contactId: input.contactId, userId: input.userId };
    }),

  /** Separate a saved person from the member they were merged with (owners and admins); the Undo of merging too. */
  unlinkContact: authedProcedure
    .input(z.object({ groupId: id, contactId: id }))
    .handler(async ({ context, input }) => {
      unwrap(await contactMemberService.unlink(context, input));
      return { contactId: input.contactId };
    }),

  /** A member's relationship and contact details for this group: theirs to change, an owner's or admin's, and a caretaker's for whoever isn't one. */
  updateMemberDetails: authedProcedure
    .input(memberDetailsZSchema.extend({ groupId: id, userId: id }))
    .handler(async ({ context, input }) => {
      const { groupId, userId, ...data } = input;
      return unwrap(await memberSharingService.updateDetails(context, groupId, userId, data));
    }),

  /** Which of the caller's own account details this group sees: the whole choice, theirs alone. */
  setSharedDetails: authedProcedure
    .input(z.object({ groupId: id, fields: sharedFieldsZSchema }))
    .handler(async ({ context, input }) =>
      unwrap(await memberSharingService.setSharedFields(context, input.groupId, input.fields)),
    ),
};

export const profileMe = {
  /** The caller's own contact details (phones, contact email, address); `agreed`, for an older app: whether any group sees some. */
  contact: authedProcedure.handler(async ({ context }) => unwrap(await userContactService.get(context))),

  /**
   * Save the caller's contact details, and say whether they hold anything now
   * (as `me.get` does). Nothing new is shown to a group: `careGroup.setSharedDetails` does that.
   */
  updateContact: authedProcedure.input(userContactUpdateZSchema).handler(async ({ context, input }) => {
    const contact = unwrap(await userContactService.update(context, input));
    return { ...contact, hasContactDetails: hasContactDetails(contact) };
  }),

  /** The details someone else set for the caller in this group that differ from their account's: theirs alone. */
  contactNotices: authedProcedure
    .input(groupInput)
    .handler(async ({ context, input }) =>
      unwrap(await memberSharingService.contactNotices(context, input.groupId)),
    ),

  /** Answer one of them: the account's value here, the group's on the account, or neither. */
  answerContactNotice: authedProcedure
    .input(contactNoticeAnswerZSchema.extend({ groupId: id }))
    .handler(async ({ context, input }) => {
      const { groupId, ...answer } = input;
      return unwrap(await memberSharingService.answerContactNotice(context, groupId, answer));
    }),
};
