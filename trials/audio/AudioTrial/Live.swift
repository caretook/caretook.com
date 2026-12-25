@preconcurrency import AVFoundation
import Observation
import Speech

/// What one live listen gave.
struct LiveHeard {
    var text: String?
    var failure: String?
    /// From the start of listening to the final text.
    var milliseconds: Int
    /// From the tap on Stop to the final text, the moment of going on included.
    var stopToFinal: Int?
    /// Every text shown on the way, in order.
    var shown: [String] = []
    var sureness: [Sureness]?
}

/// Hears the microphone as it is spoken, the way a microphone button would: dictation's short preset that gives
/// its text as it comes, with the names as hints. Nothing is recorded: the sound goes to the phone's own speech
/// and nowhere else.
@MainActor @Observable
final class Live {
    /// The text so far.
    private(set) var text = ""
    private(set) var listening = false
    /// Whether Stop was tapped and the last moment is being heard.
    private(set) var ending = false

    @ObservationIgnored private let engine = AVAudioEngine()
    @ObservationIgnored private var analyzer: SpeechAnalyzer?
    @ObservationIgnored private var input: AsyncStream<AnalyzerInput>.Continuation?
    @ObservationIgnored private var collected: Task<Void, Error>?
    @ObservationIgnored private var tally = Tally()
    @ObservationIgnored private var shown: [String] = []
    @ObservationIgnored private var started = ContinuousClock.now
    @ObservationIgnored private var askedConfidence = false
    /// Set once a listen failed while asking for confidence: the next ones don't ask.
    @ObservationIgnored private var withoutConfidence = false

    /// Starts listening. A start that fails while asking for confidence is tried once more without.
    func start(language: Language, names: [String]) async throws {
        if withoutConfidence { return try await begin(language: language, names: names, confidence: false) }
        do {
            try await begin(language: language, names: names, confidence: true)
        } catch {
            withoutConfidence = true
            cancel()
            try await begin(language: language, names: names, confidence: false)
            tally.note("without confidence after \(failureKind(error))")
        }
    }

    private func begin(language: Language, names: [String], confidence: Bool) async throws {
        cancel()
        guard let locale = await Listener.locale(language, .live) else { throw Failure("languageNotOffered") }
        try await Listener.reserve(locale)
        let transcriber = Listener.liveModule(locale, confidence: confidence)
        guard let format = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: [transcriber]) else {
            throw Failure("speechFilesMissing")
        }
        let tally = Tally()
        self.tally = tally
        askedConfidence = confidence
        shown = []
        text = ""

        // What comes back is awaited from before the first sound.
        collected = Task { [weak self] in
            for try await result in transcriber.results {
                tally.result(result.text, final: result.isFinal, range: result.range)
                let text = tally.text
                await MainActor.run {
                    guard let self, self.tally === tally else { return }
                    self.text = text
                    self.shown.append(text)
                }
            }
        }
        let analyzer = SpeechAnalyzer(modules: [transcriber])
        self.analyzer = analyzer
        let context = AnalysisContext()
        context.contextualStrings = [.general: names]
        try await analyzer.setContext(context)
        let (sound, input) = AsyncStream.makeStream(of: AnalyzerInput.self)
        self.input = input
        try await analyzer.start(inputSequence: sound)

        let microphone = engine.inputNode
        let from = microphone.outputFormat(forBus: 0)
        guard from.sampleRate > 0, from.channelCount > 0, let converter = AVAudioConverter(from: from, to: format) else {
            throw Failure("cantConvert")
        }
        microphone.removeTap(onBus: 0)
        microphone.installTap(onBus: 0, bufferSize: 4096, format: from, block: Self.feed(input, converter, format))
        engine.prepare()
        try engine.start()
        started = .now
        listening = true
    }

    /// What the microphone calls with each piece of sound, on its own thread: made here, tied to no actor.
    private nonisolated static func feed(
        _ input: AsyncStream<AnalyzerInput>.Continuation, _ converter: AVAudioConverter, _ format: AVAudioFormat
    ) -> AVAudioNodeTapBlock {
        { buffer, _ in
            if let piece = convert(buffer, with: converter, to: format) { input.yield(AnalyzerInput(buffer: piece)) }
        }
    }

    /// One piece of the microphone's sound in the format the analyzer wants.
    private nonisolated static func convert(
        _ buffer: AVAudioPCMBuffer, with converter: AVAudioConverter, to format: AVAudioFormat
    ) -> AVAudioPCMBuffer? {
        let frames = AVAudioFrameCount(Double(buffer.frameLength) * format.sampleRate / buffer.format.sampleRate) + 64
        guard let out = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: frames) else { return nil }
        var given = false
        var problem: NSError?
        let status = converter.convert(to: out, error: &problem) { _, status in
            if given {
                status.pointee = .noDataNow
                return nil
            }
            given = true
            status.pointee = .haveData
            return buffer
        }
        return status == .error || out.frameLength == 0 ? nil : out
    }

    /// Ends the line: the microphone stays on for `tail` seconds after the tap, then the text is finished.
    func stop(tail: Double = 0.6) async -> LiveHeard {
        guard listening, !ending, let analyzer, let collected else {
            return LiveHeard(failure: "notListening", milliseconds: 0)
        }
        let tapped = ContinuousClock.now
        ending = true
        defer {
            ending = false
            cancel()
        }
        try? await Task.sleep(for: .seconds(tail))
        engine.inputNode.removeTap(onBus: 0)
        engine.stop()
        input?.finish()
        let tally = tally
        do {
            try await limited(20) {
                try await analyzer.finalizeAndFinishThroughEndOfInput()
                try await collected.value
            }
            let text = tally.text.trimmingCharacters(in: .whitespacesAndNewlines)
            return LiveHeard(
                text: text, milliseconds: milliseconds(since: started), stopToFinal: milliseconds(since: tapped),
                shown: shown, sureness: tally.sureness
            )
        } catch {
            if askedConfidence { withoutConfidence = true }
            return LiveHeard(failure: failureKind(error), milliseconds: milliseconds(since: started), shown: shown)
        }
    }

    /// Drops a listen without keeping anything.
    func cancel() {
        if engine.isRunning {
            engine.inputNode.removeTap(onBus: 0)
            engine.stop()
        }
        input?.finish()
        input = nil
        collected?.cancel()
        collected = nil
        if let analyzer { Task { await analyzer.cancelAndFinishNow() } }
        analyzer = nil
        listening = false
        tally = Tally()
    }
}
