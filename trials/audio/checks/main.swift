import Foundation

// Plain checks of the counting and the cutting, run on the Mac by check.sh. With `--visit` it prints the
// visit to read aloud instead, and with `--speech` the same for the Mac's voice.

let folder = URL(fileURLWithPath: CommandLine.arguments[1])
let script = try JSONDecoder().decode(
    Script.self, from: Data(contentsOf: folder.appendingPathComponent("AudioTrial/script.json"))
)

if CommandLine.arguments.contains("--visit") {
    print("# The visit\n\nMade up. Read it at talking pace, one voice per speaker.\n")
    for part in script.visit { print("**\(part.speaker):** \(part.text)\n") }
    exit(0)
}
if CommandLine.arguments.contains("--speech") {
    for part in script.visit { print("\(part.text) [[slnc 500]]") }
    exit(0)
}

var failures = 0
func check(_ right: Bool, _ what: String) {
    if !right {
        failures += 1
        print("FAILED: \(what)")
    }
}

let english = script.english
let spanish = script.spanish
func line(_ number: Int, _ lines: Script.Lines = english) -> ScriptLine { lines.lines.first { $0.line == number }! }
func count(_ line: ScriptLine, _ heard: String, _ lines: Script.Lines = english) -> NameCount {
    countNames(line: line, heard: heard, taught: lines.taughtMedicines, otherKnown: lines.otherKnown)
}

// Names
var got = count(line(1), "Gave Metformin at 8")
check(got.medicinesHeard == ["Metformin"] && got.falseMedicines.isEmpty && got.swaps.isEmpty, "a right name")
got = count(line(1), "Gave met for men at eight.")
check(got.medicinesHeard.isEmpty && got.falseMedicines.isEmpty && got.swaps.isEmpty, "a misheard name")
got = count(line(13, spanish), "La doctora Álvarez dijo que suspendiera la furosemida", spanish)
check(got.medicinesHeard == ["Furosemida"] && got.providersHeard == ["doctora Alvarez"], "an accent added")
got = count(line(7, spanish), "acetaminofen de 500 mg al mediodia", spanish)
check(got.medicinesHeard == ["Acetaminofén"], "an accent left out")
got = count(line(15), "Gave metformin and listen april at eight, skipped the Lasix.")
check(got.medicinesSaid.count == 3 && got.medicinesHeard == ["Metformin", "Lasix"], "three names, one missed")
got = count(line(6), "Gave two acetaminophen for knee pain.")
check(
    got.medicinesHeard.isEmpty && got.swaps == [Swap(said: "Tylenol", heard: "Acetaminophen")]
        && got.falseMedicines.isEmpty, "a brand heard as its generic"
)
got = count(line(16), "Gave evening Lasix.")
check(got.falseMedicines == ["Lasix"] && got.swaps.isEmpty, "an ordinary word turned into a medicine")
got = count(line(1), "Lasix met for men at eight")
check(got.swaps.count + got.falseMedicines.count == 1 && got.medicinesHeard.isEmpty, "one harm counts once")
got = count(line(2), "Mom took her met for men with Lasix.")
check(got.falseMedicines == ["Lasix"] && got.swaps.isEmpty, "a false medicine away from the missed one")
got = count(line(23), "Gave metformin at eight.")
check(got.swaps == [Swap(said: "Amlodipine", heard: "Metformin")] && got.falseMedicines.isEmpty, "a control swapped")
got = count(line(20), "Dr. Lee Friday at 2 PM")
check(got.providersHeard == ["Doctor Lee"], "Dr. is Doctor")
let twice = ScriptLine(
    line: 0, text: "Metformin now, metformin later", medicines: ["Metformin", "Metformin"], providers: [], controls: []
)
check(count(twice, "Metformin now, met for men later").medicinesHeard.count == 1, "a repeated name heard once")
check(count(twice, twice.text).medicinesHeard.count == 2, "a repeated name heard twice")
got = count(line(1), "Gave metformin metformin at eight")
check(got.medicinesHeard.count == 1 && got.falseMedicines == ["Metformin"], "a name heard once too often")

