import Foundation

/// Whether the scanner on show is alive, by what comes from it: words, and a picture that moves. A session that says
/// it runs proves neither (B-4491: the picture stayed black, and nothing was said). It has nothing of the camera in
/// it, so it runs in a test (`scripts/scan-check/checkScanPulse.swift`).
struct ScanPulse {
    /// The scanner's picture as it can be seen from outside. `unknown`: it doesn't say.
    enum Picture: String { case moving, none, unknown }
    /// What to do about it: nothing, a fresh scanner in its place, or tell the page that the camera stopped.
    enum Next { case wait, fresh, over }

    /// How long a scanner may say nothing. One run again; one just started, which is slower to its first word (up to
    /// 6.4 seconds on a phone), or one that last said nothing is in view; and one that has things in view, which says
    /// so many times a second while it lives.
    static let silence: Duration = .seconds(3)
    static let firstSilence: Duration = .seconds(8)
    static let stillSilence: Duration = .seconds(4)
    /// The last one to come after a photo that failed: its first word's time, and no more.
    static let lastSilence: Duration = .seconds(7)
    /// That last one where its picture is said to move: no phone has shown whether one can be black all the same, so
    /// the page is told in the end. Long, as a phone aimed at a wall gives no words either.
    static let doubtSilence: Duration = .seconds(30)
    /// How long there may be no picture: what a scanner gets before a fresh one comes, and that one in its turn. In
    /// doubt, both are shorter.
    static let noPicture: (first: Duration, fresh: Duration) = (stillSilence, firstSilence)
    static let noPictureInDoubt: (first: Duration, fresh: Duration) = (.seconds(3), .seconds(5))

    private var quietSince: ContinuousClock.Instant
    private var quietFor = ScanPulse.firstSilence
    private var noneSince: ContinuousClock.Instant?
    /// One fresh scanner a silence: the next only once words have come again, so a phone laid down doesn't start its
    /// camera over and over.
    private var mayFresh = true
    /// A photo failed and no word has come since: the camera may be stuck. Then a picture that doesn't say it moves
    /// counts as none.
    private(set) var inDoubt = false
    /// The scanner on show has said nothing yet.
    private(set) var silent = true

    init(at now: ContinuousClock.Instant) { quietSince = now }

    /// The same scanner goes on: run again, or listened to again after a rest.
    mutating func goesOn(at now: ContinuousClock.Instant, for silence: Duration) {
        (quietSince, quietFor, noneSince) = (now, silence, nil)
        if !inDoubt { mayFresh = true }
    }

    /// A fresh one came for a silent one.
    mutating func replaced(at now: ContinuousClock.Instant) {
        (quietSince, quietFor, noneSince) = (now, inDoubt ? Self.lastSilence : Self.firstSilence, nil)
        (mayFresh, silent) = (false, true)
    }

    /// The scanner that comes after a photo by another camera.
    mutating func photoTaken(_ came: Bool, at now: ContinuousClock.Instant) {
        (quietSince, noneSince, silent) = (now, nil, true)
        (mayFresh, inDoubt) = (true, !came)
        quietFor = came ? Self.firstSilence : Self.stillSilence
    }

    /// The scanner said what is in view; `empty`: nothing is, which is a word of life, but no proof of a picture.
    mutating func said(empty: Bool, at now: ContinuousClock.Instant) {
        (quietSince, noneSince) = (now, nil)
        quietFor = empty ? Self.firstSilence : Self.stillSilence
        guard !empty else { return }
        (mayFresh, inDoubt, silent) = (true, false, false)
    }

    /// Asked a few times a second. `resting`: nobody waits on it, or a photo has the camera; its silence counts from
    /// when somebody does.
    mutating func look(at now: ContinuousClock.Instant, _ picture: Picture, resting: Bool) -> Next {
        if resting {
            (quietSince, noneSince) = (now, nil)
            return .wait
        }
        noneSince = picture == .none ? (noneSince ?? now) : nil
        if let noneSince {
            let limits = inDoubt ? Self.noPictureInDoubt : Self.noPicture
            if now - noneSince >= (mayFresh ? limits.first : limits.fresh) { return mayFresh ? .fresh : .over }
        }
        guard now - quietSince >= quietFor else { return .wait }
        if mayFresh { return .fresh }
        // A phone laid down, or aimed at a wall after a photo that failed, sees no words, and its camera is well:
        // where the picture is said to move, that wins over the silence. After a failed photo only for a while.
        guard inDoubt else { return .wait }
        return picture != .moving || now - quietSince >= Self.doubtSilence ? .over : .wait
    }
}

/// The cameras on their way back to the phone. Each has one user at a time, and one asked to stop may keep its camera
/// long after nobody waits for it: whoever takes the camera next asks here first.
@MainActor final class CameraReturns {
    private(set) var out = 0

    func giveBack(_ stop: @escaping @Sendable () async -> Void) {
        out += 1
        Task { @MainActor in
            await stop()
            out -= 1
        }
    }

    /// Whether every camera is back, waited for no longer than `limit`.
    func allBack(within limit: Duration) async -> Bool {
        let last = ContinuousClock.now + limit
        while out > 0, ContinuousClock.now < last { try? await Task.sleep(for: .milliseconds(20)) }
        return out == 0
    }
}
