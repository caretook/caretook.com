import AVFoundation
import CoreMedia
import Speech

/// What one listen gave: the text, or how it failed.
struct Heard: Sendable {
    var text: String?
    var failure: String?
    var milliseconds: Int
    /// What came back while listening, in numbers.
    var detail: String = ""
    /// The text in stretches with the phone's confidence in each, when it was asked for and given.
    var sureness: [Sureness]?
}

/// How a recording is handed to Apple's dictation and how the listening is ended. The first run on a phone gave
/// no text by `asBuilt` and no error, so the self-check tries each and the app keeps the first that hears.
enum Route: String, Codable, CaseIterable, Sendable {
    case asBuilt, endOfInput, appleFile, fileInit, prepared, silence, started, progressive, longFile, longBuffers, old

    var title: String {
        switch self {
        case .asBuilt: return "as first built"
        case .endOfInput: return "ended at the end of input"
        case .appleFile: return "Apple reads the file"
        case .fileInit: return "analyzer made on the file"
        case .prepared: return "prepared first"
        case .silence: return "a second of silence each side"
        case .started: return "started, then fed"
        case .progressive: return "results as they come"
        case .longFile: return "long preset, Apple reads the file"
        case .longBuffers: return "long preset"
        case .old: return "older recognizer, on the phone only"
        }
    }

    /// Whether the route marks its text finished. The short preset never did on the first phone.
    var finishes: Bool { [.longBuffers, .longFile, .progressive, .old].contains(self) }

    /// Tried in this order when choosing: the long preset marks its text finished and heard as well as any.
    static let preferred: [Route] = allCases.filter(\.finishes) + allCases.filter { !$0.finishes }

    /// The route every dictation listen takes; the self-check sets it.
    nonisolated(unsafe) static var chosen: Route = .longBuffers
}

/// Counts what a listen gives back, so a silent one can be told from another.
final class Tally: @unchecked Sendable {
    private let lock = NSLock()
    private var results = 0
    private var finals = 0
    private var finalText = ""
    private var finalSure: [Sureness] = []
    private var notes: [String] = []
    /// Text not marked finished, by the stretch of sound it is for. Dictation's short preset marks nothing finished.
    private var unfinished: [(range: CMTimeRange, text: String, sure: [Sureness])] = []

    /// A result as Apple gives it: its text, and each run's confidence where it carries one.
    func result(_ text: AttributedString, final: Bool, range: CMTimeRange) {
        let sure = text.runs.compactMap { run -> Sureness? in
            guard let confidence = run[AttributeScopes.SpeechAttributes.ConfidenceAttribute.self] else { return nil }
            return Sureness(text: String(text[run.range].characters), confidence: (confidence * 1000).rounded() / 1000)
        }
        result(String(text.characters), final: final, range: range, sure: sure)
    }

    func result(_ text: String, final: Bool, range: CMTimeRange = .invalid, sure: [Sureness] = []) {
        lock.withLock {
            results += 1
            if final {
                finals += 1
                finalText += text
                finalSure += sure
                unfinished = []
            } else {
                // A later text for the same stretch replaces the earlier; without a stretch it replaces them all.
                unfinished.removeAll {
                    !range.isValid || !$0.range.isValid || $0.range.start == range.start
                        || !CMTimeRangeGetIntersection($0.range, otherRange: range).isEmpty
                }
                unfinished.append((range, text, sure))
            }
        }
    }

    func note(_ what: String) { lock.withLock { notes.append(what) } }

    /// The finished text, then what came after it and was never marked finished.
    var text: String { lock.withLock { finalText + unfinished.map(\.text).joined() } }

    /// The same text in stretches with their confidence; nil when none came.
    var sureness: [Sureness]? {
        let all = lock.withLock { finalSure + unfinished.flatMap(\.sure) }
        return all.isEmpty ? nil : all
    }

    var detail: String {
        lock.withLock { (["results \(results)", "finals \(finals)"] + notes).joined(separator: ", ") }
    }
}

/// Turns a recording into text on the phone, one way at a time.
enum Listener {
    /// A short line up close, or a room from a table.
    enum Setting: Sendable { case line, room }

    /// The region of a language one of Apple's two classes offers for a way; nil when none.
    static func locale(_ language: Language, _ way: Way) async -> Locale? {
        for region in language.regions {
            let wanted = Locale(identifier: region)
            let found = way == .newer
                ? await SpeechTranscriber.supportedLocale(equivalentTo: wanted)
                : await DictationTranscriber.supportedLocale(equivalentTo: wanted)
            if let found { return found }
        }
        return nil
    }