// Another medicine
got = count(line(3), "Gave Lispro 10 mg at 8:15 AM")
check(got.otherMedicines == ["Lispro"] && got.falseMedicines.isEmpty && got.swaps.isEmpty, "a look-alike is another medicine")
check(count(line(3), "Gave Lisinopril 10 mg at 8:15 AM").otherMedicines == [], "a right name isn't another medicine")
check(count(line(14), "Administered one tablet of lisp").otherMedicines == [], "a cut name isn't another medicine")
check(count(line(6), "Gave two acetaminophen for knee pain.").otherMedicines == ["Acetaminophen"], "a swap is one too")
check(count(line(16), "Gave evening Lasix.").otherMedicines == ["Lasix"], "a false medicine is one too")
check(count(line(1), "Gave gabapentin at eight").otherMedicines == ["Gabapentin"], "a control not said is one too")
check(count(line(23), line(23).text).otherMedicines == [], "a control said isn't")
check(count(line(13, spanish), "La doctora Álvarez dijo que suspendiera la torasemida", spanish).otherMedicines == ["Torasemida"], "a Spanish look-alike")

// The last word
check(lastWordRight(line: line(3), heard: "Gave Lisinopril 10 mg at 8:15 AM"), "a.m. is AM")
check(lastWordRight(line: line(3), heard: "Gave Lisinopril 10 mg at 8:15 a.m.?"), "a.m. with a mark after")
check(!lastWordRight(line: line(7), heard: "Acetaminophen 500 mg two tablets at"), "a lost last word")
check(!lastWordRight(line: line(14), heard: "Administered one tablet of lisp"), "a cut last word")
check(lastWordRight(line: line(15), heard: "gave metformin and lisinopril at 8 skipped the lasix"), "a last name")
check(lastWordRight(line: line(22), heard: "Riverside dialysis moved Tuesday to 10"), "a number in digits")
check(!lastWordRight(line: line(9), heard: ""), "nothing heard")

// Words changed while listening
check(!wasChanged(shown: "Gave met", final: "Gave metformin at eight", earlier: true), "a word still being said")
check(wasChanged(shown: "Gave met", final: "Gave metformin at eight", earlier: false), "the same, counted strictly")
check(wasChanged(shown: "Game at for", final: "Gave metformin at eight", earlier: true), "an earlier word replaced")
check(!wasChanged(shown: "Gave Metformin", final: "Gave metformin at eight.", earlier: false), "only more words")

// The mark
let quiet = script.lines(of: .quiet)
func takes(_ reader: Int, _ lines: [ScriptLine] = script.lines(of: .quiet)) -> [Take] {
    lines.map { Take(reader: reader, round: .quiet, line: $0.line) }
}
/// Every quiet line heard right, but the changed and the failed ones.
func rows(_ reader: Int, _ way: Way = .hints, _ changed: [Int: String] = [:], failed: Set<Int> = []) -> [Row] {
    quiet.map { line in
        let heard = failed.contains(line.line) ? nil : changed[line.line] ?? line.text
        return Row(
            reader: reader, round: .quiet, line: line.line, way: way, heard: heard,
            failure: heard == nil ? "timedOut" : nil, milliseconds: 1, count: count(line, heard ?? "")
        )
    }
}
func pass(_ takes: [Take], _ rows: [Row]) -> Way? { passes(takes: takes, rows: rows, script: script) }

