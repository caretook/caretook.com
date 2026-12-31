import { auth } from "@caretook/data/i18n";
import { useContext, useState } from "react";
import { Link } from "react-router";
import { LINK } from "~/components/ui/plain";
import { accountUrls } from "~/lib/auth/accountUrls";
import { AskToJoin } from "~/lib/auth/askToJoin";
import { RichText } from "~/lib/i18n/RichText";
import { useText } from "~/lib/i18n/useText";

/**
 * In the app, where sign-in has no site header: the ways in for someone with no account yet, by the
 * website's words. Ask to join opens the form the root passes in (`AskToJoin`) here; an access code has its
 * own page (`/join`). The dialog is there, closed, from the start, as on the site: the form's time on
 * the page counts from then.
 */
export function WaysIn() {
  const t = useText(auth);
  const dialog = useContext(AskToJoin);
  const [asking, setAsking] = useState(false);
  return (
    <>
      {/* The pair keeps clear of the help link under it, which lets nobody in. */}
      <div className="mb-6 border-t border-base-300 pt-3 text-center text-sm" data-ways-in="">
        {dialog && (
          <p>
            <RichText
              of={auth}
              k="signIn.inviteOnly"
              parts={{
                ask: (
                  <button
                    type="button"
                    className={`${LINK} relative after:absolute after:-inset-x-2 after:-inset-y-3`}
                    aria-haspopup="dialog"
                    onClick={(event) => {
                      // An iPhone gives a pressed button no focus, so closing the dialog couldn't return it.
                      event.currentTarget.focus({ preventScroll: true });
                      setAsking(true);
                    }}
                  />
                ),
              }}
            />
          </p>
        )}
        <Link to={accountUrls.enterCode()} className={`${LINK} mt-2 inline-flex min-h-11 items-center`}>
          {t("signIn.haveCode")}
        </Link>
      </div>
      {dialog?.({ openedHere: asking, onClosed: () => setAsking(false) })}
    </>
  );
}
