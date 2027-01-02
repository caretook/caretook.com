@preconcurrency import AVFoundation
import Capacitor
import CoreMedia
import Speech
import UIKit

/// Listens for the page (app/lib/native/dictation.ts): the microphone in, the words said out, heard by the
/// phone's own dictation with a list of names as hints. The sound is only ever pieces in memory, handed to the
/// phone's speech and dropped once heard: nothing is stored, and nothing is sent. It knows nothing of what is
/// said for. It never logs, and a failure answers its kind only: a message could hold what was said.
@objc(Dictation)
class Dictation: CAPPlugin, CAPBridgedPlugin {
    let identifier = "Dictation"
    let jsName = "Dictation"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cancel", returnType: CAPPluginReturnPromise)
    ]

    // One rule above all: with no take in hand, the microphone is off and the recording session given back.
    // A take is in hand from before its microphone opens until it is closed: `held` while it listens, `ending`
    // through a stop's tail. Every way out goes through the take's `close()`, and `drop()` closes both.
    //
    // Every take has the id the page gave it. Each event carries it, and a stop or a cancel names it: an
    // earlier take's late answer is never told as the present one's, and a late call never ends another take.

    /// The take that listens, a `DictationTake`: only ever made where the phone can listen.
    @MainActor private var held: AnyObject?
    /// The take a stop or the time limit is ending: its microphone may still be open, for the tail.
    @MainActor private var ending: AnyObject?
    /// The id of the take in hand (`held`, else `ending`), else of the one still starting or being heard.
    @MainActor private var takeId: String?
    /// Rises with each start and end, so a start still waiting (for the permission, for Apple's speech files)
    /// knows it is over.
    @MainActor private var turn = 0
    @MainActor private var watching: [NSObjectProtocol] = []
    /// A take past its limit, heard or being heard: a stop that comes for it answers with what it gives.
    @MainActor private var atLimit: Task<(text: String, floor: Double)?, Never>?

    /// The page's own loads, watched: a page that loads anew holds no take.
    private var pageLoads: NSKeyValueObservation?

    /// A page that died mid-take (its web content crashed, or it was reloaded) ran no cancel. The page that
    /// loads after it knows of no take, so whatever take there is ends as it starts to load.
    override public func load() {
        pageLoads = bridge?.webView?.observe(\.isLoading, options: [.new]) { [weak self] _, change in
            guard change.newValue == true else { return }
            Task { @MainActor in self?.drop() }
        }
    }

    /// Whether this phone can listen in the page's `language` ("en", "es"): iOS 26 or later, its dictation offering it.
    @objc func available(_ call: CAPPluginCall) {
        guard #available(iOS 26.0, *), let language = call.getString("language") else {
            return call.resolve(["able": false])
        }
        Task {
            let able = await DictationTake.locale(for: language) != nil
            call.resolve(["able": able])
        }
    }

    /// Answers once sound flows from the microphone, or rejects with the kind: `denied`, `unready`, `failed`.
    /// `take` is the id the page gives this take, `language` what will be spoken.
    @objc func start(_ call: CAPPluginCall) {
        guard #available(iOS 26.0, *) else { return call.reject("unsupported", "unsupported") }
        let names = (call.getArray("names") ?? []).compactMap { $0 as? String }
        guard let id = call.getString("take"), let language = call.getString("language") else {
            return call.reject("failed", "failed")
        }
        Task { @MainActor in
            self.drop()
            let mine = self.turn
            self.takeId = id
            do {
                guard await AVAudioApplication.requestRecordPermission() else { throw DictationFailure.denied }
                guard mine == self.turn else { throw DictationFailure.failed }
                // Apple's speech files may have to be fetched, and a fetch can hang: past the limit the person
                // is told it isn't ready, and the fetch goes on for the next tap.
                let take: DictationTake
                do {
                    take = try await limited(DictationTake.readyPatience, stops: false) {
                        try await DictationTake.ready(names: names, language: language)
                    }
                } catch {
                    throw DictationFailure.unready
                }
                guard mine == self.turn else { throw DictationFailure.failed }
                take.onPreview = { [weak self] text in
                    guard let self, mine == self.turn else { return }
                    self.notifyListeners("preview", data: ["take": id, "text": text])
                }
                take.onLimit = { [weak self] in
                    guard let self, mine == self.turn else { return }
                    Task { @MainActor in await self.endByPhone(take, id: id) }
                }
                self.held = take
                try take.listen()
                self.watch(take, id: id)
                call.resolve()
            } catch {
                if mine == self.turn { self.drop() }
                let kind = (error as? DictationFailure ?? .failed).rawValue
                call.reject(kind, kind)
            }
        }
    }

    /// Ends the take and answers what was said, with the room's noise floor; rejects `failed` when the hearing
    /// fails or gives no words, or when `take` isn't the present take.
    @objc func stop(_ call: CAPPluginCall) {
        guard #available(iOS 26.0, *) else { return call.reject("unsupported", "unsupported") }
        let asked = call.getString("take")
        Task { @MainActor in
            guard let asked, asked == self.takeId else { return call.reject("failed", "failed") }
            if let atLimit = self.atLimit {
                guard let heard = await atLimit.value else { return call.reject("failed", "failed") }
                return call.resolve(["text": heard.text, "floor": heard.floor])
            }
            guard let take = self.held as? DictationTake else { return call.reject("failed", "failed") }
            // From here the take is this call's alone to answer for. It stays in hand, as `ending`, until its
            // microphone is closed: a start or a cancel during the tail closes it first.
            self.turn += 1
            self.unwatch()
            self.held = nil
            self.ending = take
            let heard = await take.finish(tail: DictationTake.tail) { [weak self] in
                guard let self, self.ending === take else { return }
                self.ending = nil
                self.takeId = nil
            }
            if let heard {
                call.resolve(["text": heard.text, "floor": heard.floor])
            } else {
                call.reject("failed", "failed")
            }
        }
    }

    /// Ends a take with no answer; what was said is dropped. Only the present take, named by `take`.
    @objc func cancel(_ call: CAPPluginCall) {
        let asked = call.getString("take")
        Task { @MainActor in
            if let asked, asked == self.takeId { self.drop() }
            call.resolve()
        }
    }

    /// The phone ends the take: its time limit, or a call or another app taking the microphone. What was said is
    /// heard as after a stop, and the page is told what it gave.
    @available(iOS 26.0, *)
    @MainActor private func endByPhone(_ take: DictationTake, id: String) async {
        guard held === take else { return }
        turn += 1
        unwatch()
        held = nil
        ending = take
        let hearing = Task { @MainActor in
            await take.finish(tail: 0) { [weak self] in
                guard let self, self.ending === take else { return }
                self.ending = nil
            }
        }
        atLimit = hearing
        let heard = await hearing.value
        // Cancelled, or another take begun, while it was heard: this answer is nobody's.
        guard atLimit == hearing else { return }
        // The answer stays, with the take's id, until the next start or cancel: a stop tapped while it was
        // heard, or just after, has the same answer, and the page no longer listens for this.
        if let heard {
            notifyListeners("ended", data: ["take": id, "text": heard.text, "floor": heard.floor])
        } else {
            notifyListeners("ended", data: ["take": id, "why": "failed"])
        }
    }

    /// Ends whatever take there is, keeping nothing: the microphone closes and the session is given back.
    @MainActor private func drop() {
        turn += 1
        unwatch()
        if #available(iOS 26.0, *) {
            (held as? DictationTake)?.cancel()
            (ending as? DictationTake)?.cancel()
        }
        held = nil
        ending = nil
        takeId = nil
        atLimit = nil
    }

    /// While a take listens: it ends with nothing as the app is left, and with the words so far as a call or another
    /// app takes the microphone, which nobody chose. A headset put on or taken off stops the microphone: it opens
    /// again with the one there is now, and where it can't, the take ends with the words so far too.
    @available(iOS 26.0, *)
    @MainActor private func watch(_ take: DictationTake, id: String) {
        unwatch()
        let center = NotificationCenter.default
        let left: @Sendable (Notification) -> Void = { [weak self] _ in
            Task { @MainActor in
                guard let self, self.held != nil, let id = self.takeId else { return }
                self.drop()
                self.notifyListeners("ended", data: ["take": id, "why": "left"])
            }
        }
        watching = [
            center.addObserver(
                forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main, using: left
            ),
            center.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] note in
                let type = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt
                guard type == AVAudioSession.InterruptionType.began.rawValue else { return }
                Task { @MainActor [weak self] in
                    guard #available(iOS 26.0, *), let self, let id = self.takeId,
                          let take = self.held as? DictationTake
                    else { return }
                    await self.endByPhone(take, id: id)
                }
            },
            center.addObserver(forName: .AVAudioEngineConfigurationChange, object: take.engine, queue: .main) {
                [weak self, weak take] _ in
                Task { @MainActor [weak self, weak take] in
                    guard let self, let take, self.held === take else { return }
                    if (try? take.reopen()) == nil { await self.endByPhone(take, id: id) }
                }
            }
        ]
    }

    @MainActor private func unwatch() {
        for one in watching { NotificationCenter.default.removeObserver(one) }
        watching = []
    }
}

