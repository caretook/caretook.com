import AVFoundation
import Speech

/// What one listen gave: the text, or how it failed.
struct Heard: Sendable {
    var text: String?
    var failure: String?
    var milliseconds: Int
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

    /// Apple's class for a way, and its finished text as it comes.
    private static func module(
        _ way: Way, _ locale: Locale, _ setting: Setting
    ) throws -> (module: any SpeechModule, text: @Sendable () async throws -> String) {
        if way == .newer {
            let transcriber = SpeechTranscriber(locale: locale, preset: .transcription)
            return (transcriber, {
                var text = ""
                for try await result in transcriber.results where result.isFinal { text += String(result.text.characters) }
                return text
            })
        }
        let preset: DictationTranscriber.Preset = setting == .line ? .shortDictation : .longDictation
        var hints = preset.contentHints
        if setting == .room { hints.insert(.farField) }
        if way == .model { hints.insert(.customizedLanguage(modelConfiguration: try TaughtModel.configuration(locale))) }
        let transcriber = DictationTranscriber(
            locale: locale, contentHints: hints, transcriptionOptions: preset.transcriptionOptions,
            reportingOptions: preset.reportingOptions, attributeOptions: preset.attributeOptions
        )
        return (transcriber, {
            var text = ""
            for try await result in transcriber.results where result.isFinal { text += String(result.text.characters) }
            return text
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
        file: URL, language: Language, way: Way, names: [String], setting: Setting = .line, limit: Double = 60
    ) async -> Heard {
        let start = ContinuousClock.now
        do {
            let text = try await limited(limit) {
                try await hear(file: file, language: language, way: way, names: names, setting: setting)
            }
            return Heard(text: text.trimmingCharacters(in: .whitespacesAndNewlines), milliseconds: milliseconds(since: start))
        } catch {
            return Heard(failure: failureKind(error), milliseconds: milliseconds(since: start))
        }
    }

    private static func hear(
        file: URL, language: Language, way: Way, names: [String], setting: Setting
    ) async throws -> String {
        guard Recorder.exists(file) else { throw Failure("noRecording") }
        guard way != .newer || SpeechTranscriber.isAvailable else { throw Failure("notOffered") }
        guard let locale = await locale(language, way) else { throw Failure("languageNotOffered") }
        if way == .model, !TaughtModel.isBuilt(locale) { throw Failure("notOffered") }
        try await reserve(locale)

        let (module, text) = try module(way, locale, setting)
        let analyzer = SpeechAnalyzer(modules: [module])
        if way == .hints {
            let context = AnalysisContext()
            context.contextualStrings = [.general: names]
            try await analyzer.setContext(context)
        }
        guard let format = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: [module]) else {
            throw Failure("speechFilesMissing")
        }
        let feed = try FileFeed(file, format: format)

        // The text is awaited from before the first sound, or the start could be lost.
        let collected = Task { try await text() }
        return try await withTaskCancellationHandler {
            do {
                let sound = AsyncThrowingStream(unfolding: { try feed.next() })
                if let last = try await analyzer.analyzeSequence(sound) {
                    try await analyzer.finalizeAndFinish(through: last)
                } else {
                    await analyzer.cancelAndFinishNow()
                }
                return try await collected.value
            } catch {
                await analyzer.cancelAndFinishNow()
                collected.cancel()
                throw error
            }
        } onCancel: {
            Task { await analyzer.cancelAndFinishNow() }
            collected.cancel()
        }
    }
}

/// A recording read piece by piece in the format the analyzer wants, which it doesn't convert to itself.
private final class FileFeed: @unchecked Sendable {
    private let file: AVAudioFile
    private let converter: AVAudioConverter
    private let format: AVAudioFormat
    private var finished = false

    init(_ url: URL, format: AVAudioFormat) throws {
        file = try AVAudioFile(forReading: url)
        guard let converter = AVAudioConverter(from: file.processingFormat, to: format) else { throw Failure("cantConvert") }
        self.converter = converter
        self.format = format
    }

    func next() throws -> AnalyzerInput? {
        if finished { return nil }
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
            return nil
        }
        return AnalyzerInput(buffer: output)
    }
}
