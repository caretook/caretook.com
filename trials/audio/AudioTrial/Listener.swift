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
    private var notes: [String] = []
    /// Text not marked finished, by the stretch of sound it is for. Dictation's short preset marks nothing finished.
    private var unfinished: [(range: CMTimeRange, text: String)] = []

    func result(_ text: String, final: Bool, range: CMTimeRange = .invalid) {
        lock.withLock {
            results += 1
            if final {
                finals += 1
                finalText += text
                unfinished = []
            } else {
                // A later text for the same stretch replaces the earlier; without a stretch it replaces them all.
                unfinished.removeAll {
                    !range.isValid || !$0.range.isValid || $0.range.start == range.start
                        || !CMTimeRangeGetIntersection($0.range, otherRange: range).isEmpty
                }
                unfinished.append((range, text))
            }
        }
    }

    func note(_ what: String) { lock.withLock { notes.append(what) } }

    /// The finished text, then what came after it and was never marked finished.
    var text: String { lock.withLock { finalText + unfinished.map(\.text).joined() } }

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
        _ way: Way, _ locale: Locale, _ setting: Setting, _ route: Route = .asBuilt, _ tally: Tally = Tally()
    ) throws -> (module: any SpeechModule, collect: @Sendable () async throws -> Void) {
        if way == .newer {
            let transcriber = SpeechTranscriber(locale: locale, preset: .transcription)
            return (transcriber, {
                for try await result in transcriber.results {
                    tally.result(String(result.text.characters), final: result.isFinal, range: result.range)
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
        let transcriber = DictationTranscriber(
            locale: locale, contentHints: hints, transcriptionOptions: preset.transcriptionOptions,
            reportingOptions: preset.reportingOptions, attributeOptions: preset.attributeOptions
        )
        return (transcriber, {
            for try await result in transcriber.results {
                tally.result(String(result.text.characters), final: result.isFinal, range: result.range)
            }
        })
    }

    /// Makes room for a language among the ones the phone holds for this app: it has a maximum.
    private static func reserve(_ locale: Locale) async throws {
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

    static func listen(
        file: URL, language: Language, way: Way, names: [String], setting: Setting = .line, limit: Double = 60,
        route: Route = Route.chosen
    ) async -> Heard {
        let start = ContinuousClock.now
        let tally = Tally()
        do {
            try await limited(limit) {
                try await hear(
                    file: file, language: language, way: way, names: names, setting: setting, route: route, tally: tally
                )
            }
            return Heard(
                text: tally.text.trimmingCharacters(in: .whitespacesAndNewlines), milliseconds: milliseconds(since: start),
                detail: tally.detail
            )
        } catch {
            return Heard(failure: failureKind(error), milliseconds: milliseconds(since: start), detail: tally.detail)
        }
    }

    private static func describe(_ format: AVAudioFormat) -> String {
        let kind = ["other", "Float32", "Float64", "Int16", "Int32"]
        let common = Int(format.commonFormat.rawValue)
        return "\(Int(format.sampleRate)) Hz \(kind.indices.contains(common) ? kind[common] : "other") x\(format.channelCount)"
    }

    private static func hear(
        file: URL, language: Language, way: Way, names: [String], setting: Setting, route: Route, tally: Tally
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

        let (module, collect) = try module(way, locale, setting, route, tally)
        let context = AnalysisContext()
        if way == .hints { context.contextualStrings = [.general: names] }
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
                if way == .hints { try await analyzer.setContext(context) }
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
                    let feed = try FileFeed(file, format: format, silence: route == .silence ? 1 : 0)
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
        if way == .hints { request.contextualStrings = names }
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

    init(_ url: URL, format: AVAudioFormat, silence: Double = 0) throws {
        before = silence
        after = silence
        file = try AVAudioFile(forReading: url)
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
        let status = converter.convert(to: output, error: &problem) { [file] wanted, status in
            guard file.framePosition < file.length,
                  let input = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: wanted)
            else {
                status.pointee = .endOfStream
                return nil
            }
            do { try file.read(into: input, frameCount: wanted) } catch { readProblem = error }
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