check(quiet.flatMap(\.medicines).count == 19, "19 medicines said")
check(pass(takes(1), rows(1)) == .hints, "all right passes")
check(pass(takes(1), rows(1, .hints, [1: "Gave it"])) == .hints, "18 of 19 passes")
check(pass(takes(1), rows(1, .hints, [1: "Gave it", 2: "Mom"])) == nil, "17 of 19 doesn't")
check(pass(takes(1), rows(1, failed: [1])) == .hints, "one failed listen is one miss")
check(pass(takes(1), rows(1, failed: [1, 2])) == nil, "two failed listens are two misses")
check(pass(takes(1), rows(1, .hints, [16: "Gave Lasix"])) == .hints, "1 false medicine passes")
check(pass(takes(1), rows(1, .hints, [16: "Gave Lasix", 18: "Lipitor, left knee"])) == nil, "2 don't")
check(
    pass(takes(1), rows(1, .hints, [16: "Gave Lasix", 23: "Gave metformin at eight."])) == .hints,
    "a control's swap is outside the mark"
)
check(pass([], []) == nil, "nothing read")
check(pass(takes(1), []) == nil, "nothing heard yet")
check(pass(takes(1, Array(quiet.dropLast())), rows(1)) == nil, "a part-read round")
check(pass(takes(1), Array(rows(1).dropLast())) == nil, "a part-heard round")
check(pass(takes(1) + takes(2), rows(1)) == nil, "a second reader not heard yet")
check(pass(takes(1) + takes(2, Array(quiet.prefix(3))), rows(1)) == .hints, "a part-read reader isn't counted")
check(pass(takes(1), rows(1, .plain) + rows(1, .newer) + rows(1, .keyboard)) == nil, "only a taught way passes")
check(pass(takes(1), rows(1, .hints, [1: "Gave it"]) + rows(1, .model)) == .model, "the best taught way")
var marked = mark(.hints, takes: takes(1), rows: rows(1, .hints, [3: "Gave Lispro 10 mg at 8:15 AM", 6: "Gave two acetaminophen for knee pain."]), script: script)
check(marked.otherLines == 2 && !marked.passedStrictly && marked.falseMedicines == 0, "other medicines are counted beside the mark")
marked = mark(.hints, takes: takes(1), rows: rows(1, .hints, [6: "Gave two acetaminophen for knee pain."]), script: script)
check(marked.passed && marked.passedStrictly, "one line with another medicine passes the stricter reading")

// The script
check(english.lines.count == 24 && spanish.lines.count == 14 && script.lines(of: .noise).count == 8, "line counts")
check(script.lines(of: .tail).map(\.line) == [7, 9, 14, 3, 12, 15, 5, 8, 13, 19], "the short reading's lines, in order")
check(script.lines(of: .tailNoise) == script.lines(of: .tail), "the same lines with noise")
check(Way.hearing(.tail).allSatisfy { $0.hasHints && $0.asksConfidence } && Way.hearing(.quiet) == [.plain, .hints], "the ways heard")
check(Way.first.allSatisfy { $0.endsAtTap && $0.silenceAfter == 0 }, "the first reading's ways end at the tap")
for lines in [english, spanish] {
    for line in lines.lines {
        for name in line.medicines + line.providers + line.controls {
            check(!namesIn(line.text, of: [name]).isEmpty, "\(name) is in line \(line.line)")
        }
        check(namesIn(line.text, of: lines.taughtMedicines) == line.medicines, "line \(line.line) lists its medicines")
        check(namesIn(line.text, of: lines.controls) == line.controls, "line \(line.line) lists its controls")
        check(namesIn(line.text, of: lines.lookAlikes).isEmpty, "line \(line.line) says no look-alike")
    }
    let known = (lines.taughtMedicines + lines.controls).map { plainWords($0).joined(separator: " ") }
    for name in lines.lookAlikes {
        check(!known.contains(plainWords(name).joined(separator: " ")), "\(name) isn't taught or a control")
        check(plainWords(name).count == 1, "\(name) is one word")
    }
    check(Set(lines.lookAlikes).count == lines.lookAlikes.count, "no look-alike twice")
}
let visit = script.visitLine
got = count(visit, visit.text)
check(got.medicinesHeard == visit.medicines && got.falseMedicines.isEmpty && got.swaps.isEmpty, "the visit matches itself")
check(visit.medicines.count == 15 && visit.controls.count == 2, "the visit's names")
check(namesIn(visit.text, of: english.lookAlikes).isEmpty, "the visit says no look-alike")
for (language, templates) in taughtTemplates {
    let read = (script[language].lines.map(\.text) + [visit.text]).map { " " + plainWords($0).joined(separator: " ") + " " }
    for template in templates {
        for name in script[language].taughtMedicines {
            let taught = " " + plainWords(template.replacingOccurrences(of: "<name>", with: name)).joined(separator: " ") + " "
            check(!read.contains { $0.contains(taught) }, "'\(template)' with \(name) isn't in the script")
        }
    }
}