    /// Apple's class for a way, and a task's worth of collecting what it gives.
    private static func module(
        _ way: Way, _ locale: Locale, _ setting: Setting, _ route: Route = .asBuilt, _ tally: Tally = Tally(),
        confidence: Bool = false
    ) throws -> (module: any SpeechModule, collect: @Sendable () async throws -> Void) {
        if way == .newer {
            let transcriber = SpeechTranscriber(locale: locale, preset: .transcription)
            return (transcriber, {
                for try await result in transcriber.results {
                    tally.result(result.text, final: result.isFinal, range: result.range)
                }
            })
        }
        let long = setting == .room || route == .longFile || route == .longBuffers
        let preset: DictationTranscriber.Preset = route == .progressive
            ? (long ? .progressiveLongDictation : .progressiveShortDictation)
            : (long ? .longDictation : .shortDictation)
        var hints = preset.contentHints
        if setting == .room { hints.insert(.farField) }
        if way == .model { hints.insert(.customizedLanguage(modelConfiguration: try TaughtModel.configuration(locale))) }
        var attributes = preset.attributeOptions
        if confidence { attributes.insert(.transcriptionConfidence) }
        let transcriber = DictationTranscriber(
            locale: locale, contentHints: hints, transcriptionOptions: preset.transcriptionOptions,
            reportingOptions: preset.reportingOptions, attributeOptions: attributes
        )
        return (transcriber, {
            for try await result in transcriber.results {
                tally.result(result.text, final: result.isFinal, range: result.range)
            }
        })
    }

    /// Dictation for the microphone as it is spoken: short lines, text as it comes, and a finished text at the end.
    static func liveModule(_ locale: Locale, confidence: Bool) -> DictationTranscriber {
        let preset = DictationTranscriber.Preset.progressiveShortDictation
        var attributes = preset.attributeOptions
        if confidence { attributes.insert(.transcriptionConfidence) }
        return DictationTranscriber(
            locale: locale, contentHints: preset.contentHints, transcriptionOptions: preset.transcriptionOptions,
            reportingOptions: preset.reportingOptions, attributeOptions: attributes
        )
    }

    /// Makes room for a language among the ones the phone holds for this app: it has a maximum.
    static func reserve(_ locale: Locale) async throws {
        let wanted = locale.identifier(.bcp47)
        let reserved = await AssetInventory.reservedLocales
        if reserved.contains(where: { $0.identifier(.bcp47) == wanted }) { return }
        for old in reserved.prefix(max(0, reserved.count + 1 - AssetInventory.maximumReservedLocales)) {
            _ = await AssetInventory.release(reservedLocale: old)
        }
        _ = try await AssetInventory.reserve(locale: locale)
    }

    /// Downloads Apple's speech files for a way when they're missing.
    static func install(_ language: Language, _ way: Way) async throws {
        guard let locale = await locale(language, way) else { throw Failure("languageNotOffered") }
        try await reserve(locale)
        for setting in [Setting.line, .room] {
            let (module, _) = try module(way == .model ? .plain : way, locale, setting)
            if let request = try await AssetInventory.assetInstallationRequest(supporting: [module]) {
                try await request.downloadAndInstall()
            }
        }
    }

    /// `upTo` hears only that many seconds of the recording, `silenceAfter` gives that much silence after it, and
    /// `confidence` asks for each stretch's confidence. A listen that fails while asking for confidence is tried
    /// once more without, so the text isn't lost to it.
    static func listen(
        file: URL, language: Language, way: Way, names: [String], setting: Setting = .line, limit: Double = 60,
        route: Route = Route.chosen, upTo: Double? = nil, silenceAfter: Double = 0, confidence: Bool = false
    ) async -> Heard {
        let start = ContinuousClock.now
        let tally = Tally()
        do {
            try await limited(limit) {
                try await hear(
                    file: file, language: language, way: way, names: names, setting: setting, route: route, tally: tally,
                    upTo: upTo, silenceAfter: silenceAfter, confidence: confidence
                )
            }
            return Heard(
                text: tally.text.trimmingCharacters(in: .whitespacesAndNewlines), milliseconds: milliseconds(since: start),
                detail: tally.detail, sureness: tally.sureness
            )
        } catch {
            let kind = failureKind(error)
            if confidence, kind != "noRecording" {
                var again = await listen(
                    file: file, language: language, way: way, names: names, setting: setting, limit: limit, route: route,
                    upTo: upTo, silenceAfter: silenceAfter
                )
                again.detail += ", without confidence after \(kind)"
                return again
            }
            return Heard(failure: kind, milliseconds: milliseconds(since: start), detail: tally.detail)
        }
    }

