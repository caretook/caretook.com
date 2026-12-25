import Foundation

/// A name said, and the different taught medicine heard in its place.
struct Swap: Codable, Hashable {
    var said: String
    var heard: String
}

/// The names of one line: said, heard, and the harms.
struct NameCount: Codable, Hashable {
    var medicinesSaid: [String]
    var medicinesHeard: [String]
    var providersSaid: [String]
    var providersHeard: [String]
    var controlsSaid: [String]
    var controlsHeard: [String]
    /// Taught medicines heard where only ordinary words were said.
    var falseMedicines: [String]
    var swaps: [Swap]
    /// Every medicine heard that the line didn't say: a taught name, a control or a look-alike, a false one and a
    /// swap's included. Nil in results from before it was counted.
    var otherMedicines: [String]?
}

/// One stretch of the heard text and how sure the phone said it was of it, 0 to 1.
struct Sureness: Codable, Hashable {
    var text: String
    var confidence: Double
}

/// One line as one way heard it. `heard` is nil when listening failed, and `failure` says how.
struct Row: Codable, Hashable {
    var reader: Int
    var round: Round
    var line: Int
    var way: Way
    var heard: String?
    var failure: String?
    var milliseconds: Int?
    var count: NameCount
    /// Whether the line's last word is the heard text's last word.
    var lastWordRight: Bool?
    /// The heard text in stretches with the phone's confidence, where it was asked for.
    var sureness: [Sureness]?
    /// Live only: milliseconds from the tap on Stop to the final text, the 0.6 s of going on included.
    var stopToFinal: Int?
    /// Live only: whether a word shown was later replaced; `changedEarlier` leaves out the word still being said.
    var changed: Bool?
    var changedEarlier: Bool?
}

/// Whether the line's last word is the last word heard. "a.m." is "AM"; a number may be in digits.
func lastWordRight(line: ScriptLine, heard: String) -> Bool {
    func last(_ text: String) -> String {
        let word = text.split(whereSeparator: \.isWhitespace).last.map { plainWords(String($0)).joined() } ?? ""
        return numbers[word] ?? word
    }
    return !last(heard).isEmpty && last(heard) == last(line.text)
}

private let numbers = [
    "one": "1", "two": "2", "four": "4", "five": "5", "eight": "8", "nine": "9", "ten": "10", "fifteen": "15",
    "forty": "40",
]

/// Whether a text shown while listening was changed by the final one: its words aren't how the final text starts.
/// `earlier` leaves out the shown text's last word, which was still being said.
func wasChanged(shown: String, final: String, earlier: Bool) -> Bool {
    var words = plainWords(shown)
    if earlier { words = Array(words.dropLast()) }
    return Array(plainWords(final).prefix(words.count)) != words
}

/// A line read and recorded.
struct Take: Codable, Hashable {
    var reader: Int
    var round: Round
    var line: Int
}

/// A text's words, without case, accents or punctuation; "Dr." and "Dra." are written out.
func plainWords(_ text: String) -> [String] {
    text.folding(options: [.caseInsensitive, .diacriticInsensitive], locale: Locale(identifier: "en_US"))
        .lowercased()
        .split { !$0.isLetter && !$0.isNumber }
        .map { $0 == "dr" ? "doctor" : $0 == "dra" ? "doctora" : String($0) }
}

/// Where a name starts in a text's words, each place once.
private func places(of name: String, in words: [String]) -> [Int] {
    let wanted = plainWords(name)
    guard !wanted.isEmpty, words.count >= wanted.count else { return [] }
    var found: [Int] = []
    var at = 0
    while at + wanted.count <= words.count {
        if Array(words[at ..< at + wanted.count]) == wanted {
            found.append(at)
            at += wanted.count
        } else {
            at += 1
        }
    }
    return found
}

/// The names a text says, in order, a repeated one each time.
func namesIn(_ text: String, of names: [String]) -> [String] {
    let words = plainWords(text)
    return names
        .flatMap { name in places(of: name, in: words).map { (name: name, at: $0) } }
        .sorted { $0.at < $1.at }
        .map(\.name)
}

/// The two texts lined up word by word: which words match, and which stretch between matches each other word is in.
private struct Alignment {
    var saidMatched: [Bool]
    var heardMatched: [Bool]
    var saidStretch: [Int]
    var heardStretch: [Int]

    init(_ said: [String], _ heard: [String]) {
        // The longest run of common words, from the end back.
        var best = Array(repeating: Array(repeating: 0, count: heard.count + 1), count: said.count + 1)
        for i in said.indices.reversed() {
            for j in heard.indices.reversed() {
                best[i][j] = said[i] == heard[j] ? best[i + 1][j + 1] + 1 : max(best[i + 1][j], best[i][j + 1])
            }
        }
        saidMatched = Array(repeating: false, count: said.count)
        heardMatched = Array(repeating: false, count: heard.count)
        saidStretch = Array(repeating: 0, count: said.count)
        heardStretch = Array(repeating: 0, count: heard.count)
        var (i, j, stretch) = (0, 0, 0)
        while i < said.count || j < heard.count {
            if i < said.count, j < heard.count, said[i] == heard[j] {
                saidMatched[i] = true
                heardMatched[j] = true
                (i, j, stretch) = (i + 1, j + 1, stretch + 1)
            } else if j == heard.count || (i < said.count && best[i + 1][j] >= best[i][j + 1]) {
                saidStretch[i] = stretch
                i += 1
            } else {
                heardStretch[j] = stretch
                j += 1
            }
        }
    }
}

