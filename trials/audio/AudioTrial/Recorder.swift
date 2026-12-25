import AVFoundation
import Observation
import UIKit

/// Records lines, and long recordings that go on while the phone is locked. Sound stays in this app's own folder.
@MainActor @Observable
final class Recorder {
    /// The line being recorded.
    private(set) var line: Take?
    /// Whether a line was ended by the tap and is recording its last moment.
    private(set) var ending = false
    /// The long recording's file while it runs.
    private(set) var running: URL?
    /// Seconds since the long recording started.
    private(set) var elapsed: Double = 0

    @ObservationIgnored private var recorder: AVAudioRecorder?
    @ObservationIgnored private var watch: Task<Void, Never>?
    @ObservationIgnored private var observers: [NSObjectProtocol] = []
    @ObservationIgnored private var run: RecordingRun?
    @ObservationIgnored private var silent = false
    @ObservationIgnored private var started = ContinuousClock.now
    @ObservationIgnored private var changed: ((RecordingRun) -> Void)?

    nonisolated static let folder: URL = {
        var folder = URL.applicationSupportDirectory.appending(path: "recordings", directoryHint: .isDirectory)
        // Protected until the first unlock after a restart, so writing goes on once the phone locks.
        try? FileManager.default.createDirectory(
            at: folder, withIntermediateDirectories: true,
            attributes: [.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication]
        )
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try? folder.setResourceValues(values)
        return folder
    }()

    nonisolated static let visitFile = folder.appending(path: "visit.caf")
    nonisolated static let halfHourFile = folder.appending(path: "half-hour.caf")
    nonisolated private static let draft = folder.appending(path: "draft.caf")

    nonisolated static func file(_ take: Take) -> URL {
        folder.appending(path: "reader\(take.reader)-\(take.round.rawValue)-\(take.line).caf")
    }

    nonisolated static func exists(_ file: URL) -> Bool { FileManager.default.fileExists(atPath: file.path) }