    private static func describe(_ format: AVAudioFormat) -> String {
        let kind = ["other", "Float32", "Float64", "Int16", "Int32"]
        let common = Int(format.commonFormat.rawValue)
        return "\(Int(format.sampleRate)) Hz \(kind.indices.contains(common) ? kind[common] : "other") x\(format.channelCount)"
    }

    private static func hear(
        file: URL, language: Language, way: Way, names: [String], setting: Setting, route: Route, tally: Tally,
        upTo: Double? = nil, silenceAfter: Double = 0, confidence: Bool = false
    ) async throws {
        guard Recorder.exists(file) else { throw Failure("noRecording") }
        guard way != .newer || SpeechTranscriber.isAvailable else { throw Failure("notOffered") }
        guard let locale = await locale(language, way) else { throw Failure("languageNotOffered") }
        if way == .model, !TaughtModel.isBuilt(locale) { throw Failure("notOffered") }
        // The newer transcriber heard by the first route, so it keeps it.
        let route = way == .newer ? .asBuilt : route
        if route == .old {
            try await OldRecognizer.hear(file: file, locale: locale, way: way, names: names, tally: tally)
            return
        }
        try await reserve(locale)

        let (module, collect) = try module(way, locale, setting, route, tally, confidence: confidence)
        let context = AnalysisContext()
        if way.hasHints { context.contextualStrings = [.general: names] }
        guard let format = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: [module]) else {
            throw Failure("speechFilesMissing")
        }
        tally.note(describe(format))

        // What comes back is awaited from before the first sound, or the start could be lost.
        let collected = Task { try await collect() }
        let made = Made()
        return try await withTaskCancellationHandler {
            do {
                if route == .fileInit {
                    made.analyzer = try await SpeechAnalyzer(
                        inputAudioFile: try AVAudioFile(forReading: file), modules: [module], analysisContext: context,
                        finishAfterFile: true
                    )
                    try await collected.value
                    return
                }
                let analyzer = SpeechAnalyzer(modules: [module])
                made.analyzer = analyzer
                if way.hasHints { try await analyzer.setContext(context) }
                switch route {
                case .appleFile, .longFile:
                    let last = try await analyzer.analyzeSequence(from: try AVAudioFile(forReading: file))
                    tally.note(last == nil ? "nothing consumed" : "consumed")
                    if let last {
                        try await analyzer.finalizeAndFinish(through: last)
                    } else {
                        try await analyzer.finalizeAndFinishThroughEndOfInput()
                    }
                case .started:
                    let feed = try FileFeed(file, format: format)
                    let (sound, input) = AsyncStream.makeStream(of: AnalyzerInput.self)
                    try await analyzer.start(inputSequence: sound)
                    while let piece = try feed.next() { input.yield(piece) }
                    input.finish()
                    try await analyzer.finalizeAndFinishThroughEndOfInput()
                default:
                    if route == .prepared { try await analyzer.prepareToAnalyze(in: format) }
                    let feed = try FileFeed(
                        file, format: format, before: route == .silence ? 1 : 0,
                        after: route == .silence ? 1 : silenceAfter, upTo: upTo
                    )
                    let sound = AsyncThrowingStream(unfolding: { try feed.next() })
                    let last = try await analyzer.analyzeSequence(sound)
                    tally.note(last == nil ? "nothing consumed" : "consumed")
                    if route == .endOfInput {
                        try await analyzer.finalizeAndFinishThroughEndOfInput()
                    } else if let last {
                        try await analyzer.finalizeAndFinish(through: last)
                    } else {
                        await analyzer.cancelAndFinishNow()
                    }
                }
                try await collected.value
            } catch {
                await made.analyzer?.cancelAndFinishNow()
                collected.cancel()
                throw error
            }
        } onCancel: {
            Task { await made.analyzer?.cancelAndFinishNow() }
            collected.cancel()
        }
    }
}

/// The analyzer of one listen, so a stopped listen can end it.
private final class Made: @unchecked Sendable {
    private let lock = NSLock()
    private var kept: SpeechAnalyzer?
    var analyzer: SpeechAnalyzer? {
        get { lock.withLock { kept } }
        set { lock.withLock { kept = newValue } }
    }
}

