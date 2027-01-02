import { defineNamespace } from "../namespace";

// Signing in and the signed-out account pages.
export const auth = defineNamespace("auth", {
  signIn: {
    title: "Sign in · Caretook",
    heading: "Sign in to Caretook",
    password: "Password",
    email: "Email",
    submit: "Sign in",
    submitting: "Signing in…",
    forgot: "Forgot password?",
    continue: "Continue",
    passkey: "Sign in with a passkey",
    signingInAs: "Signing in as {{email}}",
    otherEmail: "Use another email",
    usePassword: "Use your password instead",
    sendEmail: "Email me a sign-in link",
    passkeyStep: "This page needs a passkey sign-in. Sign in with your passkey to go on.",
    backToApp: "Back to Caretook",
    sending: "Sending…",
    code: "Code",
    resend: "Send a new link and code",
    inviteOnly: "Caretook is invitation-only for now. No account yet? <ask>Ask to join</ask>.",
    haveCode: "Have an access code?",
    help: "More about sign-in trouble on our help site",
  },
  appBrand: {
    account: "This is a Caretook account. It works in Caretook too.",
  },
  // An app's terms, asked once per version before signing in to it with a Caretook account.
  appContinue: {
    title: "Continue",
    heading: "Continue to {{app}}",
    intro: "Before you sign in, read and accept {{app}}’s terms.",
    terms: "Terms of use",
    privacy: "Privacy policy",
    accept: "I accept {{app}}’s terms of use and privacy policy.",
    continue: "Continue",
    continuing: "Continuing…",
    notTicked: "Tick the box to accept first.",
    otherUser:
      "You’re signed in with another account now, so nothing was accepted. Check the terms and try again.",
    invalidTitle: "This sign-in can’t continue",
    invalid: "The link has expired, or the app isn’t available. Start signing in again from the app.",
  },
  // The page an app's email invite opens: make a Caretook account in the app's name, or go on with one.
  appInvite: {
    title: "Invitation",
    heading: "Make your account for {{app}}",
    invitedBy: "{{sender}} invited you to {{app}}.",
    invited: "You’re invited to {{app}}.",
    // An invite to a care group, which the group's owner or admin sent from the app.
    invitedToGroupBy: "{{sender}} invited you to the care group {{group}} in {{app}}.",
    invitedToGroup: "You’re invited to the care group {{group}} in {{app}}.",
    // An admin invite: the person agrees to what the group shares (consents.join) before joining.
    opensCaretook:
      "You’re invited as an admin, so this also opens the group in Caretook, where you’ll see the care recipient’s health information and can manage the group.",
    // An admin invite to someone already in the group in Caretook at a lower role: refused.
    alreadyInGroup:
      "You’re already in this care group in Caretook. Your role there is changed in Caretook: ask one of its owners.",
    addressHelp:
      "The invite was sent to this address. You’re making a Caretook account: it signs you in to {{app}}.",
    createAccount: "Create account",
    creatingAccount: "Creating account…",
    accountExists:
      "This address already has a Caretook account. Sign in to it, then continue to {{app}} from here.",
    accountReadyHeading: "Your account is ready",
    accountReady: "Sign in to go on to {{app}}.",
    signedInAs: "You’re signed in as {{email}}.",
    going: "Going to {{app}}…",
    goToApp: "Go to {{app}}",
    wrongAccountHeading: "This invite is for another email address",
    wrongAccount:
      "You’re signed in as <strong>{{email}}</strong>, but the invite was sent to a different address. Sign out, then sign in or make an account with the address it was sent to.",
    closed: {
      notFound: {
        title: "This invite isn’t valid",
        message:
          "The link may be incomplete, or a newer invite replaced it. Ask whoever invited you to send it again.",
      },
      expired: {
        title: "This invite has expired",
        message: "Invites work for {{days}} days. Ask whoever invited you to send a new one.",
      },
      revoked: {
        title: "This invite was cancelled",
        message: "Whoever sent it cancelled it. Ask them if you think that’s a mistake.",
      },
      accepted: {
        title: "This invite has been used",
        message: "An account was already made with it. Open the app and sign in.",
      },
      unavailable: {
        title: "This invite can’t be used right now",
        message: "Making an account this way isn’t available at the moment. Try again later.",
      },
    },
  },
  // The page an app's admins invite people from, in the app's name, with the app's invites.
  appInvites: {
    title: "Invites",
    heading: "Invite people to {{app}}",
    intro: "They get an email to make a Caretook account for {{app}}. The link works for {{days}} days.",
    send: "Send invite",
    sending: "Sending…",
    sent: "Invite sent to {{email}}.",
    listTitle: "Invites sent",
    empty: "No invites yet.",
    sentBy: "Sent {{date}} by {{name}}",
    sentOn: "Sent {{date}}",
    state: {
      usable: "Waiting, expires {{date}}",
      expired: "Expired {{date}}",
      accepted: "Accepted {{date}}",
      revoked: "Cancelled {{date}}",
      declined: "Declined {{date}}",
    },
    resend: "Resend",
    resendLabel: "Resend the invite to {{email}}",
    resent: "Sent again with a new link.",
    cancel: "Cancel",
    cancelLabel: "Cancel the invite to {{email}}",
    cancelling: "Cancelling…",
    cancelConfirm: "Cancel the invite to {{email}}?",
    cancelConfirmMessage: "Its link stops working at once.",
    cancelInvite: "Cancel invite",
    keep: "Keep it",
    newer: "Newer",
    older: "Older",
  },
  // The page that turns an app on or off for the care groups a person owns or administers.
  appGroups: {
    title: "Groups",
    heading: "Your groups in {{app}}",
    shows:
      "Turning {{app}} on for a group lets it see the group’s name, the name of the person cared for, and the group’s people. Nothing else from the group reaches it.",
    none: "You don’t own or manage a care group yet.",
    done: "Done",
    refused: {
      twoFactor: "Turn on two-factor sign-in in your <settings>account settings</settings> first.",
      notFound: "This group isn’t one you own or manage.",
      otherUser: "You’re signed in with another account now, so nothing changed. Reload the page.",
      invalid: "That didn’t work. Reload the page and try again.",
    },
  },
  // The phone app's first page: asking the phone for an age group, and the stop under 13.
  ageCheck: {
    title: "Your age group",
    why: "Some states require us to ask your phone for it.",
    stopTitle: "You must be 13 or older to use Caretook",
    stopWhy: "Your phone says this account is for someone under 13.",
    haveAccount: "Have a Caretook account?",
    deleteIt: "See how to delete it and its data.",
    ageWrong: "Is the age wrong? Correct it in your phone's settings, then try again.",
  },
  // After a sign-in without a passkey, on a device that can make one (B-3117).
  passkeyOffer: {
    title: "Set up a passkey · Caretook",
    heading: "Sign in faster next time",
    intro:
      "Set up a passkey on this device to sign in with Face ID, Touch ID or your screen lock: no password, no emailed link.",
    setUp: "Set up passkey",
    settingUp: "Setting up…",
    notNow: "Not now",
    cancelled: "No passkey was set up. Try again, or choose Not now.",
    // Before setting one up, with two-factor off (Account settings says it too).
    stopsPassword:
      "Once you have a passkey, your password alone stops signing you in. Your passkey or an emailed link or code will.",
    // Instead of it, for Caretook staff whom nothing but a passkey will sign in.
    onlyPasskey:
      "Once you have a passkey, only a passkey signs you in. Add one on a second device too, in case you lose the first.",
    // An account that has a passkey is asked to use it instead.
    askTitle: "Use your passkey · Caretook",
    askHeading: "Use your passkey",
    ask: "This account has a passkey. Sign in with it now, with Face ID, Touch ID or your screen lock.",
    askCancelled: "No passkey was used. Try again, or choose Not now.",
  },
  // The passkey handback page (web only): the app's passkey sign-in, in the phone's browser.
  nativePasskey: {
    title: "Sign in to the app · Caretook",
    heading: "Sign in to the Caretook app",
    intro: "Sign in with your passkey here, then you’ll go back to the app.",
    signIn: "Sign in with a passkey",
    signingIn: "Signing in…",
    back: "Back to the Caretook app",
    done: "You’re signed in. If the app didn’t open, tap Back to the Caretook app.",
    noChallenge:
      "This page only works from the Caretook app. Open the app and choose Sign in with a passkey.",
    goBack: "Go back to the Caretook app and try again.",
    refused: "That passkey sign-in didn’t finish. Try again, or continue with your email.",
  },
  // Caretook's terms, asked once of an account made through an app, before anything else in Caretook.
  agree: {
    title: "Caretook’s terms · Caretook",
    heading: "Caretook’s terms",
    intro: "Your account was made through another app. Before you use Caretook, read and agree to its terms.",
    continue: "Continue",
    continuing: "Continuing…",
    signOut: "Sign out",
    signingOut: "Signing out…",
  },
  twoFactor: {
    ask: "Your account asks for a second step. Type the 6-digit code from your authenticator app.",
    askBackup: "Type one of the backup codes you saved when you turned on two-factor sign-in.",
    code: "Authenticator code",
    backupCode: "Backup code",
    useApp: "Use the authenticator app",
    useBackup: "Use a backup code",
    startOver: "Start over",
  },
  // Every message about an address is the same whether or not it has an account.
  messages: {
    wrongPassword: "That email and password don't match an account.",
    // Under it, for every address: the one place someone whose passkey turned their password off learns why.
    wrongPasswordHint:
      "If you set up a passkey, your password alone won't sign you in. Use your passkey, or an emailed link or code.",
    // The same, on a device that can't use a passkey.
    wrongPasswordHintEmailOnly:
      "If you set up a passkey, your password alone won't sign you in. Use an emailed link or code.",
    signInSent:
      "Check your email. If {{email}} has a Caretook account, we've sent it a sign-in link and a 6-digit code. Tap the link, or type the code here. Both work for 5 minutes. If it doesn't come, check your spam folder.",
    wrongCode: "That code didn't work. Check it, or send a new one.",
    twoFactorWrongCode: "That code didn't work. Type the code your authenticator app shows now.",
    backupCodeWrong: "That backup code didn't work. Check it, or use one you haven't used before.",
    twoFactorExpired: "That sign-in took more than 10 minutes. Sign in again.",
    twoFactorTooManyTries: "Too many wrong codes. Sign in again to try again.",
    linkExpired: "That sign-in link has expired or was already used. Send yourself a new one.",
    resetSent:
      "Check your email. If {{email}} has a Caretook account, we've sent it a link to choose a new password. It works once, for an hour. If it doesn't come, check your spam folder.",
    resetExpired: "This link has expired or was already used. Ask for a new one.",
    passwordChanged: "Your password is changed, and you're signed out everywhere else.",
    passwordsDiffer: "The two passwords don't match.",
    passwordTooShort: "Use at least 12 characters.",
    passwordBreached: "This password has appeared in a data breach. Choose a different one.",
    verifySent:
      "If {{email}} still needs confirming, we've sent it a new link. It works for an hour. If it doesn't come, check your spam folder.",
    verifyExpired: "This link has expired or was already used. Send yourself a new one.",
    emailChangeApproved:
      "You've approved the change. We've sent a link to your new address: open it to finish. It works for an hour. If it doesn't come, check your spam folder.",
    emailChanged: "Your email is changed. It's now {{email}}.",
    emailChangeExpired:
      "This link has expired or was already used. You can start the change again in your account settings.",
    twoFactorLocked: "Too many wrong codes. Wait 15 minutes, then try again.",
    tooManyTries: "Too many tries. Wait a minute, then try again.",
    sessionRateLimited: "Too many attempts. Try again in a moment.",
    offlineTooLong: "You've been offline for 3 days. Sign in to keep going.",
    offline: "Couldn't reach Caretook. Check your connection and try again.",
    unwipedBrowser:
      "You can't sign in here yet. The last account's information couldn't be cleared from this browser. Close any other Caretook tabs and try again. If that doesn't help, free up some space on this device. If it still doesn't, clear this site's data in your browser's settings. What's saved in your account is safe.",
    unwipedApp:
      "You can't sign in here yet. The last account's information couldn't be cleared from this phone. Free up some space and try again. If that doesn't help, delete Caretook and install it again. What's saved in your account is safe.",
    failed: "Something went wrong. Try again.",
    passkeyCancelled: "No passkey was used. Try again, or continue with your email.",
    passkeyUnsupported: "This browser can't use passkeys. Continue with your email.",
    passkeyFailed: "That passkey didn't work. It may have been removed. Continue with your email.",
  },
});