// Mending
func mend(_ heard: String, _ lines: Script.Lines = english) -> String { mendNames(heard, names: lines.taughtMedicines) }
check(mend("Refill the Metformin and the Licinabril.") == "Refill the Metformin and the Lisinopril?.", "a misspelled name is mended")
check(mend("The furosimide is on the kitchen table.") == "The Furosemide? is on the kitchen table.", "one letter off")
check(mend("Gave met for men at eight.") == "Gave Metformin? at eight.", "a name heard as three words")
check(mend("Gave metformin and listen april at eight") == "Gave metformin and Lisinopril? at eight", "a name heard as two")
check(count(line(1), mend("Gave met for men at eight.")).medicinesHeard == ["Metformin"], "a mended name counts")
check(mend("La metformena está en la mesa", spanish) == "La Metformina? está en la mesa", "a Spanish name")
var changed = 0
for lines in [english, spanish] {
    for line in lines.lines where mend(line.text, lines) != line.text { changed += 1 }
}
check(changed == 0, "no script line read right is changed by mending (\(changed) are)")
check(mend(visit.text) == visit.text, "the visit read right isn't changed by mending")
check(mend("Mom lasts longer on the basics, and the tile floor is slippery.") == "Mom lasts longer on the basics, and the tile floor is slippery.", "ordinary words stay")

// Results from an earlier build, and from this one, are still read
struct Saved: Decodable { var rows: [Row] }
let rowsFile = CommandLine.arguments.count > 2 ? URL(fileURLWithPath: CommandLine.arguments[2]) : folder.appendingPathComponent("checks/results.json")
if let saved = try? JSONDecoder().decode(Saved.self, from: Data(contentsOf: rowsFile)) {
    check(!saved.rows.isEmpty, "the results file has rows")
    check(saved.rows.contains { $0.count.otherMedicines == nil } || CommandLine.arguments.count > 2, "a row from before other medicines were counted")
    if CommandLine.arguments.count > 2 { print("\(saved.rows.count) rows read from the file given.") }
} else {
    check(false, "the results file's rows can be read")
}

// Pieces
let long = Array(repeating: visit.text, count: 3).joined(separator: "\n")
let cut = pieces(long)
check(cut.joined() == long && cut.count > 3, "pieces joined give the text back")
check(cut.allSatisfy { $0.split(whereSeparator: \.isWhitespace).count <= 350 }, "no piece is too long")
check(cut.dropLast().allSatisfy { ".?!".contains($0.trimmingCharacters(in: .whitespacesAndNewlines).last!) }, "cut at sentence ends")
check(sentences("See Dr. Lee at 2 p.m. on Friday. Then rest.") == ["See Dr. Lee at 2 p.m. on Friday. ", "Then rest."], "titles go on")
let endless = Array(repeating: "word", count: 800).joined(separator: " ")
check(pieces(endless).joined() == endless && pieces(endless).count == 3, "one long sentence")
check(pieces("").isEmpty, "no text, no pieces")
check(isQuoted("cut the Lisinopril, from ten", in: visit.text) && !isQuoted("raise the lisinopril", in: visit.text), "quotes")
check(!isQuoted("", in: visit.text), "an empty quote")

print(failures == 0 ? "All checks pass." : "\(failures) failed.")
exit(failures == 0 ? 0 : 1)
