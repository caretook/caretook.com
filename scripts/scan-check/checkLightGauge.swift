// When the scanner's light comes on by itself, run by itself: xcrun swiftc -o <out>
// apps/web/ios/App/App/LightGauge.swift scripts/scan-check/checkLightGauge.swift && <out>. A well lit room
// never lights it, a medium lit and a dark one do, and a dim one only while no word is read.
import Foundation

@main struct Run {
    static func main() {
        var failed: [String] = []
        let check = { (what: String, ok: Bool) in if !ok { failed.append(what) } }
        // What an iPhone's wide camera (f/1.78) sets itself to.
        let seen = { (over: Double, iso: Float, offset: Float) in
            LightGauge.brightness(seconds: 1 / over, iso: iso, lens: 1.78, offset: offset)
        }
        let office = seen(60, 200, 0), evening = seen(30, 640, 0), medium = seen(30, 2000, 0)
        let night = seen(30, 6400, -1.5), black = seen(30, 6400, -6)
        let light = { (readings: [Float?], worded: Bool) in LightGauge.wantsLight(readings, worded: worded) }

        check("an office reads as 6 to 7", (6...7).contains(office ?? 0))
        check("an office gets no light, words or none", !light([office], true) && !light([office], false))
        // The user, 2026-12-30: at a limit of 4 it came on in a well lit room.
        check("a lit room in the evening with words read gets none", !light([evening], true))
        check("the same with no word read gets it", light([evening], false))
        // The user, 2026-12-30: at a limit of 1 it stayed off in a medium lit room.
        check("a medium lit room gets it, words or none", light([medium], true) && light([medium], false))
        // The one reading from the user's iPhone, 2026-12-29 at 17:10.
        check("1.6 gets it", light([1.6], true))
        check("a room with its lamps out gets it", light([night, night], true))
        check("full dark gets it", light([black], false))
        check("dark for a moment, then lit, gets none", !light([black, nil, office], false))
        check("a camera that can't say gets it", light([nil, nil], true))
        check("no exposure is no reading", LightGauge.brightness(seconds: 0, iso: 100, lens: 1.78, offset: 0) == nil)

        for what in failed { print("FAILED: \(what)") }
        print(failed.isEmpty ? "lightGauge: 11 checks passed" : "lightGauge: \(failed.count) failed")
        exit(failed.isEmpty ? 0 : 1)
    }
}
