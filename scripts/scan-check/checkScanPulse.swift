// Whether a scanner is alive, run by itself against stand-ins for one that runs but gives nothing: xcrun swiftc -o
// <out> apps/web/ios/App/App/ScanPulse.swift scripts/scan-check/checkScanPulse.swift && <out>.
import Foundation

/// A scanner as the phone shows one: what its picture says at a time, and when it says words, in seconds.
struct StandIn {
    var picture: (Double) -> ScanPulse.Picture = { _ in .moving }
    var words: (Double) -> Bool = { _ in false }
}

@MainActor func run() async -> Int32 {
    var failed: [String] = []
    var checks = 0
    let check = { (what: String, ok: Bool) in
        checks += 1
        if !ok { failed.append(what) }
    }
    let zero = ContinuousClock.now

    /// What happens over a minute, a look each quarter second: when a fresh one came, and when it was said to be over.
    func watched(_ first: StandIn, then fresh: StandIn, photo: Bool? = nil) -> (fresh: [Double], over: Double?) {
        var pulse = ScanPulse(at: zero)
        if let photo { pulse.photoTaken(photo, at: zero) }
        var (now, on, since): (Double, StandIn, Double) = (0, first, 0)
        var came: [Double] = []
        while now < 60 {
            now += 0.25
            let at = zero + .milliseconds(Int(now * 1000))
            if on.words(now - since) { pulse.said(empty: false, at: at) }
            switch pulse.look(at: at, on.picture(now - since), resting: false) {
            case .wait: continue
            case .over: return (came, now)
            case .fresh:
                came.append(now)
                (on, since) = (fresh, now)
                pulse.replaced(at: at)
            }
        }
        return (came, nil)
    }
    /// The look at which a silence of `limit` is over.
    let look = 0.25
    func seconds(_ limit: Duration) -> Double {
        Double(limit.components.seconds) + Double(limit.components.attoseconds) / 1e18
    }
    let black = StandIn(picture: { _ in .none })
    let mute = StandIn(picture: { _ in .unknown })
    let wall = StandIn()
    let well = StandIn(words: { $0 > 2 })

    var seen = watched(black, then: black, photo: false)
    check("a failed photo, black, and black again: a fresh one, then it is said", seen.fresh.count == 1 && seen.over != nil)
    let noneInDoubt = seconds(ScanPulse.noPictureInDoubt.first) + seconds(ScanPulse.noPictureInDoubt.fresh)
    check("as soon as no picture came twice", (seen.over ?? 99) <= noneInDoubt + 4 * look)
    seen = watched(mute, then: mute, photo: false)
    check("a failed photo and a picture that says nothing: the same", seen.fresh.count == 1 && seen.over != nil)
    let muteInDoubt = seconds(ScanPulse.stillSilence) + seconds(ScanPulse.lastSilence)
    check("as soon as both were silent", (seen.over ?? 99) <= muteInDoubt + 4 * look)
    seen = watched(black, then: well, photo: false)
    check("a fresh one that reads goes on", seen.fresh.count == 1 && seen.over == nil)
    seen = watched(wall, then: wall, photo: false)
    check("a failed photo, then a picture said to move and no word: a fresh one, and told in the end",
          seen.fresh.count == 1 && seen.over != nil)
    check("but not before its long limit", (seen.over ?? 0) - (seen.fresh.first ?? 0) >= seconds(ScanPulse.doubtSilence))
    seen = watched(well, then: well, photo: false)
    check("a scanner that reads after a failed photo is left alone", seen.fresh.isEmpty && seen.over == nil)
    seen = watched(wall, then: wall)
    check("a phone laid down: one fresh one, and no more", seen.fresh.count == 1 && seen.over == nil)
    seen = watched(mute, then: mute)
    check("no photo failed and the picture says nothing: left alone", seen.fresh.count == 1 && seen.over == nil)
    seen = watched(black, then: black)
    check("no camera at all: a fresh one, then it is said", seen.fresh.count == 1 && seen.over != nil)
    seen = watched(StandIn(picture: { $0 > 6 ? .none : .moving }, words: { $0 < 6 }), then: well)
    check("one that dies in mid-scan gets a fresh one", seen.fresh.count == 1 && seen.over == nil)

    var pulse = ScanPulse(at: zero)
    pulse.photoTaken(false, at: zero)
    check("a rest counts for nothing", (1...200).allSatisfy {
        pulse.look(at: zero + .milliseconds($0 * 250), .none, resting: true) == .wait
    })
    check("nor does the moment after it", pulse.look(at: zero + .seconds(51), .none, resting: false) == .wait)
    pulse.goesOn(at: zero + .seconds(60), for: ScanPulse.stillSilence)
    check("the doubt outlasts a rest", pulse.inDoubt)
    pulse.said(empty: true, at: zero + .seconds(61))
    check("and a scanner that sees nothing", pulse.inDoubt)
    pulse.said(empty: false, at: zero + .seconds(62))
    check("but no word", !pulse.inDoubt)

    let returns = CameraReturns()
    check("no camera out: no wait", await returns.allBack(within: .seconds(5)) && ContinuousClock.now - zero < .seconds(1))
    returns.giveBack { try? await Task.sleep(for: .milliseconds(200)) }
    returns.giveBack { try? await Task.sleep(for: .milliseconds(500)) }
    check("one that hangs is waited for no longer than said", await returns.allBack(within: .milliseconds(300)) == false)
    check("and is not forgotten", returns.out == 1)
    check("until it is back", await returns.allBack(within: .seconds(2)) && returns.out == 0)

    for what in failed { print("FAILED: \(what)") }
    print(failed.isEmpty ? "scanPulse: \(checks) checks passed" : "scanPulse: \(failed.count) failed")
    return failed.isEmpty ? 0 : 1
}

@main struct Checks {
    static func main() async { exit(await run()) }
}
