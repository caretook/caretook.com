import Foundation

/// How long a still picture lies over the cameras while they change hands: from `begin` until the scanner is back
/// with a moving picture (`letGo`), and never without an end of its own, for a picture left standing looks like a
/// scanner that froze. `lift` takes it away, once for each `begin`: slowly when a live picture is under it, at once
/// when the scan is over (`drop`). Its own type, with nothing of the camera in it, so it runs in a test
/// (`scripts/scan-check/checkPictureHold.swift`).
@MainActor final class PictureHold {
    struct Times {
        /// How long the live picture must have moved, its light settled.
        var settled: TimeInterval = 0.4
        /// How long a scanner that is back may take to show one.
        var back: TimeInterval = 2.5
        /// The longest it lies there, whatever comes or doesn't.
        var longest: TimeInterval = 6
        var every: TimeInterval = 0.05
    }

    private let times: Times
    private let live: @MainActor () -> Bool
    private let lift: @MainActor (_ slowly: Bool) -> Void
    private var timer: Timer?
    private var began = Date.distantPast
    private var backSince: Date?
    private var liveSince: Date?
    private var ready: @MainActor () -> Bool = { true }

    /// `live`: whether the scanner's picture moves.
    init(times: Times = Times(), live: @escaping @MainActor () -> Bool, lift: @escaping @MainActor (Bool) -> Void) {
        self.times = times
        self.live = live
        self.lift = lift
    }

    func begin() {
        drop()
        began = Date()
        let timer = Timer(timeInterval: times.every, repeats: true) { [weak self] _ in
            MainActor.assumeIsolated { self?.look() }
        }
        RunLoop.main.add(timer, forMode: .common)
        self.timer = timer
    }

    /// The scanner is back, or was asked to be: the picture goes once it moves, and `ready` says so too.
    func letGo(when ready: @escaping @MainActor () -> Bool = { true }) {
        guard timer != nil else { return }
        self.ready = ready
        backSince = Date()
    }

    /// The scan is over: nothing lies over what comes next.
    func drop() {
        if timer != nil { end(slowly: false) }
    }

    private func look() {
        let now = Date()
        if now.timeIntervalSince(began) >= times.longest { return end(slowly: true) }
        guard let backSince else { return }
        liveSince = live() && ready() ? (liveSince ?? now) : nil
        let settled = liveSince.map { now.timeIntervalSince($0) >= times.settled } ?? false
        if settled || now.timeIntervalSince(backSince) >= times.back { end(slowly: true) }
    }

    private func end(slowly: Bool) {
        timer?.invalidate()
        timer = nil
        backSince = nil
        liveSince = nil
        ready = { true }
        lift(slowly)
    }
}
