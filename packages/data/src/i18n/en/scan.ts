import { defineNamespace } from "../namespace";

// Scanning printed text with the phone: the camera's screen, the mark on what it filled, and what each scan
// is for (`label`: a medicine label; `medication`, `contacts`, `jot`: a place's readers). The Android notice is the privacy page's promise in short: change them together.
export const scan = defineNamespace("scan", {
  starting: "Starting the camera…",
  looking: "Looking for words…",
  read_one: "{{count}} field read",
  read_other: "{{count}} fields read",
  readingFile: "Reading the file…",
  sorting: "Filling in the form…",
  // Said once in a live scan while a field the form most needs is still empty, and when none is.
  turnMore: "Turn it slowly toward the details",
  enough: "Enough read. Tap Done.",
  // What it still looks for, by the fields' own names: "Turn it to read: Refills left and Rx number".
  lacking: "Turn it to read: {{fields}}",
  // The same with nothing new for a few seconds: many labels lack them, so Done is fine too.
  lackingOrDone: "Turn it to read: {{fields}}. Or tap Done.",
  // Its time is up, or it was turned round: what is empty or has a "?" may never come, so nothing is wrong.
  ready: "Scanning paused. Keep scanning, or tap Done to fill in the rest.",
  // The same with nothing read: there is nothing to be done with, and Keep scanning stands over it.
  readNothing: "Scanning paused. Nothing read yet. Tap Keep scanning.",
  // The picture shows no words: held too close, a phone's camera can't focus.
  farther: "Back a little",
  // Every needed value is read and one still has a "?": turning more has not helped.
  checkDoubt: "Read all it can. Tap Done, then check the ?",
  // A box's facts panel, with more in it than a moving camera reads: one photo does.
  panel: {
    // `panel`: its heading as printed, in English on every box.
    photo: "{{panel}}: too much to scan. Fill the box, then take a photo.",
    // One too long to read by camera goes by steps: its front, then its photo.
    frontFirst: "This {{panel}} panel is long. First turn to the front for the name.",
    photoNow: "Now the {{panel}} panel: fill the box, then take a photo.",
    front: "{{panel}} read. Now turn to the front for the name.",
    // A food's name is read off a photo of its front.
    // store-build:
    foodFrontFirst: "{{panel}} found. First take a photo of the front, for the name.",
    foodFront: "{{panel}} read. Now take a photo of the front, for the name.",
    found: "Found",
    photoTaken: "Photo taken",
    // store-build end
    label: "Ingredients",
    soFar: "{{count}} so far",
    unread_one: "{{all}}, {{count}} amount not read",
    unread_other: "{{all}}, {{count}} amounts not read",
  },
  notReadYet: "not read yet",
  isRead: "read",
  inDoubt: "read, but not sure",
  stillReading: "still reading",
  done: "Done",
  // Where one scan follows another (Jot): beside Done, over the camera once the last one is handed on, and
  // how many wait.
  still: { hold: "Hold still…" },
  another: {
    done: "Done, scan another",
    taken: "Read. Tap Done to check it.",
    how: "A label: flat is best. A list or report: take a photo.",
    more_one: "and {{count}} more",
    more_other: "and {{count}} more",
    scanned_one: "{{count}} scanned",
    scanned_other: "{{count}} scanned",
    kept: {
      medicationLabel: "Label kept. Show the next one.",
      medicationList: "List kept. Show the next one.",
      labResults: "Lab report kept. Show the next one.",
      contacts: "Contacts kept. Show the next one.",
      note: "Note kept. Show the next one.",
      paperwork: "Paperwork kept. Show the next one.",
      // store-build:
      nutritionLabel: "Food label kept. Show the next one.",
      // store-build end
      photo: "Got it. Show the next one.",
    },
  },
  light: "Light",
  startOver: "Start over",
  cancel: "Cancel",
  // What opens the camera or a file is named by what it opens, both words with a capital (docs/domain/i18n.md).
  file: "Choose File",
  photo: "Take Photo",
  // Beside "Choose PDF" where the PDF leads (a lab report): a photo or screenshot the person has.
  pickPhoto: "Choose Photo",
  // Over the live camera when it sees a whole page, with `photo` as the way on.
  // The camera's switch, and what its box says before anything is read.
  kind: {
    name: "What it is",
    label: "Label",
    page: "List or report",
    // The one line over the small outline, whatever is shown; and the line once a page is seen.
    show: "Fill the box with the label, name and dose first",
    flat: "Fill the box, then take a photo",
    // Under the picture as it opens: what the camera is for. No kind is asked.
    forWhat: "A label, a list or a report.",
    // Where devices' screens are read too.
    forWhatDevice: "Hold a label in view. For a device, a list or a report, take a photo.",
    // The scan saw a device by the words round its screen.
    seesDevice: "This looks like a device. Take a photo.",
    device: "Device",
    // The line while an example drawing shows in the outline, naming what is drawn.
    example: {
      device: "A device: fill the box with its screen",
      bottle: "A label: fill the box with it",
      // The headings printed on the labels themselves, so they stay in English in every language.
      box: "A Drug Facts label: fill the box with it",
      jar: "A Supplement Facts label: fill the box with it",
      // Drawn on the front of the box and the jar, once they have turned.
      front: { box: "Over the Counter", jar: "Supplement" },
      list: "A list or report: fill the picture",
    },
    // The scanner's opening screen (B-4045, B-4635): the band's line, then one short row for each kind it reads:
    // its name and the way that reads it best. No "point the camera": a PDF is picked.
    point: "You can scan any of these",
    guide: {
      medications: "Medications",
      ways: { turn: "Turn it", photo: "Photo", pdf: "PDF" },
      // Under the rows, and what it opens: how to scan each kind, only what must be known.
      open: "How to scan each one",
      title: "How to scan",
      // A medicine's small picture, for a screen reader, and the way back from the large one.
      enlarge: "Enlarge: {{name}}",
      closeLarge: "Close",
      bottle: {
        name: "Pharmacy label",
        how: "You don't have to be able to read it: the camera can. Start at the name and dose, then turn it slowly.",
      },
      // The headings printed on the packages, in English in every language.
      box: {
        name: "Over-the-counter medicine",
        how: "Start with the Drug Facts panel. Then turn to the front for the name.",
      },
      jar: {
        name: "Supplement",
        how: "Start with the Supplement Facts panel. Then turn to the front for the name.",
      },
      // `list`: the devices this phone reads, the first given its capital.
      device: { name: "Device", how: "{{list}}. Fill the box with its screen and take a photo." },
      // A device where nothing reads its screen; a line on how to mend that follows, where it can be (`common.phone`).
      typed: "Take a photo and type the numbers from it.",
      // The last, quiet line of the device's part: where this phone reads them, and where it doesn't. Said only
      // where some device's switch is on (`useDisplaySwitched`): else no phone reads any.
      recent: {
        reads: "Only recent, up-to-date iPhones read the numbers.",
        typed: "Only recent, up-to-date iPhones read them for you.",
      },
      devices: {
        cuff: "blood pressure cuff",
        oximeter: "oximeter",
        thermometer: "thermometer",
        scale: "scale",
      },
      // store-build:
      // The panel's own heading, in English on every US package.
      food: {
        name: "Food label",
        how: "Show the Nutrition Facts panel. Then take a photo of the front, for the name, and one of the panel.",
      },
      // store-build end
      list: {
        name: "List",
        how: "Medicines or contacts. Lay it flat with all of it in view. Take a photo.",
      },
      labs: {
        name: "Lab report",
        how: "The PDF from your portal reads best: tap Choose File. Or take a photo.",
      },
      // Picked, never taken here: a photo the scanner takes is read and not kept as paperwork.
      paper: {
        name: "Paperwork",
        how: "Discharge papers, a doctor's orders or a letter. A PDF reads best. Or choose all its photos: they are kept together.",
        choose: "Choose Files",
      },
    },
    // Beside the kind's name: shows the kinds to pick from.
    // Last among the kinds: no camera reads it, and a tap goes on to choosing its files.
    paper: "Paperwork",
    change: "Change",
    // Over the camera where it took a bottle being read for a page: one tap back.
    isLabel: "It's a label",
  },
  page: {
    keep: "Keep scanning",
  },
  camera: "Use the camera",
  firstPages: "Read the first {{read}} of {{pages}} pages.",
  // A PDF's pages that are pictures (a scan), where only typed ones can be read (the website).
  picturePages_one: "{{count}} page is a picture and couldn't be read here.",
  picturePages_other: "{{count}} pages are pictures and couldn't be read here.",
  // A photo's says how to take a better one: a PDF or pasted words are never told to be sharper.
  noWords: "No words found in that file.",
  noWordsPhoto: "No words found in that photo. Try again closer, in good light, with the page or label flat.",
  // The same where the phone says the lens was too close: never "closer" then (app-ux-review, B-4491).
  noWordsNear: "No words found in that photo. Hold the phone a little farther away, then try again.",
  unreadable: "Couldn't read that file. Try another.",
  unreadablePhoto: "Couldn't read that photo. Try another.",
  denied: "Caretook can't use the camera. Turn it on in your phone's settings, or use a photo or PDF.",
  restricted: "This phone doesn't allow the camera. You can use a photo or PDF.",
  failed: "The camera stopped. Start over, or use a photo or PDF.",
  left: "The scan stopped when you left the app. Start over when you're ready.",
  settings: "Open settings",
  photoHint: "Try a sharper photo.",
  // Text pasted in place of a scan: the only way in where the phone or the browser can't scan.
  paste: {
    button: "Paste a list",
    // The website's one name for the way in, at every door.
    buttonPdf: "Paste or use a PDF",
    open: "Paste text",
    // The sheet: what its drop area says where a PDF can be dropped (the website), a file chosen (a phone that scans) or neither.
    dropPdf: "Paste it, or drop a PDF here",
    orPdf: "Paste it, or choose a PDF",
    // Where the PDF leads (a lab report).
    pdfFirstDrop: "Drop the PDF here, or paste it",
    pdfFirst: "Choose the PDF, or paste it",
    orFile: "Paste it, or choose a file",
    only: "Paste it here",
    starts: "Reading starts by itself.",
    choose: "Choose File",
    choosePdf: "Choose PDF",
    // Where no camera runs (the website): a device is added by its photo, and typed from it.
    devicePhoto: "Choose Device Photo",
    here: "Paste here",
    read: "Read it",
    // Where the words go: the privacy page's promise in short, word for word.
    privacyBrowser: "It is read in your browser: nothing is sent or saved until you save.",
    privacy: "Nothing is sent or saved until you save.",
    picturePdf: "This PDF is a picture. Paste the text instead.",
    notPdf: "That file isn't a PDF. Choose a PDF, or paste the text.",
    tooLong: "That's too long to read in one go. Paste it a part at a time.",
    noReader: "Couldn't open the PDF just now. Check your connection and try again, or paste the text.",
    hint: "Check that you copied all of it.",
  },
  mark: { scanned: "Scanned", proposed: "Proposed: check it", doubt: "Not sure: check it" },
  // The form after a label's scan, once: no field is called confirmed.
  filled: {
    line: "Filled from your scan: compare with the label.",
    // Before the names of the fields the scan wasn't sure of, each a button to its field.
    check: "Check:",
    heard_one: "Filled {{count}} field from your scan: compare with the label.",
    heard_other: "Filled {{count}} fields from your scan: compare with the label.",
    // Under directions a scan filled, always: the "?" beside it opens why.
    directions: "This is probably wrong",
    directionsWhy: "Why directions are probably wrong",
    directionsAbout:
      "Scanned directions are often incomplete. A label wraps around the bottle, so the camera rarely sees all the directions at once and we fill in the gaps by guessing. Check them against the bottle before creating your schedule.",
  },
  notice: {
    title: "Your phone reads the page.",
    body: "The picture and the words stay on this phone until you save. Google's reader does the reading, and it sends Google usage numbers, such as your phone's model and how fast it ran. Never the picture or the words.",
    start: "Start scanning",
    privacy: "Privacy",
  },
  // The list of what a scanned page held, checked before anything is saved.
  review: {
    found_one: "{{count}} found",
    found_other: "{{count}} found",
    save: "Add",
    here: "Already here",
    // On a row the group has: its tick updates that one, and this adds a second instead (and back).
    addNew: "Add as a new one",
    updateIt: "Update the one you have",
    tickUpdate: "Update {{name}}",
    twice: "Listed twice",
    stopped: "Stopped",
    check: "Check this",
    // The two sections of a review, each with its count: what was read clearly, then what has a question.
    looksRight: "Looks right? ({{n}})",
    checkThese: "Check these ({{n}})",
    addDetail: "Add a detail",
    pickDay: "Pick the day first",
    noName: "Needs a name",
    source: "It says:",
    // Lines of the page that went into no row and say nothing of stopping or changing: shown word for word over
    // the rows, with the one tap that says so. Until it, none of the page's rows is ticked.
    aside_one: "This line wasn't read:",
    aside_other: "These lines weren't read:",
    asideNone: "Doesn't change these medications",
    // One question for the whole list (the `listAsk` try): the lines nothing read, each as printed, then the
    // question and two chips alike. Where the rules see a stop or a change themselves, no question: `askHeld`.
    // store-build:
    askAlso: "It also says:",
    ask_one:
      "This line isn't part of a medication. Does it mean a medication was stopped or changed, or is for someone else?",
    ask_other:
      "These lines aren't part of a medication. Do any of them mean a medication was stopped or changed, or is for someone else?",
    askNo: "No, tick the medications",
    askOne: "I'll go one by one",
    // The answer given, on its line under "Checked", with no question over it.
    askedNo: "The other lines change nothing",
    askedOne: "Going one by one",
    askHeld_one: "This line may mean a medication was stopped or changed. Say which are still taken.",
    askHeld_other: "These lines may mean a medication was stopped or changed. Say which are still taken.",
    askMark: "May mean a medication was stopped or changed",
    // store-build end
    // Lines that hold the rows unticked and that no tap waves off, shown the same way: the person ticks what is right.
    heldState_one: "This line may say a medication was stopped or changed. Say which are still taken:",
    heldState_other: "These lines may say a medication was stopped or changed. Say which are still taken:",
    heldUnread_one: "This line wasn't read, and may be about any of these. Say which are right:",
    heldUnread_other: "These lines weren't read, and may be about any of these. Say which are right:",
    heldOrder:
      "It isn't clear which directions go with which medication. Check each one's directions before you say yes.",
    // A row's tick, and a value as a line to tap, for a screen reader: "Add Lisinopril 10 mg", "Edit strength, 10 mg".
    tick: "Add {{name}}",
    tickStop: "Stop {{name}}",
    editValue: "Edit {{label}}, {{value}}",
    enlarge: "Enlarge the photo",
    // The same, shown under it beside its sign.
    enlargeSign: "Enlarge",
    closePhoto: "Close the photo",
    addField: "Add {{label}}",
    // In the place of a value the page didn't give; and an open row's way back to how it opened.
    add: "Add",
    putBack: "Put back",
    // Under a box whose value was read but not surely, where the row's kind has no words of its own for it.
    unsureValue: "Not read surely. Compare it with the original.",
    unsurePiece: "Not read clearly. Check it against the piece above.",
    checkRow: "Check this row",
    checked: "Checked",
    inDoubt: "read, but not sure",
    fix: "Fix it",
    done: "Done",
    // The foot's count, once: rows not settled yet; of one record, values with a "?".
    needLook_one: "{{count}} needs a look",
    needLook_other: "{{count}} need a look",
    unnamed: "No name read",
    // A value not read surely, asked with a tap: how many are open (beside the title), the caption of the row cut
    // out of the person's photo, the answer that opens a box, and what stands for a value answered with none.
    toCheck: "{{count}} to check",
    // Over the one thing to check, and what a row is asked as a whole where the yes to it changes what the group has.
    toCheckTitle: "To check",
    // Under it, of one record: what is asked after this. The names are joined with commas.
    next: "Next: {{names}}",
    nextMore: "Next: {{names}} and {{count}} more",
    allChecked: "All checked",
    updateThis: "Update this?",
    updateYes: "Yes, update it",
    stopThis: "Stop this?",
    stopYes: "Stop it",
    // The last line of a review: what it was taken for, and the way to read it as something else.
    notThis: {
      medicationLabel: "Not a medicine label?",
      medicationList: "Not a medication list?",
      contacts: "Not contacts?",
      labResults: "Not a lab report?",
      paperwork: "Not paperwork?",
      // store-build:
      nutritionLabel: "Not a food label?",
      // store-build end
    },
    readOther: "Read it another way",
    // A page's row asked about whole, and one the person says not to add; what Save leaves unsaid; and the rows
    // nothing is asked of, in one line that opens.
    addThis: "Add this?",
    addYes: "Yes, add it",
    unsureRow: "Not read clearly. Check it against the piece below.",
    leftOut: "Left out",
    willUpdate: "Will update",
    willAdd: "Will add as a new one",
    clearly_one: "{{count}} read clearly",
    clearly_other: "{{count}} read clearly",
    // The last section of a page's check, closed: lines seen that ask nothing, each added with a tap.
    others_one: "{{count}} other line, left out",
    others_other: "{{count}} other lines, left out",
    // Under a piece of the photo that opens the whole photo at its line.
    cutTap: "From your photo. Tap to see it whole.",
    quoted: "“{{text}}”",
    other: "Other",
    // Under a name to tap that isn't the one printed, only one like it.
    nearName: "Similar name",
    useThis: "Use this",
    // The same with the box empty, where there may be no value.
    leaveOut: "Leave out",
    back: "Back",
    none: "None",
    // One of several checks walked in a row: which one, in its title, and the way on without adding.
    step: "{{at}} of {{of}}",
    skip: "Skip",
    leaveTitle: "Leave without saving?",
    leaveMessage: "Nothing from this scan will be added.",
    // Where the place keeps the rest: only the words of a time that can't be read go.
    leaveTimeTitle: "Leave without this time?",
    leaveTimeMessage: "The time you typed isn't clear, so it won't be kept. Your other changes will be.",
    leave: "Leave",
    stay: "Keep checking",
    refused: "Couldn't save, so nothing was added. Try again.",
    updateChanged: "This changed. Look at it again.",
  },
  // One scanned label's quick check, in place of the form: compare, fix with a tap, add.
  check: {
    title: "Medication label found",
    here: "{{name}} is already in your medications. Adding it makes a second one.",
    hereOther: "{{name}} is already in your medications at another strength. Adding it makes a second one.",
    add: "Add medication",
    more: "Directions and schedule",
    // Over that button, where the label printed directions: they are not in the check, and adding leaves them out.
    noDirections: "Directions aren't added from here. Check them on the form.",
    // Over that button too: the values read that the check doesn't ask about.
    onForm_one: "{{count}} more to check in the form",
    onForm_other: "{{count}} more to check in the form",
    ask: {
      name: "What is the medicine?",
      strength: "What is the strength?",
      amount: "What is the amount of {{name}}?",
      prescriber: "Who prescribed it?",
      pharmacy: "Which pharmacy?",
    },
    inContacts: "{{kind}} · in Contacts",
    newContact: "New contact",
    // Said once it is added, of a contact that was asked about and nobody answered.
    unlinked: {
      prescriber: "Prescriber not linked",
      pharmacy: "Pharmacy not linked",
    },
    none: "Leave it empty if you don't know.",
    // One ingredient's amount: what the scan made of it, over the answers.
    amount: {
      notRead: "The scan didn't read an amount for it.",
      once: "The scan read it only once.",
      unsure: "The scan isn't sure of it.",
      two: "The scan read it two ways.",
      several: "The scan read it several ways.",
      // Under an amount to pick.
      times_one: "read once",
      times_other: "read {{count}} times",
      // The same where a photo was taken of what the camera had been reading: which of the two read it.
      photo: "read in the photo",
      scan: "read in the scan",
      type: "Type it",
      leave: "Leave it empty",
    },
    // Beside those: the box has no such ingredient, and its line goes.
    notThere: "Not on the label",
    // The table of ingredients: its one line while it is folded, and what a line says under its name.
    table: {
      count_one: "{{count}} ingredient",
      count_other: "{{count}} ingredients",
      takenOff: "Taken off: {{name}}",
      without_one: "{{count}} without an amount",
      without_other: "{{count}} without an amount",
      allChecked: "all checked",
      notRead: "Not read",
      notSure: "Not sure",
      typed: "You typed it",
      picked: "You picked it",
      left: "Left empty",
    },
    also: "Also read: {{fields}}",
    doubt: "Not read surely. Compare it with the label.",
    // Over the words as the camera read them, which may be wrong: never as if the label itself said so.
    from: "Read from the label:",
    // Under an answer no printed row shown gives: another look at the label did.
    otherLook: "Read in another look",
    // In the place of the printed row, where a box's ingredients were read and its name was not.
    noNameRead_one: "{{count}} ingredient, no name",
    noNameRead_other: "{{count}} ingredients, no name",
    // Under a name no box printed: a facts panel's ingredients, joined.
    byIngredients: "Named by its ingredients",
    noContact: "Not linked to a contact: {{names}}. You can pick one on the form.",
    // A refill's label of a medication the group has: what it would change there, in place of adding a second.
    refill: "{{name}} is already in your medications. This label would update it:",
    changedSince: "This medicine changed since the scan. Scan the label again.",
    refillNone: "{{name}} is already in your medications, and this label says nothing new about it.",
    update: "Update",
    addNew: "Add as a new one",
    // One change, as shown, and as a screen reader says it.
    change: "{{from}} → {{to}}",
    changeHeard: "{{label}}: was {{from}}, now {{to}}",
    changeNewHeard: "{{label}}: now {{to}}",
    // A label at another strength than the group's one of that name. The question says "dose", as people do; the values
    // are strengths. `askWhich`: the group has several of that name.
    newStrength: {
      ask: "Update to the new dose?",
      askWhich: "Which one has the new dose?",
      label: "New strength",
      change: "{{name}}: {{from}} → {{to}}",
      read: "The label says {{strength}}.",
      stays: "Its directions stay as they are. Check they still fit.",
    },
  },
  // A food or drink's label in its check. Its medicine words (`check`) are used where they fit.
  // store-build:
  food: {
    title: "Check this food or drink",
    ask: {
      name: "What is it?",
      had: "How much did they have?",
      serving: "What is the serving size?",
      calories: "How many calories are in one serving?",
      volume: "How many mL are in one serving?",
    },
    name: "Name",
    had: "Amount had",
    at: "When",
    calories: "Calories per serving",
    volume: "One serving",
    // Under one of the group's own past foods.
    before: "Logged before",
    half: "Half a serving",
    whole: "The whole package",
    servings_one: "{{number}} serving",
    servings_other: "{{number}} servings",
    noFront: "The name on the front wasn't read.",
    notRead: "The scan didn't read it.",
    tooMuch: "As it was read, this is too much for one entry.",
    columns: "This panel has two columns of amounts, so its numbers weren't read.",
    // The table of what one serving has: its one line while it is folded, and its two headings.
    table_one: "{{count}} nutrient",
    table_other: "{{count}} nutrients",
    // Of a panel's fourteen, how many the scan didn't see: after the line above.
    unread_one: "{{count}} not read",
    unread_other: "{{count}} not read",
    nutrient: "Nutrient",
    perServing: "One serving",
  },
  // store-build end
  // A medicine's label or a whole medication list, from Add medication.
  medication: {
    button: "Scan",
    title: "Scan a label or a list",
    sheet: "Add from a list or a label",
    // Held close enough to read it oneself, a label blurs: back, so the whole of it shows (the outline).
    how: "Fill the box with the label, name and dose first. You don't need to read it.",
    // Where no label is followed by the camera (only lists are read here): a photo is the way, with no outline to fit.
    howStill: "Take a photo of a medication list, or choose one you have.",
    nothing: "No medications found in this.",
    loading: "Getting the medicine names…",
  },
  list: {
    title: "Medications found",
    lead_one: "{{count}} medication",
    lead_other: "{{count}} medications",
    add_one: "Add {{count}} medication",
    add_other: "Add {{count}} medications",
    otherStrength: "Another strength is here",
    // A line the list calls stopped, of a medicine the group still has as current: its tick stops that one.
    stopSays: "{{name}} is in your medications. This list says it was stopped.",
    stopLine: "Stop it",
    stopOther: "The list says {{paper}}, yours is {{was}}",
    willStop: "Will stop",
    stoppedHere: "{{name}} is already in your medications as stopped.",
    // The same where the list has it on hold, or stops it on a day to come: nothing is done about it here.
    holdSays:
      "{{name}} is in your medications. This list says to hold it for now. Yours stays as it is. Change it from Medications.",
    stopsOn:
      "{{name}} is in your medications. This list says it stops on {{day}}. Yours stays as it is until then. Change it from Medications.",
    stopsLater:
      "{{name}} is in your medications. This list says it stops later. Yours stays as it is. Change it from Medications.",
    later: "Stops later",
    asStopped: "It says this was stopped, so it is added as stopped.",
    schedule: "Schedule: {{schedule}}",
    // Only near what the directions say: the group's med time nearest to the one said, or hours that may be only while there is pain.
    scheduleNear: "Schedule: {{schedule}}. Check it: the directions may mean something else.",
    printed: "It says: {{text}}",
    addedOne: "{{name}} added",
    added_one: "{{count}} medication added",
    added_other: "{{count}} medications added",
    updatedOne: "{{name}} updated",
    updated_one: "{{count}} medication updated",
    updated_other: "{{count}} medications updated",
    addedUpdated: "{{added}} added, {{updated}} updated",
    changedSince: "This medicine changed since the scan. Scan the list again.",
    // Every so many hours starts at once: the clock time is the one that is saved, so a wrong one is seen.
    firstNow: "{{schedule}}. First dose due now, {{time}}.",
    // Under directions that give no times: the medication is saved with its schedule unknown.
    noTimes: "No dose times read. Nothing will show as due.",
    // A row of a medicine the group has: what the list says anew of it, ticked to update it.
    updateNote: "{{name}} is in your medications. This list would change:",
    nothingNew: "{{name}} is in your medications, and this list says nothing new about it.",
    hereMore_one: "{{count}} you already have, with nothing new",
    hereMore_other: "{{count}} you already have, with nothing new",
    doseTimes: "Dose times",
    timesStay: "Dose times stay as they are",
    doseStays: "Dose stays {{dose}}",
    addUpdate: "Add {{added}}, update {{updated}}",
    updateOnly: "Update {{count}}",
    // Asked of one value of a medicine not read surely, over its printed line; under a box that may stay empty.
    asks: {
      name: "Which medicine is it?",
      strength: "What is the strength?",
      form: "What form is it?",
      reason: "What is it for?",
    },
    leaveOut: "You can leave this out.",
    // Directions are asked by themselves: on each row, and once for all that have no question mark.
    askDirections: "Are the directions right?",
    directionsYes: "Yes",
    directionsAll_one: "The directions are right ({{count}})",
    directionsAll_other: "The directions are right ({{count}})",
    directionsRight: "You said the directions are right",
    // Beside the Undo of the one tap for all of them.
    directionsRightAll_one: "Directions said right for {{count}}",
    directionsRightAll_other: "Directions said right for {{count}}",
    // By Add: these are added without the directions the page prints, for nobody said they are right.
    directionsLeft_one: "{{count}} without directions",
    directionsLeft_other: "{{count}} without directions",
  },
  // A page of contacts, from Add contact.
  contact: {
    button: "Scan",
    title: "Scan contacts",
    sheet: "Add from a list of contacts",
    how: "Take a photo of a care team list, a staff list, a discharge sheet or a card, or choose one you have.",
    nothing: "No contacts found in this.",
  },
  // An Undo of a scan's add that left some of it.
  undoKept: "Some were changed or used since, so they stay.",
  // After an Undo of a medication's add: a contact or med time the same save made, which stays.
  undoStays: {
    medication: "{{name}} stays in Medications.",
    contact: "{{name}} stays in Contacts.",
    medTime: "The med time “{{name}}” stays.",
    tag: "The tag “{{name}}” stays.",
    other: "“{{name}}” stays.",
    // Names in the lines around these: a dose of a medication, and a paper with no title.
    dose: "Dose of {{name}}",
    paper: "Paperwork",
    two: "{{a}} and {{b}} stay.",
    three: "{{a}}, {{b}} and {{c}} stay.",
    more: "{{a}}, {{b}} and {{count}} more stay.",
  },
  contacts: {
    title: "Contacts found",
    lead_one: "{{count}} contact",
    lead_other: "{{count}} contacts",
    phone2: "Second phone",
    // Asked of one value of a contact not read surely, over its printed line; under a box that may stay empty.
    asks: {
      name: "Who is it?",
      kind: "What kind of contact is it?",
      specialty: "What do they do?",
      phone: "Which phone number?",
      phone2: "Which second phone number?",
      email: "Which email?",
      address: "What is the address?",
      placeName: "Where do they work?",
    },
    // A job's title stands where the name would: the contact may be kept under it, or its name typed.
    askJob: "No name was read. Add as “{{title}}”?",
    jobYes: "Yes",
    leaveOut: "You can leave this out.",
    add_one: "Add {{count}} contact",
    add_other: "Add {{count}} contacts",
    added_one: "{{count}} contact added",
    added_other: "{{count}} contacts added",
  },
  // A lab report, from a Lab results entry: its values are checked row by row, then saved to the entry.
  labs: {
    button: "Scan",
    paste: "Paste a report",
    title: "Scan a lab report",
    sheet: "Add from a lab report",
    how: "The PDF from your portal reads best.",
    nothing: "No lab results found in this.",
    found: "Lab results found",
    // Where they make a new entry.
    foundNew: "New lab results found",
    // The line under the review's title: which day the results go under.
    leadDay_one: "{{day}} · {{count}} result",
    leadDay_other: "{{day}} · {{count}} results",
    leadNoDay_one: "{{count}} result, no date",
    leadNoDay_other: "{{count}} results, no date",
    leadDates_one: "{{count}} result on {{dates}} dates",
    leadDates_other: "{{count}} results on {{dates}} dates",
    // From Jot, where no entry is open: a new one is made.
    leadPast: "From a list of past results: look them over, then tick what you want to add.",
    leadHere_one: "This result is already here.",
    leadHere_two: "Both results are already here.",
    leadHere_other: "All {{count}} results are already here.",
    noDay: "No date",
    count_one: "{{count}} result",
    count_other: "{{count}} results",
    leadUndated_one: "{{count}} more with no date",
    leadUndated_other: "{{count}} more with no date",
    dayLabel: "Day of these results",
    askWhen: "When was the sample taken?",
    askSameDay: "Taken the same day as the dated results?",
    // The one date printed that doesn't say it is the day of taking ("Visit date: 04/11/2026"), quoted and
    // offered for the results.
    askSaidDay: "It says “{{value}}”. Taken that day?",
    reading: "Reading…",
    checking: "Checking which results are already here…",
    unchecked: "Couldn't check which results are already here: look for ones you have before you add them.",
    // Asked of one value of a result not read surely, over its printed line; under a box that may stay empty.
    asks: {
      name: "Which test is it?",
      result: "What is the result?",
      unit: "What is the unit?",
      low: "Where does the range start?",
      high: "Where does the range end?",
      rangeText: "What is the range?",
      flag: "Is it flagged?",
      // A test both urine and blood have, on a page that may hold both: once over the results that stand together.
      specimen: "Urine or blood?",
    },
    // The two answers to `asks.specimen`.
    urine: "Urine",
    blood: "Blood",
    leaveOut: "You can leave this out.",
    // A date whose day and month could be either way round, asked once over its results.
    askDay: "Read as “{{value}}”. Which day is it?",
    // A date nobody proved is the day of taking, asked once for every result that has it.
    askDayAll_one: "Collected {{day}}: is that right?",
    askDayAll_two: "Collected {{day}}: right for both?",
    askDayAll_other: "Collected {{day}}: right for all {{count}}?",
    dayYes: "Yes",
    dayOther: "Another day",
    twoWays: "Pick which number this is first.",
    noDayYet: "This result's day isn't known yet, so it can't be added.",
    here_one: "{{count}} is already here",
    here_other: "{{count}} are already here",
    save_one: "Add {{count}} result",
    save_other: "Add {{count}} results",
    notAdded_one: "{{count}} not added",
    notAdded_other: "{{count}} not added",
    added_one: "{{count}} result added",
    added_other: "{{count}} results added",
    addedAcross_one: "{{values}} results added, in {{count}} report",
    addedAcross_other: "{{values}} results added, in {{count}} reports",
    keptSome:
      "Couldn't save everything, and some results may have been added. Check the timeline before you try again.",
    tooMany: "One entry holds at most 100 results. Untick some, then scan again into another entry.",
  },
  // Jot's lines: whatever was pasted, picked or scanned is a line under its box, read the likeliest way.
  jot: {
    title: "Scan",
    sheet: "Add from a label, a list or a report",
    how: "A medicine label, a medication list or a care team list. A label: flat is best. A list: take a photo.",
    // store-build:
    howFood:
      "A medicine or food label, a medication list or a care team list. A label: flat is best. A list: take a photo.",
    // store-build end
    nothing: "No words found there.",
    lines: "What you added to Jot",
    reading: "Reading…",
    kind: {
      medicationLabel: "Medicine label",
      medicationList: "Medication list",
      contacts: "Contacts",
      labResults: "Lab report",
      note: "Note",
      paperwork: "Paperwork",
      // store-build:
      nutritionLabel: "Food or drink label",
      // store-build end
    },
    // Lab results may be read in it, too few for sure.
    maybeLabs: "Maybe a lab report",
    // A medicine is named, with too little else to say it is a label.
    maybeLabel: "Maybe a medicine label",
    // A note that names medicines the list knows: beside the way to read it as a list.
    named_one: "Names {{count}} medication",
    named_other: "Names {{count}} medications",
    checkNamed: "Check them",
    dates_one: "{{count}} date",
    dates_other: "{{count}} dates",
    medications_one: "{{count}} medication",
    medications_other: "{{count}} medications",
    contacts_one: "{{count}} contact",
    contacts_other: "{{count}} contacts",
    // How much text a line holds, and its first words: 14 lines · “Visit summary Aug 11”.
    words_one: "{{count}} line · “{{first}}”",
    words_other: "{{count}} lines · “{{first}}”",
    // Read as a label and none was there. The other kinds say their door's own sentence (`<kind>.nothing`).
    none: {
      medicationLabel: "No medicine label found in this.",
      paperwork: "No paperwork found in this.",
      // store-build:
      nutritionLabel: "No food label found in this.",
      // store-build end
    },
    still: "It is still here as text.",
    stillNote: "Your note stays as it is.",
    cut: "Longer than one note: its last lines will be left out.",
    check: "Check",
    checkAll: "Check all",
    waiting: "{{count}} to check",
    // The way it is read, and the others to pick from.
    readAs: "Read as",
    // On a note just added: read its words for something else.
    readNoteAs: "Read as…",
    // The PDF a line was read from, kept only when ticked.
    keepPdf: "Keep the PDF",
    pdfKept: "Document kept in Files",
    pdfNotKept: "The document couldn't be kept",
    // Of several PDFs, some couldn't be kept.
    pdfsPartKept: "{{kept}} of {{total}} documents kept in Files",
    addNote: "Add note",
    addAsNote: "Add as a note",
    noteAdded: "Note added",
    remove: "Remove {{name}}",
    removeThis: "Remove",
    removed: "{{name}} removed",
    failed: "Couldn't open this just now. Check your connection and try again.",
  },
  // A device's screen, aimed by an outline over the camera.
  display: {
    title: "Scan a reading",
    // What the line on why this phone can't is about: the photo is taken all the same.
    reads: "Reading the screen",
    // Where nothing reads the screen, before a photo is there.
    add: "Add a photo of the device's screen. You type the numbers from it.",
    // The one line of the camera for devices: the screen fills the outline (the user: "filling the guide with the
    // lcd seemed to work well").
    far: "Fill the box with the device's screen",
    got: "Got it",
    taking: "Taking…",
    notRead: "Not read",
    better: "Straight on reads better.",
    which: "What is this a reading of?",
    // Over the check's photos, where nothing reads the screen.
    typed: {
      unsupported: "This phone can't read the screen. Type the numbers from the photo.",
    },
    noPhoto: "Couldn't take the photo. Try again.",
    // The live camera can't run here. Only a camera that stopped leaves the phone's own camera to open.
    denied: "Caretook can't use the camera. Turn it on in your phone's settings.",
    restricted: "This phone doesn't allow the camera.",
    stopped: "The camera stopped. Take Photo opens your phone's camera.",
    // The same with a photo in hand: the row has no Take Photo then.
    stoppedKept: "The camera stopped.",
    // The camera's way on to the check of what was taken ("Got it" has taken the word for the tap).
    check: "Done",
    // A device's photo as a row among the other scans: its name while there is none, and its line.
    row: {
      reading: "Reading…",
      photo: "Device photo",
      pulse: "pulse {{value}}",
      taken: "Photo · {{time}}",
      // Nobody tried to read it.
      toType: "{{time}} · Type the numbers from it.",
      // No device told: the photo waits all the same.
      unknown: "{{time}} · Nothing read. Type the numbers from it.",
    },
    oneReading: "1 taken · reading it",
    oneRead: "1 taken · read",
    manyReading: "{{count}} taken · reading {{reading}}",
    manyRead: "{{count}} taken · all read",
    // Where the phone doesn't read them.
    taken_one: "{{count}} taken",
    taken_other: "{{count}} taken",
    // The check: a card a photo.
    readings_one: "{{count}} reading",
    readings_other: "{{count}} readings",
    readingNumbers: "Reading the numbers…",
    another: "Take another",
    save: "Save",
    photoAlt: "The photo you took",
    unit: "Unit",
    remove: "Remove this photo",
    removed: "Photo removed",
    dropped_one: "{{count}} photo dropped",
    dropped_other: "{{count}} photos dropped",
    saved_one: "{{count}} reading saved",
    saved_other: "{{count}} readings saved",
    // Asked of a number not read surely, under the photo.
    ask: {
      systolic: "What is the systolic (top) number?",
      diastolic: "What is the diastolic (bottom) number?",
      heartRate: "What is the heart rate?",
      spo2: "What is the oxygen level?",
      temperature: "What is the temperature?",
      weight: "What is the weight?",
      unit: "Pounds or kilograms?",
    },
    leaveOut: "You can leave this out.",
    // On a checked device's line, after its pressure or its oxygen.
    lineHeartRate: "heart rate {{value}}",
  },
  // A paper from a visit or a hospital stay (Paperwork), in its check: the paper itself over the rows read of it.
  // The one switch on every check of a file put into Jot: on, the file is kept with what it makes.
  keepDocument: "Keep this document",
  // Under a kept file, while its group's search takes no more words.
  searchFull: "Search is full: this file's words won't be searchable.",
  paper: {
    title: "Check this paperwork",
    lead: "Look over what is ticked, then answer what is asked.",
    leadNone: "Nothing to add was read. The paper is kept as it is.",
    // The same lines where the file is not kept.
    leadNoneOff: "Nothing to add was read.",
    photosKept_one: "{{count}} photo is kept without being read: photos are read in the phone app.",
    photosKept_other: "{{count}} photos are kept without being read: photos are read in the phone app.",
    photosOff_one: "{{count}} photo wasn't read: photos are read in the phone app.",
    photosOff_other: "{{count}} photos weren't read: photos are read in the phone app.",
    // The same in the phone app itself, on a phone that can't read them.
    photosUnreadKept_one: "{{count}} photo couldn't be read. It is still kept.",
    photosUnreadKept_other: "{{count}} photos couldn't be read. They are still kept.",
    photosUnread_one: "{{count}} photo couldn't be read.",
    photosUnread_other: "{{count}} photos couldn't be read.",
    notRead_one: "{{count}} file gave no words. It is kept all the same.",
    notRead_other: "{{count}} files gave no words. They are kept all the same.",
    notReadOff_one: "{{count}} file gave no words.",
    notReadOff_other: "{{count}} files gave no words.",
    // A file added or taken out, and the reading after it failed: the rows are the last reading's.
    notReadAgain: "Couldn't read the files again. What's below is from before your change.",
    readAgain: "Try again",
    name: "Title",
    day: "Date",
    dayToday: "No date was read: today is set.",
    summary: "Summary",
    files: "Files",
    files_one: "{{count}} file",
    files_other: "{{count}} files",
    pdf: "PDF",
    photos_one: "{{count}} photo",
    photos_other: "{{count}} photos",
    addPage: "Add a page",
    stay: "Hospital stay",
    conditions: "Conditions",
    home: "Medications",
    next: "Visits",
    contacts: "Contacts",
    given: "Given in the hospital",
    // What a stay, a visit and a condition hold, by the names of their boxes.
    find: {
      stay: "Kind of stay",
      visit: "Visit",
      condition: "Condition",
      from: "Arrived",
      to: "Left",
      when: "When",
      who: "With",
      where: "Where",
    },
    fromTo: "{{from}} to {{to}}",
    // Under a stay: where they are said to be again once it is over ("Then Home, from Dec 21.").
    stayThen: "Then {{place}}, from {{day}}.",
    count_one: "{{count}} ticked",
    count_other: "{{count}} ticked",
    save: "Save",
    saveAdd: "Save and add {{count}}",
    saveUpdate: "Save and update {{count}}",
    saveAddUpdate: "Save, add {{added}}, update {{updated}}",
    saveDo: "Save, {{does}}",
    countAdd: "add {{count}}",
    countUpdate: "update {{count}}",
    countStop: "stop {{count}}",
    // Over the rows: what the paper may be linked to. One offered is a question; its Yes links it.
    about: "About",
    aboutAsk: "About {{name}}?",
    event: "Event",
    eventAsk: "From {{name}}?",
    eventPick: "Choose an event",
    take: "Yes",
    change: "Change",
    linkChange: "Change: {{what}}",
    aboutFind: "Find a contact",
    aboutNone: "No contact by that name",
    // "Keep this document" switched off: only what is ticked is saved.
    notKept: "The file and its text aren't saved. Only what you tick is.",
    // The same with nothing to tick.
    notKeptFile: "The file and its text aren't saved.",
    // Where the day of a visit would stand, when the paper gives none and no words for it.
    noDayGiven: "No day given",
    // Names a visit the paper gives neither a day nor a name ("Return to clinic in 3 months").
    followUp: "Follow-up visit",
    hereNothing: "You have this one. Nothing to add.",
    nothingTicked: "Nothing is ticked to add. Tick something, or keep the document.",
    // On the demo, which keeps no documents.
    nothingToTick: "Nothing is ticked to add.",
    nothingTickedDemo: "Nothing is ticked to add. Tick something.",
    onlyAdd: "Add {{count}}",
    onlyAdded: "{{count}} added",
    onlyUpdated: "{{count}} updated",
    // What a row does, under it.
    said: { new: "New", continue: "Continue", change: "Changed", stop: "Stop", hold: "On hold" },
    onHold: "The paper says to hold it for now",
    here: "Already here",
    hereLine: "Linked to this paper when ticked.",
    // On the card of one the group has, of which the paper says something else.
    hereYours: "Yours stays as it is. To change it, go to Medications.",
    linkThis: "Link this to the paper?",
    linkYes: "Yes, link it",
    // The same where the document isn't kept: nothing is saved.
    hereYes: "OK",
    hereStays: "Linked to this paper when ticked. Yours stays as it is: change it from Medications.",
    stopLine: "Stop it, as of {{day}}",
    stopSays: "{{name}} is in your medications. This paper says to stop it, as of {{day}}.",
    willStop: "Will stop, as of {{day}}",
    stopOther: "The paper says {{paper}}, yours is {{was}}",
    beside: "You also have {{name}}. Stop that one if this takes its place.",
    stoppedNew: "Saved as stopped.",
    nowSame: "Marked changed, and nothing new was read. Type what changed.",
    pick: "You have more than one of these. Pick which this is.",
    which: "Which one",
    // Asked of a value not read surely, over its printed line. `another`: none of those the group has.
    asks: {
      which: "Which of yours is it?",
      another: "A new one",
      once: "When was it given?",
      first: "When was the first dose?",
      last: "When was the last dose?",
      times: "When were the doses given?",
      from: "When did the stay start?",
      to: "When did the stay end?",
      when: "When is the visit?",
    },
    doses_one: "{{count}} dose",
    doses_other: "{{count}} doses",
    once: "Once, {{at}}",
    // How often a paper says it was given, and how: said here only, never saved.
    often: {
      once: "once",
      hours_one: "every hour",
      hours_other: "every {{count}} hours",
      hoursRange: "every {{from}} to {{to}} hours",
      minutes_one: "every minute",
      minutes_other: "every {{count}} minutes",
      days_one: "every day",
      days_other: "every {{count}} days",
      daily: "once a day",
      timesADay_one: "once a day",
      timesADay_other: "{{count}} times a day",
      nightly: "every night",
      asNeeded: "as needed",
    },
    how: {
      vein: "IV",
      mouth: "by mouth",
      skinUnder: "under the skin",
      muscle: "into a muscle",
      skinOn: "on the skin",
      inhaled: "inhaled",
      rectal: "rectal",
      tongueUnder: "under the tongue",
    },
    firstLast: "First {{first}}, last {{last}}",
    // In place of the doses, where the paper prints no whole day and time; `someUnlogged` beside doses that are logged.
    unlogged: "Doses not logged: no time was read",
    unloggedDay: "Doses not logged: the day is missing",
    someUnlogged: "Not logged, no whole time: {{at}}",
    // On an unticked row, in place of "Check this row".
    tickStop: "Tick to stop it",
    tickChange: "Tick to change it",
    noTime: "No whole time was read. Set one, or leave it empty.",
    noTimeDay: "The paper says {{day}}, with no time. Set both, or leave it empty.",
    noDay: "The day is missing. Add it, or leave it empty.",
    noDayOpen: "The day is missing. Set it in Day, or leave it as it is.",
    noDayEach: "The day is missing. Add it to each time, like {{example}}, or leave it as it is.",
    eitherDay: "It isn't clear which time the day goes with. Give each time its own day, like {{example}}.",
    lastDose: "Last dose before home",
    ontoHere: "Its doses go on {{name}}, which you have.",
    tag: "In hospital",
    tagOn: "Tag these “{{tag}}”",
    tagOnKind: "{{kind}}: tag these “{{tag}}”",
    amount: "Amount",
    route: "How given",
    every: "How often",
    first: "First dose",
    last: "Last dose",
    times: "Times",
    // One day for all the times that have none.
    doseDay: "Day",
    saved: "Paperwork saved",
    savedAdded_one: "Paperwork saved, {{count}} added",
    savedAdded_other: "Paperwork saved, {{count}} added",
    savedUpdated_one: "Paperwork saved, {{count}} updated",
    savedUpdated_other: "Paperwork saved, {{count}} updated",
    savedAddedUpdated: "Paperwork saved, {{added}} added, {{updated}} updated",
    // Choosing a paper's files from the scanner, where the camera reads none.
    pickTitle: "Add paperwork",
    pickLead: "Discharge papers, a doctor's orders, a visit's summary.",
    read: "Read it",
    reading: "Reading…",
    stillReading: "Still reading the files. Save when they are read.",
    // Under its files: the pages of a long one that weren't read at first, read on from there.
    pages: {
      others_one: "Read the other page",
      others_other: "Read the other {{count}} pages",
      // Where the file goes on past the last page that can be read.
      more_one: "Read {{count}} more page",
      more_other: "Read {{count}} more pages",
      started: "Reading the other pages…",
      reading: "Reading page {{page}} of {{pages}}…",
      sorting: "Putting it in order…",
      stop: "Stop",
      bar: "Pages read",
      all_one: "Read all of it.",
      all_two: "Read both pages.",
      all_other: "Read all {{count}} pages.",
      most: "That is the most it reads.",
      found_one: "{{count}} more found.",
      found_other: "{{count}} more found.",
      failed: "Couldn't read the other pages. Try again.",
      still: "Still reading. Save when it is read, or tap Stop.",
    },
  },
  label: {
    nameRead: "Read as “{{text}}”. Is it one of these?",
    nameReadOnly: "Read as “{{text}}”. Type the name if that's not right.",
    picks: "Nearest medicine names",
  },
});
