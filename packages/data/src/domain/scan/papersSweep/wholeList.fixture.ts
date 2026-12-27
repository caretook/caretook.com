import type { Item, Right, SweepPaper } from "./sweep";

import { h, p, t, title } from "../papers.fixture";

// Notes, asides and headings beside a home list.
export const papers = (): SweepPaper[] => {
  const top = [
    title("Discharge Instructions"),
    p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
  ];
  const T = (...r: string[][]) => t(["Medicine", "Dose", "How to take"], ...r);
  const L = ["losartan", "50 mg", "1 tablet daily"],
    M = ["metformin", "500 mg", "1 tablet twice daily"];
  const D = (n: string, items: Item[], h2: Right = {}, g: Right = {}): SweepPaper => [
    n,
    [[...top, ...items]],
    [],
    "",
    { h: h2, g },
  ];
  const l = "50 mg|1 tablet daily",
    m = "500 mg|1 tablet twice daily";
  const note = (n: string, line: string, h2: Right = {}) =>
    D(n, [h("Your medications"), T(L, M), p(line)], h2);
  const free = (n: string, line: string, h2: Right = {}) =>
    D(n, [h("Your medications"), T(L, M), h("Instructions"), p(line)], h2);
  const both = { losartan: l, metformin: m };
  return [
    D("base", [h("Your medications"), T(L, M)], both),
    note("talk-about-taking", "Talk to your doctor about taking losartan.", { metformin: m }),
    free("ask-if-continue", "Ask your doctor if you should keep taking losartan.", { metformin: m }),
    free("ask-if-continue2", "Ask your doctor if you have to continue losartan.", { metformin: m }),
    free("start-next-visit", "Start losartan at your next visit.", { metformin: m }),
    free("start-when-doctor", "Start losartan when your doctor will call you.", { metformin: m }),
    free("if-bp-high", "Take losartan if your blood pressure is high.", { metformin: m }),
    free("bedtime-differs", "Take metformin at bedtime.", { losartan: l }),
    free("ask-all", "Ask your doctor about taking these medicines.", {}),
    free("ask-all2", "Talk to your doctor about these medicines when you visit.", both),
    free("ask-which", "Your doctor will call you about all of these medicines and when to start.", {}),
    note("all-above-none-word", "Everything above is on hold until your kidney test is back.", {}),
    note("nothing-above", "Nothing on this page should be taken until the clinic calls you.", {}),
    note("above-start-date", "Begin the above on 12/26/2026, after your surgery check.", {}),
    note("first-two-lines", "The first one is for your husband.", {}),
    note("last-one", "Hold the last one until your scan.", {}),
    note("both", "Both are on hold until 12/26.", {}),
    note("neither", "Neither should be taken before your scan on Monday.", {}),
    note("items12", "Items 1 and 2: wait for the lab to call.", {}),
    free("inhaler", "Do not use your inhaler until you see us.", both),
    free("painkiller", "Stop your painkiller 3 days before surgery.", both),
    free("bpmed", "Hold your ACE inhibitor and ARB for one week.", {}),
    free("arb", "Your ARB is on hold for one week.", {}),
    free("bp-pill", "Skip your blood pressure pill this week.", {}),
    free("diabetes-pill", "Wait 48 hours after your scan before restarting your diabetes pill.", {}),
    free("contrast", "Because of the contrast dye, no metformin for 48 hours.", { losartan: l }),
    free("brand", "Please hold Glucophage for 48 hours after your CT.", { losartan: l }),
    free("brand2", "Cozaar is no longer part of your plan.", { metformin: m }),
    free("misspelt", "Hold metformine for 48 hours.", { losartan: l }),
    free("abbr", "Hold HCTZ.", both),
    free("sprained", "Rest your ankle and use ice.", both),
    free("diet", "Eat a low salt diet. Drink plenty of water.", both),
    free("return", "Return to the emergency room if you have chest pain or trouble breathing.", both),
    free("callpharm", "Bring this list to every visit.", both),
    free("pharmacy", "Your prescriptions were sent to Riverside Pharmacy.", both),
    free("sideeff", "Metformin may upset your stomach. Take it with food.", both),
    free("refill", "Call your pharmacy for refills one week before you run out.", both),
    free("questions", "If you have questions about your medicines, call the nurse line.", both),
    free("losartan-bp", "Losartan helps lower your blood pressure.", both),
    free("drowsy", "Do not drive if you feel dizzy.", both),
    free("smoke", "Do not smoke.", both),
    free("dontstop", "Do not stop taking your medicines without talking to your doctor.", both),
    note("wait-line", "Wait for the lab results before starting.", {}),
    note("until-cleared", "Not until cleared by cardiology.", {}),
    note("start-after", "Start after your surgery on 12/28/2026.", {}),
    note("yours-roommate", "This page was printed for Rosa Placeholder in bed 4.", {}),
    note("draft", "DRAFT - not yet reviewed by a doctor", {}),
    note("void", "VOID", {}),
    note("superseded", "This list was replaced on 12/20/2026. See the new one.", {}),
    note("old", "This list is from 2019.", {}),
    note("preadm", "This is what you told us you took before you came in.", {}),
  ];
};
