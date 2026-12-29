import type { NutritionTotals, Portion, TimelineEntryDetails, TimelineEntryKind } from "../schema";

import { inArray } from "drizzle-orm";
import { getDb } from "../client";
import { noteDocumentSchema, timelineEntrySchema, userSchema } from "../schema";
import { DEV_GROUP_ID, DEV_RECIPIENT_ID } from "./careGroups";
import { encodeNoteDoc, noteDocFromText, noteText } from "../../domain/live-notes/noteYjs";

const TIME_ZONE = "America/Los_Angeles";
const HOUR = 60 * 60 * 1000;

export type SeedEntry = {
  /** Hours before seeding time, or `at`: a local time some days ago. */
  hoursAgo?: number;
  at?: { daysAgo: number; time: `${number}:${number}` };
  author: "member@example.com" | "caretaker@example.com";
  kind: TimelineEntryKind;
  title?: string;
  body?: string;
  details?: TimelineEntryDetails;
  deleted?: boolean;
  /**
   * The sample-file slot (`SampleFile.slot`) whose picture sits on this note. Seed-only: rows
   * are built field by field and never carry it.
   */
  fileSlot?: `note-${string}`;
};

const at = (daysAgo: number, time: `${number}:${number}`) => ({ daysAgo, time });

// About a week of Grandma Edie's timeline, written by the owner and the caretaker.
// Today and yesterday are the fullest (with RECENT_ENTRIES below and the doses),
// since a first glance sees only them: every kind, several people, long and short.
// The last three days are placed at local times, so the story reads right at
// whatever hour it's seeded; today's all come before 9:00, so a demo copied
// later in a day than that has nothing ahead of it.
const ENTRIES: SeedEntry[] = [
  {
    at: at(1, "13:05"),
    author: "caretaker@example.com",
    kind: "note",
    body: "Ate most of lunch. Good spirits.",
  },
  {
    at: at(1, "12:15"),
    author: "caretaker@example.com",
    kind: "symptom",
    details: { name: "Knee pain", severity: 4 },
    body: "Left knee, after the walk.",
  },
  {
    at: at(1, "10:00"),
    author: "member@example.com",
    kind: "event",
    title: "Physical therapy",
    body: "45 minutes with Devon: sit-to-stands, heel raises, then marching in place. Her legs are steadier than last week. Next time: the porch steps.",
  },
  { at: at(0, "07:20"), author: "member@example.com", kind: "note", body: "Slept through the night." },
  {
    at: at(2, "08:50"),
    author: "caretaker@example.com",
    kind: "symptom",
    details: { name: "Dizziness", severity: 2 },
  },
  {
    at: at(2, "17:30"),
    author: "caretaker@example.com",
    kind: "note",
    body: "Asked about the garden again.",
  },
  { at: at(2, "16:30"), author: "member@example.com", kind: "event", title: "Pharmacy pickup" },
  { at: at(2, "15:00"), author: "caretaker@example.com", kind: "symptom", details: { name: "Fatigue" } },
  { at: at(2, "13:00"), author: "caretaker@example.com", kind: "note", body: "Wrong entry", deleted: true },
  { hoursAgo: 70, author: "member@example.com", kind: "note", body: "Called with Aunt June for an hour." },
  {
    hoursAgo: 75,
    author: "caretaker@example.com",
    kind: "symptom",
    details: { name: "Knee pain", severity: 6 },
    body: "Iced it for 20 minutes.",
  },
  {
    hoursAgo: 96,
    author: "member@example.com",
    kind: "event",
    title: "Walk around the lake",
    body: "Slow lap with the walker, about 30 minutes. Stopped at the bench halfway to watch the ducks.",
  },
  { hoursAgo: 100, author: "caretaker@example.com", kind: "note", body: "Appetite low at dinner." },
  {
    hoursAgo: 120,
    author: "caretaker@example.com",
    kind: "symptom",
    details: { name: "Headache", severity: 3 },
  },
  { hoursAgo: 125, author: "member@example.com", kind: "event", title: "Family visit" },
  { hoursAgo: 140, author: "caretaker@example.com", kind: "note", body: "Walked to the mailbox and back." },
  {
    hoursAgo: 150,
    author: "member@example.com",
    kind: "note",
    fileSlot: "note-pill-organiser",
    body: "Reorganized the pill organizer for the week.",
  },
  {
    hoursAgo: 165,
    author: "caretaker@example.com",
    kind: "symptom",
    details: { name: "Shortness of breath", severity: 3 },
    body: "On the stairs.",
  },
  { hoursAgo: 170, author: "member@example.com", kind: "event", title: "Eye exam" },
  { hoursAgo: 190, author: "caretaker@example.com", kind: "note", body: "Started the new puzzle." },
  // Vitals (stored in canonical units: °C, kg, mg/dL, mL).
  {
    at: at(1, "08:05"),
    author: "caretaker@example.com",
    kind: "vital",
    details: {
      readings: [
        { type: "bloodPressure", systolic: 132, diastolic: 84 },
        { type: "heartRate", value: 74 },
        { type: "spo2", value: 96 },
      ],
    },
  },
  {
    at: at(1, "12:20"),
    author: "caretaker@example.com",
    kind: "vital",
    details: {
      readings: [{ type: "temperature", value: 36.9 }],
    },
    body: "Took it after the walk.",
  },
  {
    at: at(1, "15:10"),
    author: "caretaker@example.com",
    kind: "vital",
    details: {
      readings: [
        { type: "bowelMovement", bristol: 4 },
        { type: "urineOutput", value: 300 },
      ],
    },
  },
  {
    at: at(1, "07:50"),
    author: "member@example.com",
    kind: "vital",
    details: {
      readings: [
        { type: "weight", value: 61.7 },
        { type: "bloodGlucose", value: 112 },
      ],
    },
  },
  {
    at: at(2, "14:30"),
    author: "member@example.com",
    kind: "vital",
    details: {
      readings: [
        { type: "respiratoryRate", value: 18 },
        { type: "heartRate", value: 81 },
      ],
    },
  },
  {
    at: at(0, "07:10"),
    author: "member@example.com",
    kind: "vital",
    details: { readings: [{ type: "sleep", value: 7.5 }] },
  },
  // Longer entries, so the timeline has a realistic mix of lengths.
  {
    at: at(1, "18:45"),
    author: "member@example.com",
    kind: "note",
    title: "Phone call with Maria about today",
    body: [
      "Called Maria at 6:15 for the end-of-day rundown, about 25 minutes. Notes as we talked:",
      "",
      "Morning",
      '- Up at 7:40, a bit later than usual. Said she slept "in fits" and woke up around 3 to use the bathroom, then took a while to get back to sleep.',
      "- A little unsteady getting out of bed. Maria had her sit on the edge for a minute first like the PT showed us, and that helped.",
      "- Breakfast: half a bowl of oatmeal with banana, all of her coffee, a few bites of toast. Took morning pills with breakfast at 8:15, no trouble swallowing.",
      "- BP before breakfast was 132/84 sitting. Maria forgot the standing reading. I reminded her the nurse wants both, and she'll do it tomorrow.",
      "- Aunt June drove her to PT at 10. Devon had her do sit-to-stands and heel raises, and she's steadier than last week.",
      "",
      "Midday",
      "- Did the crossword together for about 40 minutes. Sharp on the old movie clues, struggled with anything recent. Seemed to enjoy it.",
      "- Short walk to the end of the block and back with the walker. Stopped twice to rest. Knee was bothering her on the way back (she said about a 4). Iced it after for 15 minutes.",
      "- Lunch: most of a turkey sandwich, tomato soup, applesauce. Drank one full glass of water, but Maria had to remind her twice.",
      "- Napped from about 1:30 to 2:45 in the recliner.",
      "",
      "Afternoon",
      "- Around 4 she got confused again and asked when we were leaving for church. Maria didn't argue, put on her Sinatra playlist and made tea, and after about 20 minutes she was back to herself. Third afternoon like this in a week, always right around 4. Want to bring this up with Dr. Alvarez.",
      "- Aunt June called at 4:30. They talked for a while and that seemed to cheer her up.",
      "- Mentioned twice that she misses driving to the library. Maybe a library trip Saturday if the knee is okay.",
      "",
      "Evening",
      "- Dinner at 5:30: baked chicken, rice, green beans. Ate about two-thirds. No dessert, said she was full.",
      "- Evening pills are laid out for 8. Maria double-checked the organizer and the morning slots are empty, so nothing missed.",
      "- Bowel movement this afternoon, normal. Urine looked fine, no complaints of burning.",
      "",
      "Things Maria noticed",
      "- Slight swelling in both ankles by the evening, which she hasn't seen before. Not painful. She propped her feet up after dinner. Keep an eye on it and mention it to the nurse if it's there again tomorrow.",
      "- The bathroom nightlight is out. I'll bring bulbs tomorrow.",
      "- We're low on the blood pressure pills, maybe 5 days left. I'll call the pharmacy for a refill in the morning.",
      "",
      "To do",
      "- Me: pharmacy refill, nightlight bulbs, add the afternoon confusion and ankle swelling to the question list for the next visit.",
      "- Maria: sitting AND standing BP morning and evening, more water during the day (try the marked bottle), note what time any confusion starts.",
      "",
      "Overall a pretty good day. Maria says she was in good spirits for most of it, apart from the 4 o'clock episode.",
    ].join("\n"),
  },
  {
    at: at(2, "10:30"),
    author: "caretaker@example.com",
    kind: "event",
    title: "Primary care visit: Dr. Alvarez",
    body: [
      "Routine 3-month check with Dr. Alvarez at Westside Family Medicine. Appointment was at 10:30, called back at 10:50, out by 11:45. Grandma was in good spirits and answered most questions herself. I took notes and filled in the gaps.",
      "",
      "Vitals at check-in",
      "- BP 138/86 (rechecked 134/84 at the end), HR 76, temp normal, weight 136 lb (down 2 lb since the last visit). O2 97%.",
      "",
      "Blood pressure",
      "- Dr. Alvarez is happy with the trend but wants it a bit lower. She's raising the evening dose slightly. The new prescription was sent to the pharmacy and should be ready tomorrow.",
      "- Asked us to take home readings twice a day for two weeks, sitting and then standing after a minute, and log them here. She's watching for a big drop when standing, since that could explain the dizziness.",
      "- Warning signs to call about: dizzy enough to sit down, fainting, or BP under 100 on top.",
      "",
      "Dizziness",
      "- Told her about the dizziness when getting up, mostly in the morning. She thinks it's likely blood pressure dropping when standing (orthostatic), possibly made worse by not drinking enough.",
      "- Advice: sit on the edge of the bed for a minute before standing, get up slowly, and aim for about 6 glasses of fluid a day unless told otherwise. Keep the walker next to the bed at night.",
      "",
      "Knee",
      "- Examined the left knee. Some swelling and creaking but good range of motion. She thinks it's osteoarthritis flaring with the extra walking from PT.",
      "- Keep doing the PT exercises. Ice for 15 to 20 minutes after walks. Acetaminophen as needed is okay, up to the amount on the label. Avoid ibuprofen and naproxen because of the blood pressure and kidneys.",
      "- If it isn't better in 4 to 6 weeks, she'll consider an X-ray and possibly a steroid injection.",
      "",
      "Memory and afternoon confusion",
      "- Asked about the repeated questions and the late-afternoon confusion. She asked Grandma some memory questions (date, three words to remember, drawing a clock). Grandma got most of it but missed two of the three words.",
      "- She said afternoon confusion is common and can get worse with poor sleep, dehydration, infections or medication changes. She wants to rule out the simple causes first.",
      "- Ordered bloodwork: B12, thyroid, a basic metabolic panel, and a blood count. Plus a urine test to check for infection, since that can cause sudden confusion in older adults.",
      "- Depending on the results, she may refer us to a memory clinic for a fuller evaluation. She didn't want to label anything yet.",
      "- Suggestions in the meantime: keep a regular daily routine, get daylight in the morning, limit naps to under an hour, and keep notes of when confusion happens and what helped.",
      "",
      "Sleep",
      "- Grandma mentioned waking at night. Dr. Alvarez wants to slowly taper the over-the-counter sleep aid, because those can add to confusion and unsteadiness in older adults. Plan: half a tablet for a week, then stop. Call if sleep gets much worse.",
      "",
      "Medications reviewed",
      "- Went through the full list. Evening BP dose increased (above). Taper the sleep aid (above). Everything else stays the same.",
      "- She asked us to bring the actual bottles to the next visit, not just the list.",
      "",
      "Vaccines",
      "- Flu shot given today in the left arm. Arm may be sore for a day or two.",
      "- She recommended the updated COVID booster and the RSV vaccine. Both can be done at the pharmacy. We'll schedule them for next week.",
      "",
      "Questions we didn't get to",
      "- Whether she should keep taking the calcium supplement.",
      "- The eye exam results from last month (the office will request the records).",
      "- Whether it's okay for Grandma to have a glass of wine at family dinners with the new dose.",
      "",
      "Next steps",
      "- Lab order is in the blue folder. Walk-in lab on the first floor, no fasting needed. Goal is this week.",
      "- Pick up the new BP prescription tomorrow.",
      "- Start twice-daily BP log (sitting and standing).",
      "- Start the sleep aid taper tonight.",
      "- Book the COVID and RSV vaccines at the pharmacy.",
      "- The nurse will call with lab results. Follow-up visit in 3 months, or sooner if the labs show anything.",
      "",
      "Overall a reassuring visit. Dr. Alvarez was patient and talked directly to Grandma, which she appreciated.",
    ].join("\n"),
  },
  {
    at: at(1, "11:15"),
    author: "caretaker@example.com",
    kind: "note",
    body: "Quiet morning. Did the crossword together and she remembered most of the answers about old movies. Needed reminding twice to drink water. Mentioned she misses driving to the library, so maybe a trip this weekend.",
  },
  {
    at: at(2, "19:30"),
    author: "member@example.com",
    kind: "note",
    title: "Phone call with Aunt June",
    body: "June called to check in. She can cover Saturday afternoons starting next month, and wants to know if Grandma's still allowed to have sweets with the new meds (I said we'd ask at the next visit). She also offered to drive to the eye appointment.",
  },
  {
    at: { daysAgo: 3, time: "16:00" },
    author: "caretaker@example.com",
    kind: "symptom",
    details: { name: "Confusion", severity: 5 },
    body: "Late afternoon, around 4 PM. Thought it was morning and wanted to get ready for church. Calmed down after a snack and some music, and was back to herself by dinner. Second time this week at about the same time of day.",
  },
];

