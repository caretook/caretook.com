import Foundation

/// How dark it is before the scanner's camera, from how it exposes: whether a light nobody chose is needed. Plain
/// numbers only, so it is checked without a camera (`scripts/scan-check/checkLightGauge.swift`).
enum LightGauge {
    /// The exposure value at ISO 100, where one less is half the light: 1 is about 4 lux on what the camera sees, 3.5
    /// is 25, 6 is 140. What the camera says it is still short of (in
    /// the dark, at its limits) or over is counted in. Nil when it can't say.
    static func brightness(seconds: Double, iso: Float, lens: Float, offset: Float) -> Float? {
        guard seconds > 0, iso > 0, lens > 0 else { return nil }
        let seen = log2(lens * lens / Float(seconds)) - log2(iso / 100) + offset
        return seen.isFinite ? seen : nil
    }

    /// Dark only where no reading says otherwise: a camera just opened, or with a hand before it, says dark for a
    /// moment in any room. One that never could say counts as dark, on purpose (B-4658): a dark scan with no light
    /// reads nothing.
    static func isDark(_ readings: [Float?], below: Float) -> Bool {
        !readings.contains { $0.map { $0 >= below } ?? false }
    }
}

/// Which words in view were seen by the light. Those it came on over are the dark picture's, and count again only once
/// the scanner says them anew: another thing gone from view says nothing of them.
struct LitWords<ID: Hashable> {
    private var old: Set<ID> = []

    mutating func lightCame(over words: [ID]) { old = Set(words) }
    mutating func seen(_ words: [ID]) { old.subtract(words) }
    func counts(_ word: ID) -> Bool { !old.contains(word) }
}