/// Why a take didn't start. The raw value is what the page is told.
private enum DictationFailure: String, Error {
    /// The microphone was refused.
    case denied
    /// Apple's speech files aren't on the phone and couldn't be fetched.
    case unready
    case failed
}

/// One take: the microphone's sound kept in memory and shown as words while it is spoken, then heard once, whole.
@available(iOS 26.0, *)
@MainActor
private final class DictationTake {
    /// How long the microphone stays on after Stop, in seconds, so the last word isn't cut.
    static let tail = 0.6
    /// The longest a take runs, in seconds.
    static let limit = 60.0
    /// The longest a start waits for the phone's speech files, in seconds.
    static let readyPatience = 15.0
    /// The longest the hearing after a stop may take, in seconds.
    static let patience = 20.0

    var onPreview: ((String) -> Void)?
    var onLimit: (() -> Void)?

    private let names: [String]
    private let locale: Locale
    private let format: AVAudioFormat
    let engine = AVAudioEngine()
    private let kept = KeptSound()
    private var input: AsyncStream<AnalyzerInput>.Continuation?
    private var preview: SpeechAnalyzer?
    private var previewing: Task<Void, Never>?
    private var timer: Task<Void, Never>?
    private var listening = false
    /// The recording session is ours from before the microphone starts, so a failed start gives it back too.
    private var sessionOpen = false

