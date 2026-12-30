import Foundation

/// How dark it is before the scanner's camera, from how it exposes: whether a light nobody chose is needed. Plain
/// numbers only, so it is checked without a camera (`scripts/scan-check/checkLightGauge.swift`).
enum LightGauge {
    /// Darker than this is dark, in `brightness`, unless the person set another (`scanLight.ts`, which holds the same
    /// number). About 25 lux on what the camera sees (each 1 more is twice the light: 1 is 4 lux, 4 is 35). The user's
    /// own, by the slider on their phone, 2026-12-30: "3.5 seemed to be the sweet spot". Before it, at 4 the light came
    /// on in a well lit room, at 1 it stayed off in a medium lit one (B-4681).
    static let darkBelow: Float = 3.5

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
    static func isDark(_ readings: [Float?], below: Float = darkBelow) -> Bool {
        !readings.contains { $0.map { $0 >= below } ?? false }
    }
}
