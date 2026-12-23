import { formString } from "~/lib/core/form";

/** The saved person an invite or a link is made for, in its form; none from the Members page. */
export const CONTACT_FIELD = "contactId";

/** The form's saved person, as the API takes it. */
export const contactIn = (form: FormData) => {
  const contactId = formString(form, CONTACT_FIELD);
  return contactId ? { contactId } : {};
};