/// Apple's older recognizer on the same recording. Only ever on the phone itself: it refuses rather than send sound
/// to Apple's servers.
private enum OldRecognizer {
    private final class Held: @unchecked Sendable {
        var recognizer: SFSpeechRecognizer?
        var task: SFSpeechRecognitionTask?
        var answered = false
        let lock = NSLock()
    }

    static func hear(file: URL, locale: Locale, way: Way, names: [String], tally: Tally) async throws {
        guard let recognizer = SFSpeechRecognizer(locale: locale) else { throw Failure("languageNotOffered") }
        guard recognizer.supportsOnDeviceRecognition else { throw Failure("notOnThePhone") }
        guard recognizer.isAvailable else { throw Failure("notAvailable") }
        tally.note("as \(recognizer.locale.identifier(.bcp47))")
        let request = SFSpeechURLRecognitionRequest(url: file)
        request.requiresOnDeviceRecognition = true
        request.shouldReportPartialResults = true
        request.addsPunctuation = true
        if way.hasHints { request.contextualStrings = names }
        if way == .model { request.customizedLanguageModel = try TaughtModel.configuration(locale) }
        guard request.requiresOnDeviceRecognition else { throw Failure("notOnThePhone") }

        let held = Held()
        held.recognizer = recognizer
        try await withTaskCancellationHandler {
            try await withCheckedThrowingContinuation { (done: CheckedContinuation<Void, Error>) in
                func answer(_ result: Result<Void, Error>) {
                    let first = held.lock.withLock {
                        defer { held.answered = true }
                        return !held.answered
                    }
                    if first { done.resume(with: result) }
                }
                held.task = recognizer.recognitionTask(with: request) { result, error in
                    if let result {
                        tally.result(result.bestTranscription.formattedString, final: result.isFinal)
                        if result.isFinal { answer(.success(())) }
                    }
                    if let error { answer(.failure(error)) }
                }
            }
        } onCancel: {
            held.task?.cancel()
        }
    }
}

/// A recording read piece by piece in the format the analyzer wants, which it doesn't convert to itself.
private final class FileFeed: @unchecked Sendable {
    private let file: AVAudioFile
    private let converter: AVAudioConverter
    private let format: AVAudioFormat
    private var finished = false
    /// Seconds of silence still to give before the sound, and after it.
    private var before: Double
    private var after: Double
    /// The frame of the recording to stop at.
    private let end: AVAudioFramePosition

    init(_ url: URL, format: AVAudioFormat, before: Double = 0, after: Double = 0, upTo: Double? = nil) throws {
        self.before = before
        self.after = after
        let file = try AVAudioFile(forReading: url)
        self.file = file
        end = upTo.map { min(file.length, AVAudioFramePosition($0 * file.processingFormat.sampleRate)) } ?? file.length
        guard let converter = AVAudioConverter(from: file.processingFormat, to: format) else { throw Failure("cantConvert") }
        self.converter = converter
        self.format = format
    }

    private func quiet(_ seconds: Double) throws -> AnalyzerInput {
        let frames = AVAudioFrameCount(seconds * format.sampleRate)
        guard let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: frames) else { throw Failure("cantConvert") }
        buffer.frameLength = frames
        for part in UnsafeMutableAudioBufferListPointer(buffer.mutableAudioBufferList) {
            if let data = part.mData { memset(data, 0, Int(part.mDataByteSize)) }
        }
        return AnalyzerInput(buffer: buffer)
    }

    func next() throws -> AnalyzerInput? {
        if before > 0 {
            defer { before = 0 }
            return try quiet(before)
        }
        if finished {
            guard after > 0 else { return nil }
            defer { after = 0 }
            return try quiet(after)
        }
        guard let output = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 8192) else { throw Failure("cantConvert") }
        var problem: NSError?
        var readProblem: Error?
        let status = converter.convert(to: output, error: &problem) { [file, end] wanted, status in
            guard file.framePosition < end,
                  let input = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: wanted)
            else {
                status.pointee = .endOfStream
                return nil
            }
            let frames = min(wanted, AVAudioFrameCount(end - file.framePosition))
            do { try file.read(into: input, frameCount: frames) } catch { readProblem = error }
            guard readProblem == nil, input.frameLength > 0 else {
                status.pointee = .endOfStream
                return nil
            }
            status.pointee = .haveData
            return input
        }
        if let readProblem { throw readProblem }
        if status == .error { throw problem ?? Failure("cantConvert") }
        if status == .endOfStream { finished = true }
        guard output.frameLength > 0 else {
            finished = true
            return try next()
        }
        return AnalyzerInput(buffer: output)
    }
}