    nonisolated static var count: Int {
        ((try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? []).count
    }

    /// Deletes every recording; answers how many are left.
    func deleteAll() -> Int {
        cancelLine()
        stopRun()
        for file in (try? FileManager.default.contentsOfDirectory(at: Self.folder, includingPropertiesForKeys: nil)) ?? [] {
            try? FileManager.default.removeItem(at: file)
        }
        return Self.count
    }

    // MARK: The session

    /// Opens the microphone ahead of the first line, so its first word isn't lost.
    func open() throws {
        let session = AVAudioSession.sharedInstance()
        try session.setCategory(.record, mode: .default)
        try session.setActive(true)
    }

    /// Gives the microphone back, for the keyboard's to use.
    func close() {
        guard line == nil, running == nil else { return }
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }

    private func begin(_ file: URL) throws -> AVAudioRecorder {
        try open()
        try? FileManager.default.removeItem(at: file)
        let recorder = try AVAudioRecorder(url: file, settings: [
            AVFormatIDKey: kAudioFormatLinearPCM,
            AVSampleRateKey: 48000,
            AVNumberOfChannelsKey: 1,
            AVLinearPCMBitDepthKey: 16,
            AVLinearPCMIsFloatKey: false,
            AVLinearPCMIsBigEndianKey: false,
        ])
        guard recorder.prepareToRecord() else { throw Failure("cantPrepare") }
        try? FileManager.default.setAttributes(
            [.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication], ofItemAtPath: file.path
        )
        guard recorder.record() else { throw Failure("cantRecord") }
        return recorder
    }

    // MARK: A line

    /// Starts a line over. The kept recording changes only when the line is finished.
    func startLine(_ take: Take) throws {
        cancelLine()
        recorder = try begin(Self.draft)
        line = take
    }

    /// Ends the line and keeps it. The recording goes on for `tail` seconds after the tap, in case the last word
    /// was still being said; `tapAt` is where in the recording the tap came.
    func finishLine(tail: Double = 0.6) async throws -> (take: Take, tapAt: Double) {
        guard let take = line, let recorder, !ending else { throw Failure("notRecording") }
        let tapAt = recorder.currentTime
        if tail > 0 {
            ending = true
            defer { ending = false }
            try? await Task.sleep(for: .seconds(tail))
            // Started over or left meanwhile.
            guard self.recorder === recorder, line == take else { throw Failure("notRecording") }
        }
        let whole = recorder.isRecording
        recorder.stop()
        self.recorder = nil
        line = nil
        guard whole else { throw Failure("interrupted") }
        let file = Self.file(take)
        try? FileManager.default.removeItem(at: file)
        try FileManager.default.moveItem(at: Self.draft, to: file)
        return (take, tapAt)
    }

    func cancelLine() {
        guard line != nil else { return }
        recorder?.stop()
        recorder = nil
        line = nil
        try? FileManager.default.removeItem(at: Self.draft)
    }

    // MARK: A long recording

    /// Records until stopped or, with a limit in seconds, until then. `changed` gets the run's numbers as they come.
    func startRun(_ file: URL, limit: Double? = nil, changed: @escaping (RecordingRun) -> Void) throws {
        cancelLine()
        stopRun()
        let recorder = try begin(file)
        self.recorder = recorder
        self.changed = changed
        running = file
        elapsed = 0
        silent = false
        started = .now
        let input = AVAudioSession.sharedInstance().currentRoute.inputs.first?.portType.rawValue ?? "none"
        let run = RecordingRun(
            startedAt: .now, batteryStart: Phone.battery, heatStart: Phone.heat, input: input,
            lowPowerMode: ProcessInfo.processInfo.isLowPowerModeEnabled, heatHighest: Phone.heat
        )
        self.run = run
        changed(run)
        listenForInterruptions()
        watch = Task { [weak self] in
            var last = ContinuousClock.now
            var recorded = 0.0
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(2))
                guard let self, !Task.isCancelled, let recorder = self.recorder else { return }
                let passed = Double(milliseconds(since: last)) / 1000
                last = .now
                self.elapsed = self.clock
                self.look(passed: passed, recorded: max(0, recorder.currentTime - recorded))
                recorded = recorder.currentTime
                if let limit, self.elapsed >= limit { return self.stopRun() }
            }
        }
    }

    func stopRun() {
        guard let file = running else { return }
        watch?.cancel()
        watch = nil
        observers.forEach(NotificationCenter.default.removeObserver)
        observers = []
        let clock = clock
        recorder?.stop()
        recorder = nil
        running = nil
        if var run {
            run.endedAt = .now
            run.batteryEnd = Phone.battery
            run.heatEnd = Phone.heat
            run.clockSeconds = clock
            // The file's own length: what was really written.
            run.recordedSeconds = (try? AVAudioFile(forReading: file)).map {
                Double($0.length) / $0.processingFormat.sampleRate
            }
            changed?(run)
        }
        run = nil
        changed = nil
    }

    private var clock: Double { Double(milliseconds(since: started)) / 1000 }

    /// Notes the last few seconds: locked, in the background, plugged in, heat, and any gap.
    private func look(passed: Double, recorded: Double) {
        guard var run else { return }
        if Phone.isInBackground { run.backgroundSeconds += passed }
        if Phone.isLocked { run.lockedSeconds += passed }
        if Phone.isPluggedIn { run.pluggedInSeconds += passed }
        let highest = Phone.heats.firstIndex(of: run.heatHighest ?? "") ?? 0
        if let heat = Phone.heats.firstIndex(of: Phone.heat), heat > highest {
            run.heatHighest = Phone.heat
            run.events.append(RecordingEvent(at: clock, what: "heat \(Phone.heat)"))
        }
        // The recorder reads 0 while it is stopped: one note, until sound comes again.
        if recorded > 0 { silent = false }
        if passed - recorded > 1, !silent {
            silent = recorded == 0
            run.events.append(RecordingEvent(at: clock, what: "gap of \((passed - recorded).formatted(.number.precision(.fractionLength(1)))) s"))
        }
        self.run = run
        changed?(run)
    }

    private func note(_ what: String) {
        run?.events.append(RecordingEvent(at: clock, what: what))
        if let run { changed?(run) }
    }

    private func listenForInterruptions() {
        let center = NotificationCenter.default
        observers = [
            center.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] note in
                let type = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt
                let ended = type == AVAudioSession.InterruptionType.ended.rawValue
                MainActor.assumeIsolated { self?.interrupted(ended: ended) }
            },
            center.addObserver(forName: AVAudioSession.routeChangeNotification, object: nil, queue: .main) { [weak self] _ in
                let input = AVAudioSession.sharedInstance().currentRoute.inputs.first?.portType.rawValue ?? "none"
                MainActor.assumeIsolated { self?.note("microphone \(input)") }
            },
            center.addObserver(forName: AVAudioSession.mediaServicesWereResetNotification, object: nil, queue: .main) { [weak self] _ in
                MainActor.assumeIsolated { self?.note("sound system restarted") }
            },
        ]
    }

    private func interrupted(ended: Bool) {
        note(ended ? "interruption ended" : "interrupted")
        guard ended else { return }
        try? AVAudioSession.sharedInstance().setActive(true)
        note(recorder?.record() == true ? "recording again" : "couldn't record again")
    }
}
