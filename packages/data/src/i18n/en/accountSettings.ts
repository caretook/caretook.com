import { defineNamespace } from "../namespace";

// Account settings: the account page's cards, and the words its saves and refusals say.
export const accountSettings = defineNamespace("accountSettings", {
  saveUnreached: "Couldn't save that. Check your connection and try again.",
  signOut: "Sign out",
  seenByGroups: "Everyone in your care groups sees this.",
  avatar: {
    title: "Avatar",
    color: "Color",
    // Under the colors, while none is chosen.
    groupColor: "Each care group gives you a color until you pick one.",
    icon: "Icon",
    default: "Default",
    colors: {
      coral: "Coral",
      ochre: "Ochre",
      moss: "Moss",
      fern: "Fern",
      jade: "Jade",
      sky: "Sky",
      blue: "Blue",
      violet: "Violet",
      orchid: "Orchid",
      rose: "Rose",
    },
    icons: {
      flower: "Flower",
      leaf: "Leaf",
      tree: "Tree",
      sun: "Sun",
      moon: "Moon",
      star: "Star",
      cloud: "Cloud",
      mountain: "Mountain",
      bird: "Bird",
      cat: "Cat",
      dog: "Dog",
      fish: "Fish",
      coffee: "Coffee",
      music: "Music",
      anchor: "Anchor",
      feather: "Feather",
    },
  },
  name: {
    title: "Name",
    label: "Your name",
    required: "Enter your name.",
  },
  email: {
    title: "Email",
    current: "Current email",
    new: "New email",
    asked:
      "Check the inbox of your current email for a link to approve the change. We'll then send one to the new address to finish. If it doesn't come, check your spam folder.",
    same: "That's already your email.",
    required: "Enter your new email address.",
  },
  password: {
    // With a passkey on the account; the second sentence with two-factor on too.
    withPasskey: "You have a passkey, so your password alone doesn't sign you in.",
    withCode: "It works with your two-factor code.",
    title: "Password",
    current: "Current password",
    new: "New password",
    help: "At least {{min}} characters. Your other devices and connected assistants are signed out.",
    changed: "Your password is changed. Your other devices and connected assistants are signed out.",
    wrongCurrent: "That's not your current password.",
    none: "Your account has no password yet. Set one with a reset link.",
    currentRequired: "Enter your current password.",
    forgot: "Don't know your password? <reset>Reset it by email</reset>",
  },
  export: {
    title: "Download my data",
    about:
      "A file with your account and everything you can see in your care groups. It holds private health information, so keep it somewhere safe.",
    download: "Download",
    preparing: "Preparing…",
    offline: "Needs a connection to download your data.",
    done: "Your file is downloaded.",
    failed: "Couldn't download your data. Check your connection and try again.",
    group: {
      title: "Download this care group's data",
      about:
        "A file with everything you can see in this care group. Photos and documents are listed, not included. It holds private health information, so keep it somewhere safe.",
    },
  },
  legal: {
    title: "Legal",
    // Word for word as RxNorm's terms of service ask (nlm.nih.gov, read 2026-12-31): never reword it.
    medicineNames:
      "This product uses publicly available data courtesy of the U.S. National Library of Medicine (NLM), National Institutes of Health, Department of Health and Human Services; NLM is not responsible for the product and does not endorse or recommend this or any other product.",
    // The same terms: say so where the data may not be NLM's latest.
    listsAge:
      "Supplement names come from the National Institutes of Health's Dietary Supplement Label Database. Our copies of these lists may not be the latest.",
  },
  passkeys: {
    title: "Passkeys",
    intro:
      "Sign in with Face ID, Touch ID or your device's screen lock, with no password or emailed link. A passkey counts as two-factor.",
    none: "No passkeys yet.",
    staffNeeded:
      "As Caretook staff, you need a passkey to open the admin pages: add one here, then sign in with it.",
    loading: "Loading your passkeys…",
    fallbackName: "Passkey",
    added: "Added {{date}}",
    add: "Add a passkey",
    adding: "Adding…",
    remove: "Remove",
    removeLabel: "Remove {{name}}, added {{date}}",
    // {{date}}'s time, for two that would read the same.
    dateTime: "{{date}}, {{time}}",
    removeTitle: "Remove this passkey?",
    // Then removeMessage: which one it is.
    removeWhich: "{{name}}, added {{date}}.",
    removeMessage: "It won't sign in to your account any more.",
    // After it, when it's the last one and two-factor is off.
    removeLast: "This is your only passkey. Without it, your password, if you have one, signs you in again.",
    // The same, for Caretook staff whom nothing but a passkey signs in; and what the Passkeys and Password cards say then.
    removeLastOnly:
      "This is your only passkey. Without it, your password or an emailed link or code signs you in again.",
    onlyPasskey: "Only a passkey signs you in.",
    // One line on what signs the account in: with a passkey, and with one and two-factor on. With none yet: auth.ts's passkeyOffer.stopsPassword.
    signsIn: "Your passkey or an emailed link or code signs you in. Your password alone doesn't.",
    signsInWithCode:
      "Your passkey signs you in. So does your password, or an emailed link or code, with your two-factor code.",
    removing: "Removing…",
    removed: "Passkey removed.",
    // {{button}}: the sign-in page's own (auth.ts's signIn.passkey).
    addedNotice: "Passkey added. Next time, choose “{{button}}” on the sign-in page.",
    addedNoticeDemo: "Passkey added. Next time, sign in with your email, then use it when we ask.",
    cancelled: "No passkey was added.",
    already: "This device already has a passkey for your account.",
    unsupported: "This browser can't make passkeys.",
  },
  twoFactor: {
    title: "Two-factor sign-in",
    off: "Turn it on to ask for a code from an authenticator app each time you sign in, so your password alone can't open your account.",
    on: "On. Signing in asks for the 6-digit code from your authenticator app.",
    // The same two, and turning it off, on an account with a passkey.
    offPasskey:
      "Turn it on to ask for a code from an authenticator app when you sign in without your passkey. Your password then signs you in again, with the code.",
    onPasskey: "On. Signing in without your passkey asks for the 6-digit code from your authenticator app.",
    // Where nothing but a passkey signs in (Caretook staff).
    offOnlyPasskey:
      "Only a passkey signs you in, so no code is asked for. Turn it on, and signing in asks for a code if you ever have no passkey.",
    onOnlyPasskey:
      "On. Only a passkey signs you in, so no code is asked for. If you ever have no passkey, signing in asks for the code.",
    turnOffPasskey:
      "With a passkey and no two-factor code, your password alone stops signing you in. Your passkey or an emailed link or code still will.",
    turnOn: "Turn on",
    turnOff: "Turn off",
    newCodes: "New backup codes",
    makeCodes: "Make new codes",
    continue: "Continue",
    cancel: "Cancel",
    done: "Done",
    turnedOff: "Two-factor sign-in is off.",
    backupCodes:
      "Keep these backup codes somewhere safe. Each one signs you in once if you lose your phone. They won't be shown again.",
    // The same where nothing but a passkey signs in (Caretook staff): a code is asked for only once the passkeys are gone.
    // And while what signs in isn't known: only the first half.
    backupCodesKeep: "Keep these backup codes somewhere safe: they won't be shown again.",
    backupCodesOnlyPasskey:
      "Keep these backup codes somewhere safe: they won't be shown again. If you lose your passkeys, another admin removes them first; then each code signs you in once.",
    password: "Your password",
    wrongPassword: "That's not your password.",
    passwordRequired: "Enter your password.",
    wrongCode: "That code didn't work. Type the code the app shows now.",
    codeRequired: "Enter the 6-digit code from your authenticator app.",
    codeLabel: "The 6-digit code from the app",
    setupWithQr:
      "Add Caretook to your authenticator app: on this phone, <open>open it in your authenticator app</open>; on another device, scan the QR code or type this setup key.",
    setupWithoutQr:
      "Add Caretook to your authenticator app: on this phone, <open>open it in your authenticator app</open>; on another device, type this setup key.",
    qrCode: "QR code for your authenticator app",
    grace:
      "From {{date}}, managing people and group settings, or starting a care group, will wait until you turn on two-factor sign-in. Logging care never waits.",
    required:
      "Managing people and group settings, or starting a care group, waits until you turn on two-factor sign-in. Logging care never waits.",
    open: "Set it up",
  },
  delete: {
    title: "Delete my account",
    offline: "Needs a connection to delete your account.",
    goes: "Your account and everything in it are deleted, and so is any care group only you are in, with all its records. Caretook's calendars, anything typed into them included, are removed from your Google account where it is still connected. This can't be undone.",
    stays:
      'In care groups you share, the records you added stay for the other members, shown as added by "Former member".',
    waiting_one: "1 change on this device hasn't reached the server and will be lost.",
    waiting_other: "{{count}} changes on this device haven't reached the server and will be lost.",
    button: "Delete account",
    deleting: "Deleting…",
    tryAgain: "Try again",
    blockersFailed: "Couldn't check your care groups. Check your connection and try again.",
    unanswered: "Couldn't tell whether your account was deleted. Check your connection and try again.",
    blockers:
      "You're the only owner of these care groups, and other people are in them. Make someone else an owner, or delete the care group, first:",
    confirmTitle: "Delete your account?",
    typed: "Type {{email}} to confirm",
  },
});