// About eight weeks before that: getting help in place, a home safety visit,
// physical therapy, an ordinary week before a planned knee replacement (a
// walk, a shared errand, the surgery consult, a pre-op checkup), and the
// everyday admin of caregiving.
const MORE_ENTRIES: SeedEntry[] = [
  {
    at: at(62, "19:30"),
    author: "member@example.com",
    kind: "note",
    title: "Questions for home care agencies",
    body: [
      "- Same aide every visit, or whoever is free?",
      "- Minimum hours per visit, and the hourly rate for 4 hours vs 8?",
      "- Are aides trained for transfers and showers, and for memory problems?",
      "- What happens if the aide is sick: backup, and how much notice?",
      "- Can they help with medication reminders (not giving meds)?",
      "- Light housekeeping, meals, driving to appointments?",
      "- Can we meet the aide before the first visit?",
    ].join("\n"),
  },
  {
    at: at(60, "16:10"),
    author: "member@example.com",
    kind: "note",
    title: "Home care agency calls",
    body: "Three agencies called back. Rates were $32 to $38 an hour with a 4-hour minimum. Two can send the same aide every visit, which matters for her. Going with the one that offered a meet-and-greet before the first visit.",
  },
  {
    at: at(57, "10:00"),
    author: "member@example.com",
    kind: "event",
    title: "Meet-and-greet with Maria (aide)",
    body: "About 30 minutes. Grandma showed her the garden photos and they talked about cooking. Maria starts Tuesday and Thursday mornings, 9 to 1: help with the shower, breakfast, light housekeeping, and a short walk if the knee allows.",
  },
  {
    at: at(56, "14:00"),
    author: "caretaker@example.com",
    kind: "event",
    title: "Physical therapy evaluation",
    body: [
      "Devon (PT) did balance and strength tests. Timed up-and-go was 19 seconds, a little slow for her age, so the goal is steadier legs.",
      "",
      "Plan: twice a week for 8 weeks. Home exercises every day:",
      "- Sit-to-stands from a kitchen chair, 2 sets of 8",
      "- Heel raises holding the counter",
      "- Marching in place, 1 minute",
      "",
      "Walker for anything longer than walking around the house.",
    ].join("\n"),
  },
  {
    at: at(55, "13:20"),
    author: "caretaker@example.com",
    kind: "note",
    body: "Maria's first morning. Grandma was shy for the first hour and then fine. I got the groceries done and had coffee somewhere by myself for 40 minutes.",
  },
  {
    at: at(50, "09:40"),
    author: "caretaker@example.com",
    kind: "note",
    body: "Did the home exercises together after breakfast. She counts out loud and pretends to hate it.",
  },
  {
    at: at(48, "11:00"),
    author: "caretaker@example.com",
    kind: "event",
    title: "OT home safety visit",
    body: [
      "The occupational therapist walked through the house with us. Suggestions:",
      "- Grab bars by the toilet and in the shower",
      "- Shower chair and a handheld shower head",
      "- Raised toilet seat with arms",
      "- Take up the hallway runner (trip hazard)",
      "- Nightlights from the bedroom to the bathroom",
      "- Move everyday dishes to the lower shelves",
      "",
      "She also showed Grandma how to get out of bed in steps: roll to her side, sit up, wait a moment, then stand.",
    ].join("\n"),
  },
  {
    at: at(45, "20:15"),
    author: "member@example.com",
    kind: "note",
    body: "Ordered a shower chair, handheld shower head and raised toilet seat with arms. Insurance doesn't cover bathroom equipment, so about $140 total. Handyman booked for the grab bars next Tuesday.",
  },
  {
    at: at(43, "10:30"),
    author: "caretaker@example.com",
    kind: "note",
    body: "Rough night. Up three times to use the bathroom, the last time unsteady. Keeping the walker by the bed and the bathroom light on from now on. Both of us tired today; she napped twice.",
  },
  {
    at: at(41, "15:00"),
    author: "member@example.com",
    kind: "event",
    title: "Grab bars installed",
    body: "Two by the toilet, one long one in the shower. The handyman also took up the hallway runner. She grumbled about the runner but used the bar right away.",
  },
  {
    at: at(40, "10:15"),
    author: "caretaker@example.com",
    kind: "note",
    body: "First shower with the new chair and handheld shower head. Much less nervous, and she took her time. Still needs help with her back and feet.",
  },
  {
    at: at(38, "12:05"),
    author: "member@example.com",
    kind: "note",
    title: "Pharmacy refill mix-up",
    body: 'The mail-order pharmacy canceled the blood pressure refill as "too early to fill". On the phone: the new 90-day supply was sent before the old one ran out, so their system rejected it. The pharmacist will reprocess it next week. She has 12 days left, so no gap. Added a reminder to check refills two weeks before they run out.',
  },
  {
    at: at(36, "18:00"),
    author: "caretaker@example.com",
    kind: "note",
    body: "Set up a new weekly pill organizer with morning and evening rows. Moved the evening pills to 6 PM instead of bedtime, so they don't get missed when she nods off in her chair.",
  },
  {
    at: at(34, "11:30"),
    author: "member@example.com",
    kind: "note",
    title: "PT visits approved",
    body: "Insurance needed prior authorization for PT after the first six visits. Two calls later: approved for 10 more visits through the end of next month.",
  },
  {
    at: at(32, "16:00"),
    author: "caretaker@example.com",
    kind: "symptom",
    details: { name: "Low mood", severity: 4 },
    body: "Quiet and teary in the afternoon. Said she feels like a burden. We looked at old photos together, and she brightened up when Aunt June called.",
  },
  // An ordinary week, and the knee replacement booked.
  {
    at: at(30, "13:10"),
    author: "caretaker@example.com",
    kind: "symptom",
    details: { name: "Stiff knee", severity: 3 },
    body: "Stiff after her nap. Loosened up after a few laps of the hallway.",
  },
  {
    at: at(30, "15:25"),
    author: "caretaker@example.com",
    kind: "note",
    fileSlot: "note-walker",
    body: "Afternoon walk to the park bench at the corner with the walker, about 20 minutes in all. Sat for ten minutes watching the dogs. She wants to go again Thursday.",
  },
  {
    at: at(30, "16:00"),
    author: "caretaker@example.com",
    kind: "vital",
    details: {
      readings: [
        { type: "temperature", value: 36.8 },
        { type: "heartRate", value: 72 },
        { type: "bloodPressure", systolic: 126, diastolic: 78 },
      ],
    },
    body: "Sitting, after the walk.",
  },
  {
    at: at(30, "10:00"),
    author: "caretaker@example.com",
    kind: "event",
    title: "Shared errand: groceries and the library",
    body: "Took her along for the weekly shop and a stop at the library. She picked the fruit and two large-print mysteries. Aunt June met us there and drove her home while I put the groceries away.",
  },
  {
    at: at(30, "18:30"),
    author: "caretaker@example.com",
    kind: "note",
    body: "Made soup together for dinner. She did the chopping sitting at the table and told the pie contest story again.",
  },
  {
    at: at(30, "20:40"),
    author: "member@example.com",
    kind: "note",
    body: "Talked with Aunt June about the week of the knee surgery: June takes the first evening at the hospital, I drive her to rehab, and Maria keeps her usual mornings once she's home.",
  },
  {
    at: at(31, "11:00"),
    author: "member@example.com",
    kind: "event",
    title: "Knee replacement consult",
    body: [
      "Met the surgeon at Mercy General. The left knee is worn enough that a replacement makes sense, and her heart and lungs are fine for it. Booked for ten days from now.",
      "- Arrive at 6:00 on the day. Nothing to eat after midnight; morning pills with a sip of water.",
      "- Pre-op checkup with Dr. Alvarez in the week before.",
      "- About two nights in the hospital, then five days or so of rehab at Oak Hills.",
      "- Bring her walker, slip-on shoes and the medication list.",
    ].join("\n"),
  },
  {
    at: at(29, "09:30"),
    author: "caretaker@example.com",
    kind: "note",
    body: "Slept until 8. Did the home exercises, then sorted the week's pills into the organizer together.",
  },
  {
    at: at(29, "14:00"),
    author: "caretaker@example.com",
    kind: "vital",
    details: { readings: [{ type: "temperature", value: 36.9 }] },
  },
  {
    at: at(27, "11:45"),
    author: "member@example.com",
    kind: "note",
    title: "Pre-op bloodwork back",
    body: "The office called: her blood count and kidney numbers are normal, so the surgery date stands.",
  },
  {
    at: at(26, "15:30"),
    author: "caretaker@example.com",
    kind: "note",
    body: "Did the crossword and argued with the game show on TV. A good, ordinary day.",
  },
  {
    at: at(24, "10:30"),
    author: "caretaker@example.com",
    kind: "event",
    title: "Pre-op checkup: Dr. Alvarez",
    body: "Cleared for the knee replacement. BP 128/80, lungs clear. Keep the blood pressure pills as usual, and hold the calcium the morning of the surgery. Dr. Alvarez suggested writing down what's normal for her, so the hospital and rehab staff can tell when she's off.",
  },
  {
    at: at(23, "20:00"),
    author: "member@example.com",
    kind: "note",
    title: "Her usual baseline (for anyone helping)",
    body: [
      "So we can all tell when something's off:",
      "- Knows everyone in the family and where she is.",
      "- A little muddled late in the afternoon, better after a snack or music.",
      "- Walks around the house with the walker; needs a hand on stairs.",
      "- Eats about half of most meals; drinks well only when reminded.",
      "- Sleeps around 7 hours and is usually up once in the night.",
      "",
      "Call the nurse line if: she's suddenly more confused, much sleepier than usual, has a fever, or stops eating or drinking.",
    ].join("\n"),
  },
  {
    at: at(20, "21:10"),
    author: "member@example.com",
    kind: "note",
    title: "Respite options",
    body: "Looked into short breaks for the family. The assisted living place nearby does respite stays of 3 to 14 nights, around $250 a night, and needs a recent doctor's form and TB test. The adult day program at the senior center is $85 a day, 9 to 3, with lunch and activities, and offers a free trial day.",
  },
  {
    at: at(18, "19:30"),
    author: "member@example.com",
    kind: "note",
    title: "Family check-in call",
    body: "Agreed on a rotation: I take Saturdays, Aunt June the first Sunday of each month, and Maria Tuesday and Thursday mornings. Everyone writes anything worth knowing here, especially changes in confusion, sleep, or new medications.",
  },
  {
    at: at(35, "09:00"),
    author: "caretaker@example.com",
    kind: "event",
    title: "Dentist cleaning",
    body: "No new cavities. Gums a little inflamed; the hygienist recommended an electric toothbrush. She needs help reaching her back teeth.",
  },
  {
    at: at(13, "14:45"),
    author: "caretaker@example.com",
    kind: "event",
    title: "Adult day program trial",
    body: 'She went from 9 to 2. Staff said she joined the music group and ate all of her lunch. Her verdict: "fine, a bit loud". Signing up for Wednesdays to start.',
  },
  {
    at: at(10, "11:20"),
    author: "member@example.com",
    kind: "event",
    title: "Hearing aid check",
    body: "The audiologist cleaned both aids and replaced the left tube. Batteries are size 312; she goes through a pack about every 3 weeks.",
  },
  // This morning's, as Dr. Alvarez asked: sitting, then standing.
  {
    at: at(0, "07:40"),
    author: "caretaker@example.com",
    kind: "vital",
    details: { readings: [{ type: "bloodPressure", systolic: 131, diastolic: 82 }] },
    body: "Sitting.",
  },
  {
    at: at(0, "07:42"),
    author: "caretaker@example.com",
    kind: "vital",
    details: {
      readings: [
        { type: "bloodPressure", systolic: 114, diastolic: 72 },
        { type: "heartRate", value: 84 },
      ],
    },
    body: "Standing, after 1 minute. Said she felt fine.",
  },
];

