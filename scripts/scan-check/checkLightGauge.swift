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

        // Made-up exposures, and the page's own default (`scanLight.ts`).
        let dark = { (readings: [Float?]) in LightGauge.isDark(readings, below: 3.5) }
        check("an office reads as 6 to 7", (6...7).contains(office ?? 0))
        check("a lit room in the evening is not dark", !dark([evening]))
        check("a medium lit room is dark", dark([medium]))
        check("a room with its lamps out is dark", dark([night, night]))
        check("full dark is dark", dark([black]))
        check("dark for a moment, then lit, is not dark", !dark([black, nil, evening]))
        check("a camera that can't say gets the light", dark([nil, nil]))
        check("what the person set decides", LightGauge.isDark([evening], below: 5) && !LightGauge.isDark([medium], below: 1))
        check("no exposure is no reading", LightGauge.brightness(seconds: 0, iso: 100, lens: 1.78, offset: 0) == nil)

        // A label's reading, which stays the same as the camera moves; `anew` is the same words read by the light.
        let (now, later) = (ContinuousClock.now, ContinuousClock.now + .seconds(2))
        var words = LitWords<String>()
        check("with no light every reading counts", words.counts("dark", at: now))
        words.lightCame(over: ["dark"], until: now + .seconds(1))
        check("one from before the light doesn't count", !words.counts("dark", at: now))
        check("the same words read anew count", words.counts("anew", at: now))
        check("one never read anew counts when the time is up", words.counts("dark", at: later))
        words.lightCame(over: ["dark", "anew"], until: later)
        check("a light put on again keeps out what was out", !words.counts("dark", at: now))

        for what in failed { print("FAILED: \(what)") }
        print(failed.isEmpty ? "lightGauge: 14 checks passed" : "lightGauge: \(failed.count) failed")
        exit(failed.isEmpty ? 0 : 1)
    }
}
