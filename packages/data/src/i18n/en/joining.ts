import { defineNamespace } from "../namespace";

// The signed-out account pages: joining, invitations, passwords.
export const joining = defineNamespace("joining", {
  // What the forms here share.
  form: {
    email: "Email",
    name: "Your name",
    password: "Password",
    passwordAgain: "Password again",
    passwordHelp: "At least {{min}} characters.",
    checkForm: "Check the form and try again.",
    goHome: "Go to Caretook",
    continueHome: "Continue to Caretook",
    signIn: "Sign in",
    tryAgain: "Try again",
    sending: "Sending…",
    backToSignIn: "Back to sign in",
    contactNote:
      "Everyone in the group sees your name, and the contact details on your account that you choose to show it. The group can also enter a phone number, email and address for you, for this group only.",
    haveAccount: "Already have a Caretook account? <signIn>Sign in</signIn>",
  },
  invite: {
    title: "Invitation · Caretook",
    heading: "Invitation",
    headingNamed: "Join {{name}}'s care group",
    headingUnnamed: "Join a care group",
    wrongAccountHeading: "This invitation is for another email address",
    wrongAccount:
      "You're signed in as <strong>{{email}}</strong>, but the invitation was sent to a different address. Sign out, then sign in or create an account with the address it was sent to.",
    signOut: "Sign out",
    signingOut: "Signing out…",
    declinedHeading: "Invitation declined",
    declined: "You declined the invitation. The person who sent it will see that.",
    decline: "Decline invitation",
    accountReady: "Your account is ready. Sign in to go on.",
    help: "More about joining on our help site",
    someone: "Someone",
    invitedBy: "{{inviter}} invited you to join as {{role}}.",
    // The role in "invited you to join as …", with its article. An unknown role shows as it is.
    roleAs: {
      owner: "an owner",
      admin: "an admin",
      caretaker: "a caretaker",
      viewer: "a viewer",
      easy_helper: "an Easy helper",
      easy_viewer: "an Easy viewer",
    },
    // What a role lets the new member do. An unknown role reads as an admin's.
    roleMeaning: {
      owner: "You'll be able to read and add to everything the group shares, and manage its members.",
      admin: "You'll be able to read and add to everything the group shares, and manage its members.",
      caretaker: "You'll be able to read and add to everything the group shares.",
      viewer: "You'll be able to read everything the group shares, but not add to it.",
      easy_helper: "You'll see the group in a simpler view, where you can log care and tick your own todos.",
      easy_viewer:
        "You'll see the group in a simpler view, where you can read along and tick your own todos.",
    },
    closed: {
      notFound: {
        title: "This invitation isn't valid",
        message:
          "The link may be incomplete, or a newer invitation replaced it. Ask the person who invited you to send it again.",
      },
      expired: {
        title: "This invitation has expired",
        message: "Invitations work for {{days}} days. Ask the person who invited you to send a new one.",
        linkMessage: "This link has expired. Ask the person who shared it for a new one.",
      },
      revoked: {
        title: "This invitation was withdrawn",
        message: "The person who sent it withdrew it. Ask them if you think that's a mistake.",
      },
      usedUp: {
        title: "This invitation has been used up",
        message: "Ask the person who invited you for a new one.",
      },
      accepted: {
        title: "This invitation was already accepted",
        message: "If it was you, sign in to see the care group.",
      },
      declined: {
        title: "This invitation was declined",
        message:
          "You can undo this until the invitation expires. After that, ask the person who invited you to send a new one.",
      },
      unavailable: {
        title: "Not available right now",
        message: "Joining with an invitation isn't available right now. Try again later.",
      },
    },
    linkEmailHelp: "We'll email you a link to confirm it.",
    addressHelp: "The invitation is for this address.",
    createAccount: "Create account",
    creatingAccount: "Creating your account…",
    signedInAs: "You're signed in as {{email}}.",
    attested: "The person who invited you confirmed: “{{text}}”",
    approvalNote:
      "An owner or admin of the group approves each request. Until then you won't see anything in it.",
    tickToAgree: "Tick the box to agree first.",
    ask: "Ask to join",
    asking: "Asking…",
    join: "Join the care group",
    joining: "Joining…",
  },
  join: {
    code: {
      heading: "Have an access code?",
      intro: "Type the code you were given to start a care group.",
      label: "Access code",
    },
    title: "Start a care group · Caretook",
    heading: "Start a care group",
    recipientHeading: "Who do you care for?",
    accountIntro: "First, your Caretook account. You'll be the care group's owner.",
    continue: "Continue",
    back: "Back",
    create: "Create care group",
    creating: "Creating…",
    haveAccountHeading: "You already have an account",
    haveAccount:
      "You're signed in as <strong>{{email}}</strong>. You don't need a code to start another care group.",
    newGroup: "New care group",
    closed: {
      notFound: {
        title: "This code isn't valid",
        message: "Check the code and try again, or ask whoever gave it to you for a new one.",
      },
      expired: {
        title: "This code has expired",
        message: "Ask whoever gave it to you for a new one.",
      },
      revoked: {
        title: "This code no longer works",
        message: "It was withdrawn. Ask whoever gave it to you for a new one.",
      },
      usedUp: {
        title: "This code has been used up",
        message: "It's been used as many times as it allows. Ask whoever gave it to you for a new one.",
      },
      unavailable: {
        title: "Not available right now",
        message: "Starting a care group with a code isn't available right now. Try again later.",
      },
    },
  },
  reset: {
    title: "Reset your password · Caretook",
    heading: "Reset your password",
    changedHeading: "Password changed",
    chooseHeading: "Choose a new password",
    newPassword: "New password",
    newPasswordHelp: "At least {{min}} characters. A few words you'll remember work well.",
    again: "Type it again",
    saving: "Saving…",
    save: "Save new password",
    ask: "Enter your email and we'll send you a link to choose a new password.",
    // For everyone: the page can't say whether an address has a passkey.
    passkey:
      "If your account has a passkey, a new password alone won't sign you in. Use your passkey, or an emailed link or code.",
    send: "Email me a link",
    sendAnother: "Send another link",
    inTheApp: "Using the Caretook app? Open it and sign in there.",
  },
  link: {
    title: "Sign in · Caretook",
    heading: "Sign in to Caretook",
    tap: "Tap Continue to use your link.",
    continue: "Continue",
    signOutFirst: "To use this link for another account, sign out first.",
  },
  verify: {
    title: "Confirm your email · Caretook",
    confirmedHeading: "Email confirmed",
    confirmedSignedIn: "Your email address is confirmed. <signedIn>You're signed in.</signedIn>",
    confirmedSignedOut: "Your email address is confirmed. Sign in to continue.",
    heading: "Confirm your email",
    pending:
      "Before you can use Caretook, confirm your email address. We've sent a link to <strong>{{email}}</strong>: open it on this device. If it doesn't come, check your spam folder.",
    pendingNoEmail:
      "Before you can use Caretook, confirm your email address. We've sent a link to your email: open it on this device. If it doesn't come, check your spam folder.",
    sendNew: "Send a new link",
    changeApprovedHeading: "Change approved",
    changedHeading: "Email changed",
    changeHeading: "Change your email",
    accountSettings: "Account settings",
  },
});
