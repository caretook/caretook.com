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
    /// The short second reading: ten of the lines, heard for their last word, quiet and with noise.
    case tail, tailNoise

    /// The first reading's rounds.
    static let first: [Round] = [.quiet, .noise, .spanish]

    var language: Language { self == .spanish ? .spanish : .english }
    var isTail: Bool { self == .tail || self == .tailNoise }
    var isNoisy: Bool { self == .noise || self == .tailNoise }
    var title: String {
        switch self {
        case .quiet: return "English, quiet room"
        case .noise: return "English, with a TV or tap running"
        case .spanish: return "Spanish, quiet room"
        case .tail: return "Ten lines, quiet room"
        case .tailNoise: return "Ten lines, with a TV or tap running"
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
    /// The short reading's ways, all with the names as hints. A recording goes on 0.6 s after the tap: cut back to
    /// the tap or whole, and with or without half a second of silence after it.
    case cut, whole, cutSilence, wholeSilence
    /// Heard from the microphone as it is spoken, no recording.
    case live

    /// The ways the first reading's recordings were heard; the gate and the tables still read them all.
    static let first: [Way] = [.plain, .hints, .model, .newer]
    /// The ways that hear a round's recordings from now on. The built-in names matched nothing taught line for
    /// line, and the newer transcriber is kept for the visit only.
    static func hearing(_ round: Round) -> [Way] {
        round.isTail ? [.cut, .whole, .cutSilence, .wholeSilence] : [.plain, .hints]
    }
    /// The ways that are taught the names.
    static let taught: [Way] = [.hints, .model]

    /// Whether the recording is heard only up to the tap. The first reading's recordings ended at the tap, so
    /// its ways stay there.
    var endsAtTap: Bool { ![.whole, .wholeSilence].contains(self) }
    /// Seconds of silence given after the sound.
    var silenceAfter: Double { [.cutSilence, .wholeSilence].contains(self) ? 0.5 : 0 }
    /// Whether the names go in as hints.
    var hasHints: Bool { [.hints, .cut, .whole, .cutSilence, .wholeSilence, .live].contains(self) }
    /// Whether each word's confidence is asked for.
    var asksConfidence: Bool { [.cut, .whole, .cutSilence, .wholeSilence, .live].contains(self) }

    var title: String {
        switch self {
        case .keyboard: return "Keyboard microphone"
        case .plain: return "Nothing taught"
        case .hints: return "Names as hints"
        case .model: return "Names built in"
        case .newer: return "Newer transcriber"
        case .mended: return "Newer, names mended"
        case .cut: return "Cut at the tap"
        case .whole: return "0.6 s more"
        case .cutSilence: return "Cut at the tap, then silence"
        case .wholeSilence: return "0.6 s more, then silence"
        case .live: return "Live"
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
        /// Real medicines that sound like the taught ones and aren't the group's.
        var lookAlikes: [String]
        var lines: [ScriptLine]

        /// Every name the phone is taught.
        var taught: [String] { taughtMedicines + taughtOthers }
        /// Every medicine name the count knows besides the taught ones.
        var otherKnown: [String] { controls + lookAlikes }
    }

    var english: Lines
    var spanish: Lines
    var noisyLines: [Int]
    /// The short reading's lines, in reading order.
    var tailLines: [Int]
    var visit: [SpokenPart]
    var visitProviders: [String]
    var visitControls: [String]

    subscript(language: Language) -> Lines { language == .english ? english : spanish }

    func lines(of round: Round) -> [ScriptLine] {
        let all = self[round.language].lines
        if round.isTail { return tailLines.compactMap { number in all.first { $0.line == number } } }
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
