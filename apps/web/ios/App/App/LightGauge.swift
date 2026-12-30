import Foundation

/// How dark it is before the scanner's camera, from how it exposes: whether a light nobody chose is needed. Plain
/// numbers only, so it is checked without a camera (`scripts/scan-check/checkLightGauge.swift`).
enum LightGauge {
    /// Darker than this is dark, in `brightness`: the light comes on. About 12 lux on what the camera sees (each 1 more
    /// is twice the light: 1 is 4 lux, 4 is 35). Set between two tries on the user's phone (B-4681): at 4 it came on in
    /// a well lit room, at 1 it stayed off in a medium lit one that wanted it.
    static let darkBelow: Float = 2.5
    /// From `darkBelow` up to this it is dim: the light comes on only if no word is read for a while, for a label that
    /// reads needs none.
    static let dimBelow: Float = 4

    /// The exposure value at ISO 100, where one less is half the light. What the camera says it is still short of (in
    /// the dark, at its limits) or over is counted in. Nil when it can't say.
    static func brightness(seconds: Double, iso: Float, lens: Float, offset: Float) -> Float? {
        guard seconds > 0, iso > 0, lens > 0 else { return nil }
        let seen = log2(lens * lens / Float(seconds)) - log2(iso / 100) + offset
        return seen.isFinite ? seen : nil
    }

    /// Dark only where no reading says otherwise: a camera just opened, or with a hand before it, says dark for a
    /// moment in any room. One that never could say counts as dark, on purpose (B-4658): a dark scan with no light
    /// reads nothing.
    static func isDark(_ readings: [Float?]) -> Bool { none(of: readings, reach: darkBelow) }

    /// Whether a light nobody chose comes on: where it is dark, and where it is dim with no word read.
    static func wantsLight(_ readings: [Float?], worded: Bool) -> Bool {
        isDark(readings) || (!worded && isDim(readings))
    }

    /// Dark or dim.
    static func isDim(_ readings: [Float?]) -> Bool { none(of: readings, reach: dimBelow) }

    private static func none(of readings: [Float?], reach limit: Float) -> Bool {
        !readings.contains { $0.map { $0 >= limit } ?? false }
    }
}