    private init(names: [String], locale: Locale, format: AVAudioFormat) {
        self.names = names
        self.locale = locale
        self.format = format
    }

    /// The regions tried for each language the page speaks, when the phone's own isn't one of it.
    private static let regions = ["en": ["en-US"], "es": ["es-US", "es-MX", "es-ES"]]

    /// The region of the language the phone's dictation offers: the phone's own when it speaks it, else the first
    /// of `regions`. Nil for a language the page has none for.
    static func locale(for language: String) async -> Locale? {
        guard let regions = regions[language] else { return nil }
        var wanted = regions.map(Locale.init(identifier:))
        if Locale.current.language.languageCode?.identifier == language { wanted.insert(Locale.current, at: 0) }
        for one in wanted {
            if let found = await DictationTranscriber.supportedLocale(equivalentTo: one) { return found }
        }
        return nil
    }

    /// Dictation that hears a whole take at once.
    private nonisolated static func whole(_ locale: Locale) -> DictationTranscriber {
        module(locale, .longDictation)
    }

    /// Dictation that gives its words as they come, for the preview.
    private nonisolated static func asSpoken(_ locale: Locale) -> DictationTranscriber {
        module(locale, .progressiveShortDictation)
    }

    private nonisolated static func module(_ locale: Locale, _ preset: DictationTranscriber.Preset) -> DictationTranscriber {
        DictationTranscriber(
            locale: locale, contentHints: preset.contentHints, transcriptionOptions: preset.transcriptionOptions,
            reportingOptions: preset.reportingOptions, attributeOptions: preset.attributeOptions
        )
    }

