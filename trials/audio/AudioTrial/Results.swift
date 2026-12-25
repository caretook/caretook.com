import Foundation
import Observation
import UIKit

/// One line of the phone's self-check.
struct CheckLine: Codable, Hashable {
    var what: String
    var ok: Bool
    var detail: String
}

/// Something that happened while recording, in seconds from its start.
struct RecordingEvent: Codable, Hashable {
    var at: Double
    var what: String
}

/// How a long recording went, in numbers.
struct RecordingRun: Codable, Hashable {
    var startedAt: Date
    var batteryStart: Double
    var heatStart: String
    var input: String
    var lowPowerMode: Bool
    /// Nil while it runs, and for good if the app was stopped under it.
    var endedAt: Date?
    var batteryEnd: Double?
    var heatEnd: String?
    var heatHighest: String?
    /// The recording's own length against the clock's: a difference is a gap.
    var recordedSeconds: Double?
    var clockSeconds: Double?
    var backgroundSeconds: Double = 0
    var lockedSeconds: Double = 0
    var pluggedInSeconds: Double = 0
    var events: [RecordingEvent] = []
}

/// The visit as one way heard it, and what the phone's model made of it.
struct RoomHearing: Codable, Hashable {
    var way: Way
    var heard: String?
    var failure: String?
    var milliseconds: Int
    var count: NameCount
    var summary: SummaryOutcome?
}

/// Writing out the visit while the phone was locked and still recording.
struct SideCheck: Codable, Hashable {
    /// running, finished, failed or stalled.
    var outcome: String
    var failure: String?
    var milliseconds: Int?
    var medicinesHeard: Int?
    var medicinesSaid: Int?
    var lockedAtStart: Bool
    var lockedAtEnd: Bool?
    var backgroundAtStart: Bool
    var backgroundAtEnd: Bool?
}

/// Writing out the half hour. Its text is never kept, only these.
struct HalfHourHearing: Codable, Hashable {
    var way: Way
    var failure: String?
    var milliseconds: Int
    var words: Int?
    var batteryStart: Double
    var batteryEnd: Double
    var heatEnd: String
}

struct ModelBuild: Codable, Hashable {
    var region: String?
    var milliseconds: Int
    var failure: String?
}

/// Everything the trial found: text and numbers, never sound.
struct Results: Codable {
    var phone = Phone.model
    var system = Phone.system
    var builtWith = "iOS 26.2 SDK"
    var checkedAt: Date?
    var check: [CheckLine] = []
    /// Settings' "Advanced Dictation Preview" switch: on, off or not there.
    var advancedDictation: String?
    var taughtModels: [String: ModelBuild] = [:]
    /// The route to dictation the self-check found to hear; nil until it has.
    var route: Route?
    var takes: [Take] = []
    /// Seconds into a line's recording at which Next was tapped, by the recording's file name: it goes on 0.6 s more.
    var taps: [String: Double]?
    var rows: [Row] = []
    var visit: RecordingRun?
    var visitHeard: [RoomHearing] = []
    var halfHour: RecordingRun?
    var sideCheck: SideCheck?
    var halfHourHeard: HalfHourHearing?
    var recordingsDeletedAt: Date?
}

/// The results, saved after every change. A relaunch carries on from them.
@MainActor @Observable
final class Store {
    let script: Script
    var results: Results { didSet { save() } }
    /// Set when the last save failed.
    private(set) var saveFailure: String?

    nonisolated static let file = URL.documentsDirectory.appending(path: "results.json")

    init() {
        guard let url = Bundle.main.url(forResource: "script", withExtension: "json"),
              let data = try? Data(contentsOf: url),
              let script = try? JSONDecoder().decode(Script.self, from: data)
        else { fatalError("script.json is missing or broken") }
        self.script = script

        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        if let data = try? Data(contentsOf: Self.file) {
            if let saved = try? decoder.decode(Results.self, from: data) {
                results = saved
            } else {
                // Unreadable by this build: put aside, never written over.
                let aside = URL.documentsDirectory.appending(path: "results-\(Int(Date.now.timeIntervalSince1970)).json")
                try? FileManager.default.moveItem(at: Self.file, to: aside)
                results = Results()
            }
        } else {
            results = Results()
        }
        results.system = Phone.system
        // Counted again by this build's rules, so rows from an earlier build gain what it didn't count.
        results.rows = results.rows.map { row in
            let lines = script[row.round.language]
            guard let line = lines.lines.first(where: { $0.line == row.line }) else { return row }
            var row = row
            row.count = Self.count(line, row.heard ?? "", lines)
            row.lastWordRight = lastWordRight(line: line, heard: row.heard ?? "")
            return row
        }
        // A route saved by an earlier build that marks nothing finished gives way to the long preset.
        if let route = results.route, route.finishes { Route.chosen = route } else if results.route != nil {
            results.route = .longBuffers
        }
        save()
    }

