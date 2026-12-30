// When the scanner's light comes on by itself, run by itself: xcrun swiftc -o <out>
// apps/web/ios/App/App/LightGauge.swift scripts/scan-check/checkLightGauge.swift && <out>. A well lit room
// never lights it, a medium lit and a dark one do, unless the person set it otherwise.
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

        check("an office reads as 6 to 7", (6...7).contains(office ?? 0))
        // The user, 2026-12-30: at 4 it came on in a well lit room, at 1 it stayed off in a medium lit one.
        check("a lit room in the evening is not dark", !LightGauge.isDark([evening]))
        check("a medium lit room is dark", LightGauge.isDark([medium]))
        // The one reading from the user's iPhone, 2026-12-29 at 17:10.
        check("1.6 is dark", LightGauge.isDark([1.6]))
        check("a room with its lamps out is dark", LightGauge.isDark([night, night]))
        check("full dark is dark", LightGauge.isDark([black]))
        check("dark for a moment, then lit, is not dark", !LightGauge.isDark([black, nil, evening]))
        check("a camera that can't say gets the light", LightGauge.isDark([nil, nil]))
        check("what the person set decides", LightGauge.isDark([evening], below: 5) && !LightGauge.isDark([1.6], below: 1))
        check("no exposure is no reading", LightGauge.brightness(seconds: 0, iso: 100, lens: 1.78, offset: 0) == nil)

        for what in failed { print("FAILED: \(what)") }
        print(failed.isEmpty ? "lightGauge: 10 checks passed" : "lightGauge: \(failed.count) failed")
        exit(failed.isEmpty ? 0 : 1)
    }
}