    /// A take ready to listen: the language is offered and Apple's speech files are on the phone, fetched if not.
    static func ready(names: [String], language: String) async throws -> DictationTake {
        guard let locale = await locale(for: language) else { throw DictationFailure.unready }
        let modules: [any SpeechModule] = [whole(locale), asSpoken(locale)]
        do {
            try await reserve(locale)
            if let request = try await AssetInventory.assetInstallationRequest(supporting: modules) {
                try await request.downloadAndInstall()
            }
        } catch {
            throw DictationFailure.unready
        }
        guard let format = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: modules) else {
            throw DictationFailure.unready
        }
        return DictationTake(names: names, locale: locale, format: format)
    }

    /// Makes room for the language among the ones the phone holds for this app: it has a maximum.
    private static func reserve(_ locale: Locale) async throws {
        let wanted = locale.identifier(.bcp47)
        let reserved = await AssetInventory.reservedLocales
        if reserved.contains(where: { $0.identifier(.bcp47) == wanted }) { return }
        for old in reserved.prefix(max(0, reserved.count + 1 - AssetInventory.maximumReservedLocales)) {
            _ = await AssetInventory.release(reservedLocale: old)
        }
        _ = try await AssetInventory.reserve(locale: locale)
    }

    /// Opens the microphone. Every piece of sound is kept from the first one; the preview is set up after, and
    /// gets the same pieces from the start.
    func listen() throws {
        let session = AVAudioSession.sharedInstance()
        try session.setCategory(.record, mode: .default)
        try session.setActive(true)
        sessionOpen = true
        let (sound, input) = AsyncStream.makeStream(of: AnalyzerInput.self)
        self.input = input
        try openMicrophone(into: input)
        listening = true
        // The phone locks itself untouched, which would end the take and lose what was said.
        UIApplication.shared.isIdleTimerDisabled = true
        timer = Task { [weak self] in
            try? await Task.sleep(for: .seconds(Self.limit))
            guard !Task.isCancelled else { return }
            self?.onLimit?()
        }
        previewing = Task { [weak self] in await self?.showWords(of: sound) }
    }

    /// The microphone as it is now, its sound in the analyzer's format: kept, and given to the preview.
    private func openMicrophone(into input: AsyncStream<AnalyzerInput>.Continuation) throws {
        let microphone = engine.inputNode
        let from = microphone.outputFormat(forBus: 0)
        guard from.sampleRate > 0, from.channelCount > 0, let converter = AVAudioConverter(from: from, to: format)
        else { throw DictationFailure.failed }
        microphone.removeTap(onBus: 0)
        microphone.installTap(onBus: 0, bufferSize: 4096, format: from, block: Self.feed(kept, input, converter, format))
        engine.prepare()
        try engine.start()
    }

    /// The phone changed its microphone, which stopped this one: on with the new one, what was said so far kept.
    func reopen() throws {
        guard listening, let input else { return }
        engine.stop()
        try openMicrophone(into: input)
    }

    /// The words so far, as they change. A preview that fails is dropped, and the take goes on.
    private func showWords(of sound: AsyncStream<AnalyzerInput>) async {
        let transcriber = Self.asSpoken(locale)
        let analyzer = SpeechAnalyzer(modules: [transcriber])
        preview = analyzer
        let words = Words()
        do {
            try await analyzer.setContext(context())
            try await analyzer.start(inputSequence: sound)
            for try await result in transcriber.results {
                words.take(String(result.text.characters), final: result.isFinal, range: result.range)
                if Task.isCancelled { return }
                onPreview?(words.text)
            }
        } catch {
            // The take's own words come from the hearing after Stop.
        }
    }

    private func context() -> AnalysisContext {
        let context = AnalysisContext()
        context.contextualStrings = [.general: names]
        return context
    }

    /// What the microphone calls with each piece of sound, on its own thread: made here, tied to no actor.
    private nonisolated static func feed(
        _ kept: KeptSound, _ input: AsyncStream<AnalyzerInput>.Continuation, _ converter: AVAudioConverter,
        _ format: AVAudioFormat
    ) -> AVAudioNodeTapBlock {
        { buffer, _ in
            kept.note(level: level(of: buffer))
            guard let piece = convert(buffer, with: converter, to: format) else { return }
            kept.add(piece)
            input.yield(AnalyzerInput(buffer: piece))
        }
    }

    /// How loud one piece is, in dBFS: 0 is the loudest the microphone can give.
    private nonisolated static func level(of buffer: AVAudioPCMBuffer) -> Double? {
        guard let samples = buffer.floatChannelData?[0], buffer.frameLength > 0 else { return nil }
        var sum = 0.0
        for at in 0..<Int(buffer.frameLength) { sum += Double(samples[at]) * Double(samples[at]) }
        return 20 * log10(max((sum / Double(buffer.frameLength)).squareRoot(), 1e-6))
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

    /// Closes the microphone and the preview. The kept sound stays until it is heard or dropped.
    private func close() {
        timer?.cancel()
        timer = nil
        if listening {
            engine.inputNode.removeTap(onBus: 0)
            engine.stop()
            UIApplication.shared.isIdleTimerDisabled = false
        }
        // Also when the microphone never started: other apps get their sound back.
        if sessionOpen {
            try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        }
        sessionOpen = false
        listening = false
        input?.finish()
        input = nil
        previewing?.cancel()
        previewing = nil
        if let preview { Task { await preview.cancelAndFinishNow() } }
        preview = nil
        onPreview = nil
        onLimit = nil
    }

    /// Ends the take: the microphone stays on for `tail` seconds more, then the kept sound is heard once, whole,
    /// and dropped. Nil when the hearing fails or gives no words.
    /// `closed` runs the moment the microphone is off, before the hearing. A take cancelled during the tail is
    /// already closed, and gives nothing.
    func finish(tail: Double, closed: () -> Void = {}) async -> (text: String, floor: Double)? {
        guard listening else { return nil }
        if tail > 0 { try? await Task.sleep(for: .seconds(tail)) }
        guard listening else { return nil }
        close()
        closed()
        let (pieces, floor) = kept.take()
        guard !pieces.isEmpty else { return nil }
        let (locale, context) = (locale, context())
        let text = try? await limited(Self.patience) { try await Self.hear(pieces, locale: locale, context: context) }
        guard let text, !text.isEmpty else { return nil }
        return (text, floor)
    }

    /// Ends the take and drops its sound unheard.
    func cancel() {
        close()
        _ = kept.take()
    }

    /// The words in the kept sound, heard once from its first piece to its last.
    private nonisolated static func hear(
        _ pieces: [AVAudioPCMBuffer], locale: Locale, context: AnalysisContext
    ) async throws -> String {
        let transcriber = whole(locale)
        let words = Words()
        // What comes back is awaited from before the first sound, or the start could be lost.
        let collected = Task {
            for try await result in transcriber.results {
                words.take(String(result.text.characters), final: result.isFinal, range: result.range)
            }
        }
        let analyzer = SpeechAnalyzer(modules: [transcriber])
        do {
            try await analyzer.setContext(context)
            let feed = PieceFeed(pieces)
            let sound = AsyncStream<AnalyzerInput>(unfolding: { feed.next() })
            if let last = try await analyzer.analyzeSequence(sound) {
                try await analyzer.finalizeAndFinish(through: last)
            } else {
                await analyzer.cancelAndFinishNow()
            }
            try await collected.value
        } catch {
            await analyzer.cancelAndFinishNow()
            collected.cancel()
            throw error
        }
        return words.text.trimmingCharacters(in: .whitespacesAndNewlines)
    }
}