    nonisolated static func count(_ line: ScriptLine, _ heard: String, _ lines: Script.Lines) -> NameCount {
        countNames(line: line, heard: heard, taught: lines.taughtMedicines, otherKnown: lines.otherKnown)
    }

    private func save() {
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .iso8601
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
        do {
            let options: Data.WritingOptions = [.atomic, .completeFileProtectionUntilFirstUserAuthentication]
            try encoder.encode(results).write(to: Self.file, options: options)
            saveFailure = nil
        } catch {
            saveFailure = failureKind(error)
        }
    }

    /// The taught way the visit opens with; nil keeps it shut.
    var openWith: Way? { passes(takes: results.takes, rows: results.rows, script: script) }

    /// Whether the round's lines are all recorded.
    func isRead(_ reader: Int, _ round: Round) -> Bool { unread(reader, round).isEmpty }

    func unread(_ reader: Int, _ round: Round) -> [ScriptLine] {
        script.lines(of: round).filter { !results.takes.contains(Take(reader: reader, round: round, line: $0.line)) }
    }

    func row(_ take: Take, _ way: Way) -> Row? {
        results.rows.first { $0.reader == take.reader && $0.round == take.round && $0.line == take.line && $0.way == way }
    }

    func add(_ take: Take, tapAt: Double? = nil) {
        var taps = results.taps ?? [:]
        taps[Recorder.file(take).lastPathComponent] = tapAt
        results.taps = taps
        results.takes.removeAll { $0 == take }
        // What was heard of an earlier reading goes with it; the keyboard had its own.
        results.rows.removeAll {
            $0.reader == take.reader && $0.round == take.round && $0.line == take.line && $0.way != .keyboard
                && $0.way != .live
        }
        results.takes.append(take)
        results.recordingsDeletedAt = nil
    }

    /// Where Next was tapped in a line's recording; nil when it ended at the tap.
    func tapAt(_ take: Take) -> Double? { results.taps?[Recorder.file(take).lastPathComponent] }

    func set(
        _ way: Way, for take: Take, heard: String?, failure: String?, milliseconds: Int?, sureness: [Sureness]? = nil,
        stopToFinal: Int? = nil, shown: [String]? = nil
    ) {
        let lines = script[take.round.language]
        guard let line = lines.lines.first(where: { $0.line == take.line }) else { return }
        var rows = results.rows
        rows.removeAll { $0.reader == take.reader && $0.round == take.round && $0.line == take.line && $0.way == way }
        rows.append(Row(
            reader: take.reader, round: take.round, line: take.line, way: way, heard: heard, failure: failure,
            milliseconds: milliseconds, count: Self.count(line, heard ?? "", lines),
            lastWordRight: lastWordRight(line: line, heard: heard ?? ""), sureness: sureness, stopToFinal: stopToFinal,
            changed: shown.map { $0.contains { wasChanged(shown: $0, final: heard ?? "", earlier: false) } },
            changedEarlier: shown.map { $0.contains { wasChanged(shown: $0, final: heard ?? "", earlier: true) } }
        ))
        results.rows = rows
        // The mended way is the newer one's text mended, kept beside it.
        if way == .newer {
            set(.mended, for: take, heard: heard.map { mendNames($0, names: lines.taughtMedicines) }, failure: failure,
                milliseconds: milliseconds)
        }
    }
}

/// The phone's own state.
enum Phone {
    static let model: String = {
        var info = utsname()
        uname(&info)
        return withUnsafeBytes(of: &info.machine) { String(decoding: $0.prefix { $0 != 0 }, as: UTF8.self) }
    }()

    static let system: String = {
        let version = ProcessInfo.processInfo.operatingSystemVersion
        return "iOS \(version.majorVersion).\(version.minorVersion).\(version.patchVersion)"
    }()

    /// 0 to 1; -1 when the phone doesn't say.
    @MainActor static var battery: Double {
        UIDevice.current.isBatteryMonitoringEnabled = true
        return (Double(UIDevice.current.batteryLevel) * 100).rounded() / 100
    }

    @MainActor static var isPluggedIn: Bool {
        UIDevice.current.isBatteryMonitoringEnabled = true
        return UIDevice.current.batteryState != .unplugged
    }

    @MainActor static var isLocked: Bool { !UIApplication.shared.isProtectedDataAvailable }
    @MainActor static var isInBackground: Bool { UIApplication.shared.applicationState == .background }

    static let heats = ["nominal", "fair", "serious", "critical"]
    static var heat: String {
        let state = ProcessInfo.processInfo.thermalState.rawValue
        return heats.indices.contains(state) ? heats[state] : "unknown"
    }
}
