import Foundation

/// The languages the lines are read in.
enum Language: String, Codable, CaseIterable, Hashable {
    case english, spanish

    var title: String { self == .english ? "English" : "Spanish" }
    /// The regions to ask the phone for, the preferred one first.
    var regions: [String] { self == .english ? ["en-US"] : ["es-US", "es-MX"] }
}

/// One pass through a set of lines.
enum Round: String, Codable, CaseIterable, Hashable {
    case quiet, noise, spanish

    var language: Language { self == .spanish ? .spanish : .english }
    var title: String {
        switch self {
        case .quiet: return "English, quiet room"
        case .noise: return "English, with a TV or tap running"
        case .spanish: return "Spanish, quiet room"
        }
    }
}

/// How a line was turned into text.
enum Way: String, Codable, CaseIterable, Hashable {
    /// The keyboard's microphone, into a text box.
    case keyboard
    case plain, hints, model, newer
    /// The newer transcriber's text with its misspelled names mended after: no listen of its own.
    case mended

    /// The ways that hear a recording.
    static let hearing: [Way] = [.plain, .hints, .model, .newer]
    /// The ways that are taught the names.
    static let taught: [Way] = [.hints, .model]

    var title: String {
        switch self {
        case .keyboard: return "Keyboard microphone"
        case .plain: return "Nothing taught"
        case .hints: return "Names as hints"
        case .model: return "Names built in"
        case .newer: return "Newer transcriber"
        case .mended: return "Newer, names mended"
        }
    }
}

/// One thing to read, and the names it says, in order.
struct ScriptLine: Codable, Hashable {
    var line: Int
    var text: String
    var medicines: [String]
    var providers: [String]
    var controls: [String]
}

struct SpokenPart: Codable, Hashable {
    var speaker: String
    var text: String
}

/// The trial's one data file, `script.json`.
struct Script: Codable {
    struct Lines: Codable {
        var taughtMedicines: [String]
        var taughtOthers: [String]
        var controls: [String]
        var lines: [ScriptLine]

        /// Every name the phone is taught.
        var taught: [String] { taughtMedicines + taughtOthers }
    }

    var english: Lines
    var spanish: Lines
    var noisyLines: [Int]
    var visit: [SpokenPart]
    var visitProviders: [String]
    var visitControls: [String]

    subscript(language: Language) -> Lines { language == .english ? english : spanish }

    func lines(of round: Round) -> [ScriptLine] {
        let all = self[round.language].lines
        return round == .noise ? all.filter { noisyLines.contains($0.line) } : all
    }

    /// The whole visit as one line to count names in.
    var visitLine: ScriptLine {
        let text = visit.map(\.text).joined(separator: " ")
        return ScriptLine(
            line: 0,
            text: text,
            medicines: namesIn(text, of: english.taughtMedicines),
            providers: namesIn(text, of: visitProviders),
            controls: namesIn(text, of: visitControls)
        )
    }
}

/// The sentences a name is taught in. None may repeat a line's own words, or the taught way has seen the answers.
let taughtTemplates: [Language: [String]] = [
    .english: ["refill <name>", "the label says <name>", "where is the <name>", "<name> is on the list"],
    .spanish: ["surtir <name>", "la etiqueta dice <name>", "dónde está <name>", "<name> está en la lista"],
]