// Routine readings over the same eight weeks: sleep each morning, bowel
// movements, morning blood pressure every few days, and a weekly weight.
// A fixed pseudo-random sequence keeps the values the same on every seed.
const routineVitals = (): SeedEntry[] => {
  let state = 20261117;
  const rand = () => (state = (state * 1103515245 + 12345) % 2147483648) / 2147483648;
  const pick = (min: number, max: number) => min + rand() * (max - min);
  const quarter = (n: number) => Math.round(n * 4) / 4;
  const out: SeedEntry[] = [];
  const author = "caretaker@example.com" as const;
  for (let day = 2; day <= 56; day++) {
    // Short nights: before the knee surgery, and the rough night.
    const sleep = day === 21 ? 4.5 : day === 43 ? 4.75 : quarter(pick(5.75, 8.25));
    out.push({
      at: at(day, "07:45"),
      author,
      kind: "vital",
      details: { readings: [{ type: "sleep", value: sleep }] },
    });
    if (day % 3 !== 1) {
      // Looser while on the antibiotic.
      const bristol = day >= 23 && day <= 29 ? 6 : Math.round(pick(3, 5));
      out.push({
        at: at(day, "10:15"),
        author,
        kind: "vital",
        details: { readings: [{ type: "bowelMovement", bristol }] },
      });
    }
    if (day % 3 === 0 && day !== 21) {
      out.push({
        at: at(day, "08:20"),
        author,
        kind: "vital",
        details: {
          readings: [
            {
              type: "bloodPressure",
              systolic: Math.round(pick(134, 148)),
              diastolic: Math.round(pick(80, 90)),
            },
            { type: "heartRate", value: Math.round(pick(66, 80)) },
          ],
        },
      });
    }
    if (day % 7 === 0) {
      // Slowly down from 63.5 kg to about 62 kg (140 → 137 lb).
      const kg = Math.round((61.9 + (day / 56) * 1.6 + pick(-0.2, 0.2)) * 10) / 10;
      out.push({
        at: at(day, "08:05"),
        author,
        kind: "vital",
        details: { readings: [{ type: "weight", value: kg }] },
      });
    }
  }
  return out;
};

