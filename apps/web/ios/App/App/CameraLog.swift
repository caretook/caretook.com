import AVFoundation

/// A test build's own account of the scanner's camera, for a fault only a phone shows: what happened and how many
/// milliseconds it took, as kinds and numbers, never a word of what was read. A line of JSON each in the app's caches,
/// which no backup holds; sent nowhere, and fetched by cable. A released app writes nothing.
enum CameraLog {
    static func note(_ what: String, _ more: @autoclosure () -> [String: Any] = [:]) {
        #if DEBUG
        var line = more()
        line["what"] = what
        line["at"] = Date().timeIntervalSince1970
        line["heat"] = ProcessInfo.processInfo.thermalState.rawValue
        guard JSONSerialization.isValidJSONObject(line), let said = try? JSONSerialization.data(withJSONObject: line)
        else { return print("CameraLog: \"\(what)\" is no JSON") }
        queue.async { write(said) }
        #endif
    }

    /// The last photo our camera took, in a test build, until the page has had it read.
    @MainActor static var shot: Data? {
        didSet {
            #if !DEBUG
            if shot != nil { shot = nil }
            #endif
        }
    }

    /// The photo just taken was read, with words or none. A test build keeps the last one of our camera without, to see
    /// what was wrong with it: one file in the app's caches, locked with the phone, in no backup and sent nowhere. The
    /// next one takes its place, and a photo that reads takes it away. A released app keeps none.
    static func read(words: Bool) {
        #if DEBUG
        Task { @MainActor in
            guard let photo = shot else { return }
            shot = nil
            queue.async {
                guard let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first
                else { return }
                let file = caches.appendingPathComponent("scan-failed-photo.jpg")
                if words { return (try? FileManager.default.removeItem(at: file)) ?? () }
                try? photo.write(to: file, options: [.atomic, .completeFileProtection])
            }
        }
        #endif
    }

    #if DEBUG
    private static let queue = DispatchQueue(label: "com.caretook.camera-log")
    private static let most = 256 * 1024

    private static func write(_ line: Data) {
        guard let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first
        else { return print("CameraLog: no caches folder") }
        let file = caches.appendingPathComponent("scan-camera.log")
        let before = (try? Data(contentsOf: file)) ?? Data()
        // Full: the older half goes, from a line's end.
        let half = before.count > most ? before.suffix(most / 2).drop { $0 != 0x0A }.dropFirst() : before[...]
        do {
            try (Data(half) + line + Data([0x0A])).write(to: file, options: .atomic)
        } catch {
            // Its kind alone: the line that is lost is the only other trace.
            let kind = error as NSError
            print("CameraLog: a line wasn't written, \(kind.domain) \(kind.code)")
        }
    }

    /// Why the phone stopped a camera session, whoever's it is: heard from the first scan on.
    static let listening: Void = {
        let center = NotificationCenter.default
        let hear = { (name: Notification.Name, what: String, kind: @escaping (Notification) -> Int?) in
            _ = center.addObserver(forName: name, object: nil, queue: nil) { news in
                note(what, kind(news).map { ["kind": $0] } ?? [:])
            }
        }
        hear(.AVCaptureSessionWasInterrupted, "interrupted") {
            ($0.userInfo?[AVCaptureSessionInterruptionReasonKey] as? NSNumber)?.intValue
        }
        hear(.AVCaptureSessionInterruptionEnded, "interruptionEnded") { _ in nil }
        hear(.AVCaptureSessionRuntimeError, "sessionError") {
            ($0.userInfo?[AVCaptureSessionErrorKey] as? NSError)?.code
        }
        hear(.AVCaptureSessionDidStartRunning, "sessionRuns") { _ in nil }
        hear(.AVCaptureSessionDidStopRunning, "sessionStopped") { _ in nil }
    }()
    #endif
}
