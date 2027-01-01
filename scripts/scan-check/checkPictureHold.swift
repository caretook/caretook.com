// The picture held over a change of cameras, run by itself: xcrun swiftc -o <out>
// apps/web/ios/App/App/PictureHold.swift scripts/scan-check/checkPictureHold.swift && <out>. It must go away on every
// end: one that stays looks like a scanner that froze.
import Foundation

@MainActor func run() -> Int32 {
    var live = false
    var lifts: [Bool] = []
    let times = PictureHold.Times(settled: 0.1, back: 0.5, longest: 1.2, every: 0.01)
    let hold = PictureHold(times: times, live: { live }, lift: { lifts.append($0) })
    let spin = { (seconds: TimeInterval) in RunLoop.main.run(until: Date().addingTimeInterval(seconds)) }
    var failed: [String] = []
    var checks = 0
    let check = { (what: String, ok: Bool) in
        checks += 1
        if !ok { failed.append(what) }
    }

    hold.begin()
    live = true
    spin(0.3)
    check("it stays while the photo is taken, though a camera runs", lifts.isEmpty)
    live = false
    hold.letGo()
    spin(0.2)
    check("it stays while the scanner is still dark", lifts.isEmpty)
    live = true
    spin(0.05)
    check("it stays for a moment of the live picture", lifts.isEmpty)
    spin(0.2)
    check("it goes, slowly, once the scanner's picture moves", lifts == [true])
    spin(1.3)
    check("it goes once only", lifts == [true])

    live = false
    lifts = []
    hold.begin()
    hold.letGo()
    spin(0.7)
    check("a scanner that doesn't come back is not hidden", lifts == [true])

    lifts = []
    hold.begin()
    spin(1.4)
    check("no photo and no word of one: it goes by itself", lifts == [true])

    lifts = []
    hold.begin()
    hold.drop()
    check("cancelled, left or ended: it goes at once", lifts == [false])
    spin(1.4)
    check("and nothing of it comes after", lifts == [false])

    // Two photos, one soon after the other: the first one's end is not the second one's.
    lifts = []
    live = true
    hold.begin()
    hold.letGo()
    hold.begin()
    spin(0.3)
    check("a second photo's picture stays its own time", lifts == [false])
    hold.letGo(when: { false })
    spin(0.3)
    check("it waits for what else must be ready", lifts == [false])
    spin(0.4)
    check("but not for ever", lifts == [false, true])

    for what in failed { print("FAILED: \(what)") }
    print(failed.isEmpty ? "pictureHold: \(checks) checks passed" : "pictureHold: \(failed.count) failed")
    return failed.isEmpty ? 0 : 1
}

@main struct Checks {
    @MainActor static func main() { exit(run()) }
}
