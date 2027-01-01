import Foundation

/// What changed is sent at most once every `every` seconds, the last change always: `changed()` asks for a
/// send, and `send` runs at once or when the wait is over. Its own type, with nothing of the camera in it, so
/// it runs in a test (`scripts/scan-check/sendGate.swift`).
@MainActor final class SendGate {
    private var waiting: DispatchWorkItem?
    private var lastSent = Date.distantPast
    private let every: TimeInterval
    private let send: @MainActor () -> Void

    init(every: TimeInterval, send: @escaping @MainActor () -> Void) {
        self.every = every
        self.send = send
    }

    /// Something changed: a send is on its way, unless one waits already.
    func changed() {
        guard waiting == nil else { return }
        let wait = max(0, every - Date().timeIntervalSince(lastSent))
        let work = DispatchWorkItem { [weak self] in
            MainActor.assumeIsolated { self?.fire() }
        }
        waiting = work
        DispatchQueue.main.asyncAfter(deadline: .now() + wait, execute: work)
    }

    /// Nothing waits any more: the scan was held, forgotten or ended. The next change is sent as the first was.
    func drop() {
        waiting?.cancel()
        waiting = nil
    }

    private func fire() {
        waiting = nil
        lastSent = Date()
        send()
    }
}