/// A take's sound, in memory only, and how loud each piece of it was. The microphone's thread adds to it.
@available(iOS 26.0, *)
private final class KeptSound: @unchecked Sendable {
    private let lock = NSLock()
    private var pieces: [AVAudioPCMBuffer] = []
    private var levels: [Double] = []

    func add(_ piece: AVAudioPCMBuffer) { lock.withLock { pieces.append(piece) } }

    func note(level: Double?) {
        guard let level else { return }
        lock.withLock { levels.append(level) }
    }

    /// Hands the sound on and forgets it, with the room's noise floor: the level a tenth of the pieces were
    /// under, the quiet between the words.
    func take() -> (pieces: [AVAudioPCMBuffer], floor: Double) {
        lock.withLock {
            defer {
                pieces = []
                levels = []
            }
            let sorted = levels.sorted()
            return (pieces, sorted.isEmpty ? -120 : sorted[sorted.count / 10])
        }
    }
}

/// A take's pieces, handed to the hearing one at a time.
@available(iOS 26.0, *)
private final class PieceFeed: @unchecked Sendable {
    private let lock = NSLock()
    private var rest: IndexingIterator<[AVAudioPCMBuffer]>

    init(_ pieces: [AVAudioPCMBuffer]) { rest = pieces.makeIterator() }

    func next() -> AnalyzerInput? { lock.withLock { rest.next().map { AnalyzerInput(buffer: $0) } } }
}

/// The text a listen gives back, pieced together: what is finished, then what came after it and isn't yet.
@available(iOS 26.0, *)
private final class Words: @unchecked Sendable {
    private let lock = NSLock()
    private var finished = ""
    private var unfinished: [(range: CMTimeRange, text: String)] = []

    func take(_ text: String, final: Bool, range: CMTimeRange) {
        lock.withLock {
            if final {
                finished += text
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

    var text: String { lock.withLock { finished + unfinished.map(\.text).joined() } }
}

/// Runs work with a limit in seconds; past it, it throws at once and the work is told to stop (or, with
/// `stops` false, left to end by itself, its answer dropped).
private func limited<T: Sendable>(
    _ seconds: Double, stops: Bool = true, _ work: @escaping @Sendable () async throws -> T
) async throws -> T {
    let answer = FirstAnswer<T>()
    return try await withCheckedThrowingContinuation { continuation in
        answer.wait(continuation)
        let task = Task {
            do { answer.give(.success(try await work())) } catch { answer.give(.failure(error)) }
        }
        Task {
            try? await Task.sleep(for: .seconds(seconds))
            answer.give(.failure(DictationFailure.failed))
            if stops { task.cancel() }
        }
    }
}

/// Hands on the first answer and drops the rest.
private final class FirstAnswer<T: Sendable>: @unchecked Sendable {
    private let lock = NSLock()
    private var continuation: CheckedContinuation<T, Error>?

    func wait(_ continuation: CheckedContinuation<T, Error>) { lock.withLock { self.continuation = continuation } }

    func give(_ answer: Result<T, Error>) {
        let waiting = lock.withLock {
            defer { continuation = nil }
            return continuation
        }
        waiting?.resume(with: answer)
    }
}