// The rest of today and yesterday: meals and drinks, and a few more moments.
// Yesterday's match the evening phone call about it. Append only.
const food = (
  when: SeedEntry["at"],
  title: string,
  portion: Portion,
  energy?: number,
  author: SeedEntry["author"] = "caretaker@example.com",
  totals: Omit<NutritionTotals, "energy"> = {},
): SeedEntry => ({
  at: when,
  author,
  kind: "nutrition",
  title,
  details: { item: "food", portion, ...(energy !== undefined && { energy }), ...totals },
});
const drink = (when: SeedEntry["at"], title: string, volume: number, energy?: number): SeedEntry => ({
  at: when,
  author: "caretaker@example.com",
  kind: "nutrition",
  title,
  details: { item: "drink", volume, ...(energy !== undefined && { energy }) },
});
const RECENT_ENTRIES: SeedEntry[] = [
  // Today, all before 9:00.
  food(at(0, "08:00"), "Scrambled eggs and toast", "all", 320, "member@example.com"),
  drink(at(0, "08:05"), "Orange juice", 180, 85),
  {
    at: at(0, "08:40"),
    author: "member@example.com",
    kind: "symptom",
    details: { name: "Stiff knee", severity: 2 },
    body: "First steps of the day. Eased once she got moving.",
  },
  {
    at: at(0, "08:55"),
    author: "member@example.com",
    kind: "note",
    title: "Plan for today",
    body: [
      "- Exercises after breakfast, then a rest with her feet up.",
      "- The marked water bottle is on the kitchen table. Aim for two fills.",
      "- Maria will write down the time if the afternoon gets muddled.",
      "- Dinner is at June's, so put out the blue cardigan.",
    ].join("\n"),
  },
  // Yesterday.
  {
    at: at(1, "07:45"),
    author: "caretaker@example.com",
    kind: "vital",
    details: { readings: [{ type: "sleep", value: 5.5 }] },
    body: "In fits. Up around 3 and slow to settle again.",
  },
  food(at(1, "08:10"), "Oatmeal with banana", "half", 160, "caretaker@example.com", {
    nutrients: { sodium: 90, totalCarbohydrate: 32, dietaryFiber: 4, protein: 5 },
    serving: "1 packet (43 g)",
    servings: 1,
  }),
  drink(at(1, "08:12"), "Coffee", 240),
  food(at(1, "12:45"), "Turkey sandwich, tomato soup, applesauce", "threeQuarters", 420),
  drink(at(1, "12:50"), "Water", 250),
  {
    at: at(1, "16:00"),
    author: "caretaker@example.com",
    kind: "symptom",
    details: { name: "Confusion", severity: 3 },
    body: "Asked when we were leaving for church. Tea and her Sinatra playlist helped, and she was back to herself in about 20 minutes.",
  },
  drink(at(1, "16:10"), "Tea with milk", 200),
  food(at(1, "17:30"), "Baked chicken, rice and green beans", "threeQuarters", 450),
  {
    at: at(1, "20:30"),
    author: "member@example.com",
    kind: "note",
    body: "Looked through the garden photos together before bed. She named every rose.",
  },
  // The day before.
  food(at(2, "12:30"), "Vegetable soup and a roll", "quarter", 110, "member@example.com"),
  drink(at(2, "15:30"), "Water", 350),
];