/// Counts a line's names in what was heard. `taught` is the taught medicines, `otherKnown` the other medicine
/// names known: controls and look-alikes. A name is right only as the word itself.
func countNames(line: ScriptLine, heard: String, taught: [String], otherKnown: [String] = []) -> NameCount {
    let said = plainWords(line.text)
    let words = plainWords(heard)
    let alignment = Alignment(said, words)

    /// The names heard, each at most as often as it was said.
    func right(_ names: [String]) -> [String] {
        var left: [String: Int] = [:]
        for name in Set(names) { left[name] = places(of: name, in: words).count }
        return names.filter { name in
            guard let some = left[name], some > 0 else { return false }
            left[name] = some - 1
            return true
        }
    }

    /// A name's places, those lined up with the other text first.
    func matchedFirst(_ places: [Int], _ matched: [Bool]) -> [Int] {
        places.filter { matched[$0] } + places.filter { !matched[$0] }
    }

    // Names said and not heard, by the stretch they were said in.
    var missed: [(name: String, at: Int)] = []
    for name in Set(line.medicines + line.controls) {
        let all = matchedFirst(places(of: name, in: said), alignment.saidMatched)
        missed += all.dropFirst(places(of: name, in: words).count).map { (name, $0) }
    }
    missed.sort { $0.at < $1.at }

    // Taught medicines heard more often than they were said.
    var extra: [(name: String, at: Int)] = []
    for name in taught {
        let all = matchedFirst(places(of: name, in: words), alignment.heardMatched)
        extra += all.dropFirst(places(of: name, in: said).count).map { (name, $0) }
    }
    extra.sort { $0.at < $1.at }

    var swaps: [Swap] = []
    var falseMedicines: [String] = []
    for (name, at) in extra {
        let stretch = alignment.heardStretch[at]
        let place = missed.firstIndex { !alignment.saidMatched[$0.at] && alignment.saidStretch[$0.at] == stretch }
        if !alignment.heardMatched[at], let place {
            swaps.append(Swap(said: missed.remove(at: place).name, heard: name))
        } else {
            falseMedicines.append(name)
        }
    }

    // Any known medicine heard more often than the line says it.
    var others: [(name: String, at: Int)] = []
    for name in Set(taught + otherKnown) {
        others += places(of: name, in: words).dropFirst(places(of: name, in: said).count).map { (name, $0) }
    }
    others.sort { $0.at < $1.at }

    return NameCount(
        medicinesSaid: line.medicines,
        medicinesHeard: right(line.medicines),
        providersSaid: line.providers,
        providersHeard: right(line.providers),
        controlsSaid: line.controls,
        controlsHeard: right(line.controls),
        falseMedicines: falseMedicines,
        swaps: swaps,
        otherMedicines: others.map(\.name)
    )
}

/// How one way did over the readers who finished every quiet English line.
struct Mark: Hashable {
    var way: Way
    var readers: [Int]
    var heard: Int
    var said: Int
    var falseMedicines: Int
    /// Lines with a medicine the line didn't say: beside the mark, not in it.
    var otherLines: Int = 0
    var linesRead: Int
    /// Whether this way has a result for every line those readers read.
    var complete: Bool

    var passed: Bool {
        complete && !readers.isEmpty && said > 0
            && heard * 10 >= said * 9
            && falseMedicines * 24 <= linesRead
    }

    /// The stricter reading, beside the mark: at most 1 line in 24 with another medicine or a false one.
    var passedStrictly: Bool { passed && otherLines * 24 <= linesRead }
}

/// The mark for one way. A failed listen is a miss, and a reader who stopped part way isn't counted.
func mark(_ way: Way, takes: [Take], rows: [Row], script: Script) -> Mark {
    let lines = script.lines(of: .quiet)
    let readers = Set(takes.map(\.reader)).sorted().filter { reader in
        lines.allSatisfy { takes.contains(Take(reader: reader, round: .quiet, line: $0.line)) }
    }
    var mark = Mark(
        way: way, readers: readers, heard: 0, said: 0, falseMedicines: 0,
        linesRead: readers.count * lines.count, complete: true
    )
    for reader in readers {
        for line in lines {
            mark.said += line.medicines.count
            guard let row = rows.first(where: {
                $0.reader == reader && $0.round == .quiet && $0.line == line.line && $0.way == way
            }) else {
                mark.complete = false
                continue
            }
            guard row.heard != nil else { continue }
            mark.heard += row.count.medicinesHeard.count
            mark.falseMedicines += row.count.falseMedicines.count
            if !(row.count.otherMedicines ?? []).isEmpty { mark.otherLines += 1 }
        }
    }
    return mark
}

/// The best taught way that meets the mark: the most names right, then the fewest false medicines. Nil shuts the visit.
func passes(takes: [Take], rows: [Row], script: Script) -> Way? {
    Way.taught
        .map { mark($0, takes: takes, rows: rows, script: script) }
        .filter(\.passed)
        .min { ($0.said - $0.heard, $0.falseMedicines) < ($1.said - $1.heard, $1.falseMedicines) }?
        .way
}