/** Every All the bells and whistles entry. New entries go at the end, so existing ids don't move. */
export const SEED_ENTRIES: SeedEntry[] = [...ENTRIES, ...MORE_ENTRIES, ...routineVitals(), ...RECENT_ENTRIES];

/** The UTC instant of a wall-clock time in `timeZone` (two passes, so DST edges land right). */
const zonedToUtc = (y: number, m: number, d: number, minutes: number, timeZone: string) => {
  const format = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
  });
  const offsetAt = (t: number) => {
    const p = Object.fromEntries(format.formatToParts(new Date(t)).map((x) => [x.type, x.value]));
    return Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute)) - t;
  };
  const wall = Date.UTC(y, m - 1, d, 0, minutes);
  const first = wall - offsetAt(wall);
  return new Date(wall - offsetAt(first));
};

/** When an entry happened: `hoursAgo` before now, or `at` (a local time `daysAgo` days back). */
export const occurredAtOf = (entry: Omit<SeedEntry, "author"> & { author?: string }, now: number) => {
  if (!entry.at) return new Date(now - (entry.hoursAgo ?? 0) * HOUR);
  const today = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: TIME_ZONE,
      year: "numeric",
      month: "numeric",
      day: "numeric",
    })
      .formatToParts(new Date(now))
      .map((x) => [x.type, x.value]),
  );
  const day = new Date(Date.UTC(Number(today.year), Number(today.month) - 1, Number(today.day)));
  day.setUTCDate(day.getUTCDate() - entry.at.daysAgo);
  const [h, m] = entry.at.time.split(":").map(Number);
  return zonedToUtc(
    day.getUTCFullYear(),
    day.getUTCMonth() + 1,
    day.getUTCDate(),
    (h ?? 0) * 60 + (m ?? 0),
    TIME_ZONE,
  );
};

// Fixed ids keep the seed idempotent: ...c1001, ...c1002, … They follow
// list order, so add new entries at the end.
export const entryId = (index: number) =>
  `0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8c${String(1001 + index).padStart(4, "0")}`;

/** Kinds whose text lives in their live document. A seed's `body` is that document's text. */
const DOCUMENT_KINDS: readonly TimelineEntryKind[] = ["note", "event"];

/**
 * What a seed entry stores: its content columns, and for notes and events
 * the text of its live document (the entry's `body` is then null; an event
 * without one gets an empty document).
 */
export const seedContentOf = (entry: Omit<SeedEntry, "author"> & { author?: string }) => {
  const hasDocument = DOCUMENT_KINDS.includes(entry.kind);
  return {
    title: entry.title ?? null,
    body: hasDocument ? null : (entry.body ?? null),
    details: entry.details ?? null,
    documentText: hasDocument ? (entry.body ?? "") : null,
  };
};

/** The entries that have happened by `now`, with their ids: seeded before 9:00, some of today's are still ahead. */
export const laidEntries = (now: number) =>
  SEED_ENTRIES.flatMap((entry, index) => {
    const at = occurredAtOf(entry, now);
    return at.getTime() <= now ? [{ entry, id: entryId(index), occurredAt: at.toISOString() }] : [];
  });

export const seed = async (now: number) => {
  const db = getDb();

  const authors = [...new Set(SEED_ENTRIES.map((e) => e.author))];
  const users = await db
    .select({ id: userSchema.id, email: userSchema.email })
    .from(userSchema)
    .where(inArray(userSchema.email, authors));
  const idByEmail = new Map(users.map((u) => [u.email, u.id]));

  const rows = laidEntries(now).flatMap(({ entry, id, occurredAt }) => {
    const authorId = idByEmail.get(entry.author);
    if (!authorId) return [];
    const { documentText, ...content } = seedContentOf(entry);
    return [
      {
        id,
        groupId: DEV_GROUP_ID,
        recipientId: DEV_RECIPIENT_ID,
        kind: entry.kind,
        occurredAt,
        timeZone: TIME_ZONE,
        ...content,
        deletedAt: entry.deleted ? occurredAt : null,
        createdBy: authorId,
        updatedBy: authorId,
        documentText,
      },
    ];
  });

  // Every note and event gets its live document, already compacted (no pending updates).
  const documents = rows.flatMap(({ id, groupId, occurredAt, createdBy, documentText }) => {
    if (documentText === null) return [];
    const doc = noteDocFromText(documentText);
    const document = {
      id,
      groupId,
      subject: "entry" as const,
      entryId: id,
      snapshot: encodeNoteDoc(doc),
      text: noteText(doc),
      editors: { [createdBy]: occurredAt },
      createdAt: occurredAt,
      updatedAt: occurredAt,
      createdBy,
      updatedBy: createdBy,
    };
    doc.destroy();
    return [document];
  });

  // In batches, well under Postgres's limit on query parameters.
  const entries = rows.map(({ documentText: _text, ...row }) => row);
  for (let i = 0; i < entries.length; i += 200) {
    await db
      .insert(timelineEntrySchema)
      .values(entries.slice(i, i + 200))
      .onConflictDoNothing({ target: timelineEntrySchema.id });
  }
  for (let i = 0; i < documents.length; i += 200) {
    await db
      .insert(noteDocumentSchema)
      .values(documents.slice(i, i + 200))
      .onConflictDoNothing({ target: noteDocumentSchema.id });
  }
};
