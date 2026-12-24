// The Mac's reader of display photos (scripts/scan-check/readDisplays.mjs builds and runs it; never part of an
// app). It is compiled together with the label check's own DisplayArms.swift, so the four ways the phone reads
// a photo are the same code here, and adds ways the phone doesn't have yet: a new way is tried on the photos
// already kept, with no new sitting.
//
//   display-reader read <photo>...            one JSON line a photo: {"file", "ways": {<way>: {"rows"} | {"failed"}}}
//   display-reader draw <out.png> <account, as JSON>            a made-up display, for the tests
//
// It prints what it read to its caller alone, and writes nothing but a drawn picture.

import CoreGraphics
import CoreImage
import CoreText
import Foundation
import ImageIO
import UniformTypeIdentifiers
import Vision

// MARK: - A gray picture

/// A picture as one byte a pixel, 0 black to 255 white, rows from the top.
struct Gray {
    let width: Int
    let height: Int
    var pixels: [UInt8]

    init?(_ image: CGImage) {
        width = image.width
        height = image.height
        pixels = [UInt8](repeating: 0, count: width * height)
        let drawn = pixels.withUnsafeMutableBytes { buffer -> Bool in
            guard
                let context = CGContext(
                    data: buffer.baseAddress, width: width, height: height, bitsPerComponent: 8,
                    bytesPerRow: width, space: CGColorSpaceCreateDeviceGray(),
                    bitmapInfo: CGImageAlphaInfo.none.rawValue)
            else { return false }
            context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
            return true
        }
        if !drawn { return nil }
    }

    /// Otsu's cut between the dark and the light pixels.
    var cut: Int {
        var counts = [Double](repeating: 0, count: 256)
        for pixel in pixels { counts[Int(pixel)] += 1 }
        let total = Double(pixels.count)
        var sumAll = 0.0
        for level in 0..<256 { sumAll += Double(level) * counts[level] }
        var below = 0.0, sumBelow = 0.0, best = 0.0, at = 127
        for level in 0..<256 {
            below += counts[level]
            if below == 0 { continue }
            let above = total - below
            if above == 0 { break }
            sumBelow += Double(level) * counts[level]
            let gap = sumBelow / below - (sumAll - sumBelow) / above
            let spread = below * above * gap * gap
            if spread > best {
                best = spread
                at = level
            }
        }
        return at
    }

    /// Which pixels are ink: the dark ones, or the light ones. Each pixel is held against the light around it,
    /// not the whole picture's: a lamp to one side, or a dark rim, moves no stroke.
    func ink(dark: Bool) -> [Bool] {
        // The sum of every pixel above and left of each place, so any window's mean is four look-ups.
        var sums = [Int](repeating: 0, count: (width + 1) * (height + 1))
        for row in 0..<height {
            var along = 0
            for column in 0..<width {
                along += Int(pixels[row * width + column])
                sums[(row + 1) * (width + 1) + column + 1] = sums[row * (width + 1) + column + 1] + along
            }
        }
        // Wide enough that a stroke never fills its own window.
        let reach = max(8, height / 5)
        // How far from the light around it a pixel must stand: a share of how far the picture's two sides do.
        let cut = self.cut
        var low = 0, lows = 0, high = 0, highs = 0
        for pixel in pixels {
            if Int(pixel) <= cut { low += Int(pixel); lows += 1 } else { high += Int(pixel); highs += 1 }
        }
        let spread = lows > 0 && highs > 0 ? high / highs - low / lows : 0
        let step = max(8, spread / 5)
        var out = [Bool](repeating: false, count: pixels.count)
        for row in 0..<height {
            let top = max(0, row - reach), foot = min(height, row + reach + 1)
            for column in 0..<width {
                let left = max(0, column - reach), right = min(width, column + reach + 1)
                let sum = sums[foot * (width + 1) + right] - sums[top * (width + 1) + right]
                    - sums[foot * (width + 1) + left] + sums[top * (width + 1) + left]
                let mean = sum / ((foot - top) * (right - left))
                let pixel = Int(pixels[row * width + column])
                out[row * width + column] = dark ? pixel < mean - step : pixel > mean + step
            }
        }
        return out
    }

    /// The picture turned by `degrees` about its middle, its corners filled with its own edge's gray.
    func turned(by degrees: Double) -> Gray? {
        guard degrees != 0 else { return self }
        var out = self
        let space = CGColorSpaceCreateDeviceGray()
        let made = pixels.withUnsafeBytes { from -> CGImage? in
            guard let data = CFDataCreate(nil, from.bindMemory(to: UInt8.self).baseAddress, pixels.count),
                let provider = CGDataProvider(data: data)
            else { return nil }
            return CGImage(
                width: width, height: height, bitsPerComponent: 8, bitsPerPixel: 8, bytesPerRow: width,
                space: space, bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.none.rawValue),
                provider: provider, decode: nil, shouldInterpolate: true, intent: .defaultIntent)
        }
        guard let image = made else { return nil }
        let edge = CGFloat(pixels[width / 2]) / 255
        let drawn = out.pixels.withUnsafeMutableBytes { buffer -> Bool in
            guard
                let context = CGContext(
                    data: buffer.baseAddress, width: width, height: height, bitsPerComponent: 8,
                    bytesPerRow: width, space: space, bitmapInfo: CGImageAlphaInfo.none.rawValue)
            else { return false }
            context.setFillColor(gray: edge, alpha: 1)
            context.fill(CGRect(x: 0, y: 0, width: width, height: height))
            context.translateBy(x: CGFloat(width) / 2, y: CGFloat(height) / 2)
            context.rotate(by: CGFloat(degrees * .pi / 180))
            context.translateBy(x: -CGFloat(width) / 2, y: -CGFloat(height) / 2)
            context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
            return true
        }
        return drawn ? out : nil
    }
}

// MARK: - A seven-segment reader of our own

/// Reads segment digits by their shape: no word model, so a broken stroke is not "corrected" into a letter.
enum Segments {
    struct Box {
        var minX: Int, minY: Int, maxX: Int, maxY: Int
        /// One pixel of the part, to ask which part it is.
        var seed = 0
        var width: Int { maxX - minX + 1 }
        var height: Int { maxY - minY + 1 }
        var midY: Double { Double(minY + maxY) / 2 }
    }

    /// Segments a b c d e f g (top, top right, bottom right, bottom, bottom left, top left, middle) to a digit.
    static let digits: [String: Character] = [
        "1111110": "0", "0110000": "1", "1101101": "2", "1111001": "3", "0110011": "4",
        "1011011": "5", "1011111": "6", "1110000": "7", "1111111": "8", "1111011": "9",
        // As many devices draw them: a 6 and a 9 without the tail, a 7 with a hook.
        "0011111": "6", "1110011": "9", "1110010": "7",
    ]

    /// One row of digits as it was read: where it stands (shares of the picture), how high its digits are, and
    /// whether any stroke of it was unclear.
    struct Row {
        var text: String
        var top: Double, left: Double, high: Double, wide: Double
        var unsure: Bool
    }

    /// The rows of digits, read as dark strokes and as light ones, the picture upright and turned a little each
    /// way: whichever names the most is the display's. A picture held level is believed unless a turn is
    /// clearly better.
    static func rows(of image: CGImage) -> [Row] {
        guard let level = Gray(image) else { return [] }
        var best: [Row] = []
        var bestMark = (digits: 0, doubts: 0)
        for degrees in [0.0, -3, 3, -6, 6, -9, 9] {
            guard let gray = level.turned(by: degrees) else { continue }
            for dark in [true, false] {
                let found = rows(of: gray, dark: dark).rows
                // More digits named and no shape unknown; then fewer rows in doubt. The first of equals stands:
                // the picture as it was held.
                let text = found.map(\.text).joined()
                let mark = (
                    digits: text.filter { $0.isNumber }.count - 2 * text.filter { $0 == "?" }.count,
                    doubts: found.filter(\.unsure).count
                )
                if mark.digits > bestMark.digits || (mark.digits == bestMark.digits && mark.doubts < bestMark.doubts) {
                    best = found
                    bestMark = mark
                }
            }
        }
        return best
    }

    private static func rows(of gray: Gray, dark: Bool) -> (rows: [Row], worth: Double) {
        let ink = gray.ink(dark: dark)
        // Ink over most of the picture is its ground, not its digits.
        if ink.filter({ $0 }).count * 10 > ink.count * 6 { return ([], 0) }
        var best: [Row] = []
        var bestWorth = 0.0
        // How far a digit's strokes stand apart isn't known: each reach is tried, and the one worth the most is
        // taken: a digit is worth its size (a whole one outweighs its loose strokes read as digits), a 1 a tenth
        // of that (every loose stroke looks like one), and an unknown shape costs.
        for part in [160, 90, 50, 30] {
            let reach = max(1, gray.height / part)
            let found = read(ink, gray, dark: dark, reach: reach)
            if found.worth > bestWorth {
                best = found.rows
                bestWorth = found.worth
            }
        }
        return (best, bestWorth)
    }

    private static func read(
        _ ink: [Bool], _ gray: Gray, dark: Bool, reach: Int
    ) -> (rows: [Row], worth: Double) {
        let width = gray.width, height = gray.height
        // The ink as it lies, part by part: strokes, points, marks. What touches the picture's edge is the
        // picture's edge.
        let (every, lying) = parts(ink, width, height)
        let marks = every.filter { $0.minX > 0 && $0.minY > 0 && $0.maxX < width - 1 && $0.maxY < height - 1 }
        // Grown, a digit's strokes join into one part: the strokes each grown part holds make its box, a point
        // at its foot left out (grown, the point joins the digit beside it).
        let (grown, joined) = parts(grow(ink, width, height, by: reach), width, height)
        var held = [[Box]](repeating: [], count: grown.count)
        for mark in marks { held[joined[mark.seed]].append(mark) }
        var boxes: [Box] = []
        for group in held {
            guard let whole = union(group) else { continue }
            if let box = union(group.filter { !isPoint($0, foot: whole.maxY, high: whole.height) }) {
                boxes.append(box)
            }
        }
        // A frame or a bar across the picture is no digit.
        boxes = boxes.filter { $0.width < width * 6 / 10 && $0.height < height * 95 / 100 }
        let tall = boxes.filter { $0.height >= height / 14 && $0.width <= $0.height }
        var lines: [[Box]] = []
        for box in tall.sorted(by: { $0.height > $1.height }) {
            if let at = lines.firstIndex(where: { line in
                let first = line[0]
                let alike = Double(min(first.height, box.height)) / Double(max(first.height, box.height)) > 0.75
                return alike && abs(first.midY - box.midY) < Double(first.height) * 0.3
            }) {
                lines[at].append(box)
            } else {
                lines.append([box])
            }
        }
        var out: [Row] = []
        var worth = 0.0
        for line in lines {
            // The row is the band its whole digits stand in. Every stroke in the band is the row's, joined to a
            // digit or not: a digit whose middle stroke is faint is two halves, and still one digit.
            let top = line.map(\.minY).min() ?? 0, foot = line.map(\.maxY).max() ?? 0
            let high = foot - top + 1
            let fits = marks.filter { mark in
                mark.minY >= top - high / 8 && mark.maxY <= foot + high / 8
                    && max(mark.width, mark.height) * 5 >= high && !isPoint(mark, foot: foot, high: high)
            }
            var lo = line.map(\.minX).min() ?? 0, hi = line.map(\.maxX).max() ?? 0
            // A stroke within a digit's width of the row is the row's; printed words stand further off.
            var grew = true
            while grew {
                grew = false
                for mark in fits where mark.maxX >= lo - high * 6 / 10 && mark.minX <= hi + high * 6 / 10 {
                    if mark.minX < lo { lo = mark.minX; grew = true }
                    if mark.maxX > hi { hi = mark.maxX; grew = true }
                }
            }
            var mine = [Bool](repeating: false, count: every.count)
            for mark in fits where mark.minX >= lo && mark.maxX <= hi { mine[lying[mark.seed]] = true }
            let points = marks.filter { isPoint($0, foot: foot, high: high) && $0.minX >= lo && $0.maxX <= hi }
            // The row's own ground and ink, to tell a place the light washed out.
            var grounds: [Int] = [], inks: [Int] = []
            for row in stride(from: top, through: foot, by: 3) {
                for column in stride(from: lo, through: hi, by: 3) {
                    let at = row * width + column
                    if ink[at] { if mine[lying[at]] { inks.append(Int(gray.pixels[at])) } } else { grounds.append(Int(gray.pixels[at])) }
                }
            }
            guard !grounds.isEmpty, !inks.isEmpty else { continue }
            grounds.sort()
            inks.sort()
            let ground = Double(grounds[grounds.count / 2])
            let gap = abs(ground - Double(inks[inks.count / 2]))
            /// Whether the light washed out the row between two columns: a stroke may have stood there.
            func washed(_ from: Int, _ to: Int) -> Bool {
                guard dark, gap > 0 else { return false }
                var seen: [Int] = []
                for row in stride(from: top, through: foot, by: 2) {
                    for column in stride(from: max(0, from), through: min(width - 1, to), by: 2) {
                        let at = row * width + column
                        if !ink[at] { seen.append(Int(gray.pixels[at])) }
                    }
                }
                guard seen.count > 8 else { return false }
                seen.sort()
                // By its lighter side: a shine is seldom the whole place.
                return (Double(seen[seen.count * 3 / 4]) - ground) / gap > 0.3
            }
            var bestText = ""
            var bestCount = -1
            var bestWorth = 0.0
            var bestUnsure = false
            var bestDoubts = 0
            // Segment digits lean: each lean is tried for the whole row. The row is stood upright (each pixel
            // pushed right by the lean at its depth), and cut into digits where no ink stands.
            for lean in [0.0, 0.08, 0.16] {
                let push = lean * Double(high)
                var stands = [Bool](repeating: false, count: hi - lo + 2 + Int(push))
                for row in top...foot {
                    let shift = Int((push * Double(row - top) / Double(high)).rounded())
                    for column in lo...hi where ink[row * width + column] && mine[lying[row * width + column]] {
                        stands[column - lo + shift] = true
                    }
                }
                var runs: [(from: Int, to: Int)] = []
                let least = max(2, high / 25)
                var blank = least
                for (at, stood) in stands.enumerated() {
                    if stood {
                        if blank >= least || runs.isEmpty { runs.append((at, at)) } else { runs[runs.count - 1].to = at }
                        blank = 0
                    } else {
                        blank += 1
                    }
                }
                guard !runs.isEmpty else { continue }
                // The widest digit says how wide a whole one is; a row of 1s alone has none to say.
                let widths = runs.map { $0.to - $0.from + 1 }.filter { $0 * 10 <= high * 8 }
                let widest = Double(widths.max() ?? 0)
                let wide = widest >= Double(high) * 0.4 ? widest : Double(high) * 0.52
                var text = ""
                var sum = 0.0
                var unsure = washed(lo + runs[0].from - Int(wide), lo + runs[0].from - 2)
                    || washed(lo + runs[runs.count - 1].to + 2 - Int(push), lo + runs[runs.count - 1].to + Int(wide))
                var last: (from: Int, to: Int)?
                var doubts = 0
                var unlit: [[Double]] = []
                for run in runs {
                    if let last {
                        // Upright again at the foot, where a point stands.
                        let from = lo + last.to - Int(push), to = lo + run.from - Int(push)
                        if points.contains(where: { $0.minX > from - high / 10 && $0.maxX < to + high / 10 }) {
                            text.append(".")
                        } else if Double(run.to - last.to) - wide > wide * 0.9 {
                            // (Measured to where the next digit's cell starts: a 1 stands at the right of its own.)
                            // Room for a digit and none there: washed out, or two numbers side by side.
                            if washed(lo + last.to + 2 - Int(push), lo + run.from - 2) { unsure = true }
                            text.append(" ")
                        }
                    }
                    let size = Double(high * high)
                    let cell = Cell(right: Double(lo + run.to), top: Double(top), wide: wide, high: Double(high), push: push)
                    let read = Double(run.to - run.from + 1) > wide * 1.25 ? nil : digit(cell, ink, gray, dark: dark)
                    sum += read == nil ? -size / 5 : read!.digit == "1" ? size / 10 : size
                    if read == nil || read!.unsure { doubts += 1 }
                    unlit.append(read?.unlit ?? [])
                    text.append(read?.digit ?? "?")
                    last = run
                }
                // An unlit stroke shows faintly on many displays, all of them alike. One that shows more than the
                // row's others may be a lit stroke gone dim: the digit is not sure, and worth less than a plain one.
                let ghosts = unlit.flatMap { $0 }.sorted()
                let ghost = ghosts.isEmpty ? 0 : ghosts[ghosts.count / 2]
                doubts += unlit.filter { $0.contains { $0 > max(0.12, ghost + 0.08) } }.count
                sum -= Double(doubts * high * high) / 4
                unsure = unsure || doubts > 0
                let count = text.filter { $0.isNumber }.count
                // The lean that names the most digits, then the one that doubts the fewest; upright first.
                if count > bestCount || (count == bestCount && doubts < bestDoubts) {
                    bestCount = count
                    bestText = text
                    bestWorth = sum
                    bestUnsure = unsure
                    bestDoubts = doubts
                }
            }
            // Mostly unknown shapes are printed words or marks, not a row of digits.
            let shapes = bestText.filter { $0.isNumber || $0 == "?" }.count
            if bestCount >= 1 && bestCount * 2 >= shapes {
                out.append(
                    Row(
                        text: bestText, top: Double(top) / Double(height), left: Double(lo) / Double(width),
                        high: Double(high) / Double(height), wide: Double(hi - lo + 1) / Double(width),
                        unsure: bestUnsure))
                worth += bestWorth
            }
        }
        return (out.sorted { $0.top < $1.top }, worth)
    }

    /// A point: a small square mark at the foot of its row.
    private static func isPoint(_ mark: Box, foot: Int, high: Int) -> Bool {
        mark.height * 4 <= high && mark.width * 4 <= high && mark.height * 30 >= high && mark.width * 30 >= high
            && mark.width <= mark.height * 2 && mark.height <= mark.width * 2 && abs(mark.maxY - foot) * 8 <= high
    }

    private static func union(_ boxes: [Box]) -> Box? {
        guard var out = boxes.first else { return nil }
        for box in boxes.dropFirst() {
            out.minX = min(out.minX, box.minX)
            out.maxX = max(out.maxX, box.maxX)
            out.minY = min(out.minY, box.minY)
            out.maxY = max(out.maxY, box.maxY)
        }
        return out
    }

    /// Where a digit stands: its right edge at the top, the row's top, an upright digit's width, the row's
    /// height, and how far the top is pushed right of the foot.
    struct Cell {
        let right: Double, top: Double, wide: Double, high: Double, push: Double
        /// The picture's column for a place across the digit (0 left, 1 right) at a place down it (0 top, 1 foot).
        func x(_ across: Double, _ down: Double) -> Int { Int((right - wide + across * wide - push * down).rounded()) }
        func y(_ down: Double) -> Int { Int((top + down * (high - 1)).rounded()) }
    }

    private static func digit(
        _ cell: Cell, _ ink: [Bool], _ gray: Gray, dark: Bool
    ) -> (digit: Character, unsure: Bool, unlit: [Double])? {
        let width = gray.width, height = gray.height
        func inside(_ column: Int, _ row: Int) -> Bool { column >= 0 && column < width && row >= 0 && row < height }
        func inked(_ column: Int, _ row: Int) -> Bool { inside(column, row) && ink[row * width + column] }
        // Inside a digit's two loops there is no ink: a loose stroke, or a blot, fills them.
        for middle in [0.29, 0.71] {
            var filled = 0, all = 0
            for row in cell.y(middle - 0.06)...cell.y(middle + 0.06) {
                let down = (Double(row) - cell.top) / cell.high
                for column in cell.x(0.42, down)...max(cell.x(0.42, down), cell.x(0.58, down)) {
                    all += 1
                    if inked(column, row) { filled += 1 }
                }
            }
            if filled * 5 > all { return nil }
        }
        // How dark this digit's ink is, and its ground: every stroke is held against them, so a faint display
        // is as plain as a strong one, and a faint stroke among strong ones is not.
        var inks: [Int] = [], grounds: [Int] = []
        for row in stride(from: cell.y(0), through: cell.y(1), by: 2) {
            let down = (Double(row) - cell.top) / cell.high
            for column in stride(from: cell.x(0, down), through: cell.x(1, down), by: 2) where inside(column, row) {
                let at = row * width + column
                if ink[at] { inks.append(Int(gray.pixels[at])) } else { grounds.append(Int(gray.pixels[at])) }
            }
        }
        guard !inks.isEmpty, !grounds.isEmpty else { return nil }
        inks.sort()
        grounds.sort()
        let inkLevel = Double(inks[inks.count / 2]), ground = Double(grounds[grounds.count / 2])
        let gap = abs(ground - inkLevel)
        /// How far toward the ink's level a zone's pixels reach (0 the ground, 1 the ink), by its strongest tenth;
        /// and how far past the ground the other way its middle lies: a lamp's shine wipes strokes out.
        func depth(_ pixels: [Int]) -> (toward: Double, washed: Double) {
            guard !pixels.isEmpty, gap > 0 else { return (0, 0) }
            let sorted = pixels.sorted()
            let strong = Double(dark ? sorted[sorted.count / 10] : sorted[sorted.count - 1 - sorted.count / 10])
            let middle = Double(sorted[sorted.count / 2])
            let toward = (dark ? ground - strong : strong - ground) / gap
            let washed = (dark ? middle - ground : ground - middle) / gap
            return (toward, washed)
        }
        /// A lying stroke's zone: the share of its columns in which ink stands, and its pixels.
        func lying(_ from: Double, _ to: Double) -> (Double, [Int]) {
            let down = (from + to) / 2
            let columns = cell.x(0.3, down)...max(cell.x(0.3, down), cell.x(0.7, down))
            let rows = cell.y(from)...cell.y(to)
            let marked = columns.filter { column in rows.contains { inked(column, $0) } }
            var pixels: [Int] = []
            for row in rows { for column in columns where inside(column, row) { pixels.append(Int(gray.pixels[row * width + column])) } }
            return (Double(marked.count) / Double(columns.count), pixels)
        }
        /// A standing stroke's zone: the share of its rows in which ink lies, and its pixels.
        func standing(_ left: Double, _ right: Double, _ from: Double, _ to: Double) -> (Double, [Int]) {
            let rows = cell.y(from)...cell.y(to)
            var marked = 0
            var pixels: [Int] = []
            for row in rows {
                let down = (Double(row) - cell.top) / cell.high
                let columns = cell.x(left, down)...max(cell.x(left, down), cell.x(right, down))
                if columns.contains(where: { inked($0, row) }) { marked += 1 }
                for column in columns where inside(column, row) { pixels.append(Int(gray.pixels[row * width + column])) }
            }
            return (Double(marked) / Double(rows.count), pixels)
        }
        let zones = [
            lying(0.0, 0.14),  // a
            standing(0.72, 1.0, 0.16, 0.42),  // b
            standing(0.72, 1.0, 0.58, 0.84),  // c
            lying(0.86, 1.0),  // d
            standing(0.0, 0.28, 0.58, 0.84),  // e
            standing(0.0, 0.28, 0.16, 0.42),  // f
            lying(0.43, 0.57),  // g
        ]
        var key = ""
        var unsure = false
        var unlit: [Double] = []
        for (share, pixels) in zones {
            let (toward, washed) = depth(pixels)
            // Lit: ink across its zone, and dark enough to be a stroke and no ghost of one.
            let on = share > 0.4 && toward >= 0.3
            key += on ? "1" : "0"
            // Unclear: half a stroke; a lit stroke much fainter than its digit's; an unlit place the light has
            // washed out, where a stroke may have been. How dark each unlit place is goes to the row, which
            // knows how dark its ghosts are.
            if share > 0.2 && share < 0.7 && toward >= 0.3 { unsure = true }
            if on && toward < 0.55 { unsure = true }
            if !on && washed > 0.35 { unsure = true }
            if !on { unlit.append(toward) }
        }
        guard let digit = digits[key] else { return nil }
        return (digit, unsure, unlit)
    }

    /// Ink spread `by` pixels each way, so a digit's strokes join into one part.
    private static func grow(_ ink: [Bool], _ width: Int, _ height: Int, by reach: Int) -> [Bool] {
        var across = [Bool](repeating: false, count: ink.count)
        for row in 0..<height {
            var until = -1
            for column in 0..<width where ink[row * width + column] {
                let from = max(until + 1, column - reach)
                let to = min(width - 1, column + reach)
                if from <= to { for at in from...to { across[row * width + at] = true } }
                until = max(until, to)
            }
        }
        var down = [Bool](repeating: false, count: ink.count)
        for column in 0..<width {
            var until = -1
            for row in 0..<height where across[row * width + column] {
                let from = max(until + 1, row - reach)
                let to = min(height - 1, row + reach)
                if from <= to { for at in from...to { down[at * width + column] = true } }
                until = max(until, to)
            }
        }
        return down
    }

    /// The joined parts of a picture, each as its box; and for each pixel which part it is of (-1: none).
    private static func parts(_ ink: [Bool], _ width: Int, _ height: Int) -> ([Box], [Int]) {
        var of = [Int](repeating: -1, count: ink.count)
        var boxes: [Box] = []
        var stack: [Int] = []
        for start in 0..<ink.count where ink[start] && of[start] < 0 {
            let label = boxes.count
            var box = Box(minX: start % width, minY: start / width, maxX: start % width, maxY: start / width, seed: start)
            of[start] = label
            stack.append(start)
            while let at = stack.popLast() {
                let x = at % width, y = at / width
                box.minX = min(box.minX, x)
                box.maxX = max(box.maxX, x)
                box.minY = min(box.minY, y)
                box.maxY = max(box.maxY, y)
                if x > 0, ink[at - 1], of[at - 1] < 0 { of[at - 1] = label; stack.append(at - 1) }
                if x < width - 1, ink[at + 1], of[at + 1] < 0 { of[at + 1] = label; stack.append(at + 1) }
                if y > 0, ink[at - width], of[at - width] < 0 { of[at - width] = label; stack.append(at - width) }
                if y < height - 1, ink[at + width], of[at + width] < 0 {
                    of[at + width] = label
                    stack.append(at + width)
                }
            }
            boxes.append(box)
        }
        return (boxes, of)
    }
}

// MARK: - The ways only the Mac has

enum MacWays {
    static let names = ["contrast", "twoTone", "segments"]
    private static let context = CIContext()

    /// The printed words on and round the glass, each with where it stands (shares of the picture, from its top
    /// left): the phone's text reader is good at print, and a printed mark says which number is which.
    static func words(_ picture: CGImage) -> [[String: Any]] {
        let text = VNRecognizeTextRequest()
        text.recognitionLevel = .accurate
        text.recognitionLanguages = ["en-US"]
        text.usesLanguageCorrection = false
        guard (try? VNImageRequestHandler(cgImage: picture, orientation: .up).perform([text])) != nil else { return [] }
        return (text.results ?? []).compactMap { line in
            guard let said = line.topCandidates(1).first else { return nil }
            let box = line.boundingBox
            // Vision counts up from the picture's foot.
            return ["text": said.string, "left": box.minX, "top": 1 - box.maxY, "wide": box.width, "high": box.height]
        }
    }

    static func read(_ picture: CGImage, way: String) -> [String: Any] {
        switch way {
        case "segments":
            let all = Segments.rows(of: picture)
            // A clock, a date, a memory's number: far smaller than the readings, and none of them.
            let tallest = all.map(\.high).max() ?? 0
            let rows = all.filter { $0.high >= tallest * 0.45 }
            return [
                "rows": rows.map(\.text),
                "unsure": rows.map(\.unsure),
                "places": rows.map { ["top": $0.top, "left": $0.left, "high": $0.high, "wide": $0.wide] },
                "small": all.count - rows.count,
            ]
        case "contrast", "twoTone":
            let plain = CIImage(cgImage: picture)
            let gray = plain.applyingFilter(
                "CIColorControls", parameters: [kCIInputSaturationKey: 0, kCIInputContrastKey: 3])
            // Two tones: every pixel black or white, by the picture's own cut.
            let made = way == "contrast" ? gray : gray.applyingFilter("CIColorThresholdOtsu")
            guard let drawn = context.createCGImage(made, from: plain.extent) else { return ["failed": "draw"] }
            let text = VNRecognizeTextRequest()
            text.recognitionLevel = .accurate
            text.recognitionLanguages = ["en-US"]
            text.usesLanguageCorrection = false
            do {
                try VNImageRequestHandler(cgImage: drawn, orientation: .up).perform([text])
            } catch {
                return ["failed": "read"]
            }
            let rows = (text.results ?? [])
                .compactMap { line in line.topCandidates(1).first.map { (line.boundingBox.midY, $0.string) } }
                .sorted { $0.0 > $1.0 }
                .map(\.1)
            return ["rows": rows]
        default:
            return ["failed": "way"]
        }
    }
}

// MARK: - A made-up display, for the tests

/// Draws a display nobody owns from a short account of it: the rows of made-up numbers, and what makes a real
/// photo hard (a bezel, printed words, a clock, tilt, uneven light, glare, faint strokes, the ghosts of unlit ones).
enum MadeUp {
    /// Each digit's strokes, a b c d e f g.
    static let strokes: [Character: [Int]] = [
        "0": [1, 1, 1, 1, 1, 1, 0], "1": [0, 1, 1, 0, 0, 0, 0], "2": [1, 1, 0, 1, 1, 0, 1],
        "3": [1, 1, 1, 1, 0, 0, 1], "4": [0, 1, 1, 0, 0, 1, 1], "5": [1, 0, 1, 1, 0, 1, 1],
        "6": [1, 0, 1, 1, 1, 1, 1], "7": [1, 1, 1, 0, 0, 0, 0], "8": [1, 1, 1, 1, 1, 1, 1],
        "9": [1, 1, 1, 1, 0, 1, 1],
    ]

    static func mix(_ a: [CGFloat], _ b: [CGFloat], _ share: CGFloat) -> CGColor {
        CGColor(
            red: a[0] + (b[0] - a[0]) * share, green: a[1] + (b[1] - a[1]) * share,
            blue: a[2] + (b[2] - a[2]) * share, alpha: 1)
    }

    /// One row of digits, its top left at `left`, `top`, each digit `size` high. `faint`: how far the strokes
    /// sink into the ground (0 not at all); `ghost`: how far the unlit ones show; `dim`: one stroke fainter yet,
    /// as [digit, stroke, how far].
    static func row(
        _ context: CGContext, _ text: String, left: Double, top: Double, size: Double, lean: Double,
        ground: [CGFloat], stroke: [CGFloat], faint: Double, ghost: Double, dim: [Double]
    ) {
        let digitH = size, digitW = size * 0.56, weight = size * 0.113, gap = size / 30, pitch = size * 0.79
        var x = left
        var place = 0
        for character in text {
            if character == "." {
                context.setFillColor(mix(stroke, ground, faint))
                context.fill(CGRect(x: x - size * 0.147, y: top + digitH - weight, width: weight, height: weight))
                x += size * 0.16
                continue
            }
            if character == ":" {
                context.setFillColor(mix(stroke, ground, faint))
                for part in [0.3, 0.7] {
                    context.fill(CGRect(x: x - size * 0.1, y: top + digitH * part, width: weight, height: weight))
                }
                x += size * 0.2
                continue
            }
            guard let on = strokes[character] else { x += pitch; continue }
            let half = (digitH - weight) / 2
            // Each stroke as a bar, short of its neighbours by the gap, pushed right by the lean at its height.
            let bars: [CGRect] = [
                CGRect(x: weight + gap, y: 0, width: digitW - 2 * (weight + gap), height: weight),
                CGRect(x: digitW - weight, y: weight / 2 + gap, width: weight, height: half - 2 * gap),
                CGRect(x: digitW - weight, y: half + weight / 2 + gap, width: weight, height: half - 2 * gap),
                CGRect(x: weight + gap, y: digitH - weight, width: digitW - 2 * (weight + gap), height: weight),
                CGRect(x: 0, y: half + weight / 2 + gap, width: weight, height: half - 2 * gap),
                CGRect(x: 0, y: weight / 2 + gap, width: weight, height: half - 2 * gap),
                CGRect(x: weight + gap, y: half, width: digitW - 2 * (weight + gap), height: weight),
            ]
            for (index, bar) in bars.enumerated() {
                var sunk = on[index] == 1 ? faint : 1 - ghost
                if dim.count == 3, Int(dim[0]) == place, Int(dim[1]) == index { sunk = dim[2] }
                if sunk >= 1 { continue }
                context.setFillColor(mix(stroke, ground, sunk))
                // Drawn in thin slices, so a leaning stroke leans.
                var y = bar.minY
                while y < bar.maxY {
                    let push = lean * (digitH - y)
                    context.fill(CGRect(x: x + bar.minX + push, y: top + y, width: bar.width, height: min(1, bar.maxY - y)))
                    y += 1
                }
            }
            x += pitch
            place += 1
        }
    }

    static func draw(to path: String, _ spec: [String: Any]) -> Bool {
        let rows = spec["rows"] as? [String] ?? []
        let dark = spec["dark"] as? Bool ?? true
        let lean = spec["lean"] as? Double ?? 0
        let sizes = spec["sizes"] as? [Double] ?? []
        let words = spec["words"] as? [String] ?? []
        let bezel = spec["bezel"] as? Bool ?? false
        let clock = spec["clock"] as? String
        let frame = bezel ? 70.0 : 0.0
        let wordsWide = words.isEmpty ? 0.0 : 130.0
        let longest = rows.map(\.count).max() ?? 1
        let glassW = Double(longest) * 118 + 140 + wordsWide + (clock == nil ? 0 : 190)
        var glassH = 90.0
        for index in rows.indices { glassH += 150 * (index < sizes.count ? sizes[index] : 1) + 65 }
        let width = Int(glassW + 2 * frame), height = Int(glassH + 2 * frame)
        guard
            let context = CGContext(
                data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
                space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
        else { return false }
        // From the top, as a picture is read.
        context.translateBy(x: 0, y: CGFloat(height))
        context.scaleBy(x: 1, y: -1)
        let ground: [CGFloat] = dark ? [0.72, 0.76, 0.68] : [0.04, 0.04, 0.05]
        let stroke: [CGFloat] = dark ? [0.1, 0.11, 0.1] : [0.95, 0.2, 0.15]
        // The device's own body round the glass, and a dark rim.
        context.setFillColor(bezel ? CGColor(red: 0.9, green: 0.9, blue: 0.88, alpha: 1) : mix(ground, ground, 0))
        context.fill(CGRect(x: 0, y: 0, width: width, height: height))
        if let tilt = spec["tilt"] as? Double {
            context.translateBy(x: CGFloat(width) / 2, y: CGFloat(height) / 2)
            context.rotate(by: CGFloat(tilt * .pi / 180))
            context.scaleBy(x: 0.9, y: 0.9)
            context.translateBy(x: -CGFloat(width) / 2, y: -CGFloat(height) / 2)
        }
        if bezel {
            context.setFillColor(CGColor(red: 0.12, green: 0.12, blue: 0.13, alpha: 1))
            context.fill(CGRect(x: frame - 16, y: frame - 16, width: glassW + 32, height: glassH + 32))
        }
        context.setFillColor(mix(ground, ground, 0))
        context.fill(CGRect(x: frame, y: frame, width: glassW, height: glassH))
        let faint = spec["faint"] as? Double ?? 0, ghost = spec["ghost"] as? Double ?? 0
        let dim = spec["dim"] as? [Double] ?? []
        var top = frame + 60
        for (index, text) in rows.enumerated() {
            let size = 150 * (index < sizes.count ? sizes[index] : 1)
            if index < words.count {
                // Printed words, as a device has beside each number. Core Text draws from the foot up.
                let font = CTFontCreateWithName("Helvetica-Bold" as CFString, 30, nil)
                let line = CTLineCreateWithAttributedString(
                    NSAttributedString(
                        string: words[index],
                        attributes: [
                            kCTFontAttributeName as NSAttributedString.Key: font,
                            kCTForegroundColorAttributeName as NSAttributedString.Key: mix(stroke, ground, 0.1),
                        ]))
                context.saveGState()
                context.translateBy(x: CGFloat(frame + 24), y: CGFloat(top + size * 0.6))
                context.scaleBy(x: 1, y: -1)
                context.textPosition = .zero
                CTLineDraw(line, context)
                context.restoreGState()
            }
            row(
                context, text, left: frame + 70 + wordsWide, top: top, size: size, lean: lean, ground: ground,
                stroke: stroke, faint: faint, ghost: ghost, dim: index == 0 ? dim : [])
            top += size + 65
        }
        if let clock {
            row(
                context, clock, left: frame + glassW - 215, top: frame + 24, size: 52, lean: lean, ground: ground,
                stroke: stroke, faint: faint, ghost: ghost, dim: [])
        }
        let gray = CGColorSpaceCreateDeviceRGB()
        // Light falling off to one side.
        if let uneven = spec["uneven"] as? Double,
            let fall = CGGradient(
                colorsSpace: gray,
                colors: [CGColor(red: 0, green: 0, blue: 0, alpha: 0), CGColor(red: 0, green: 0, blue: 0, alpha: uneven)] as CFArray,
                locations: [0, 1])
        {
            context.drawLinearGradient(
                fall, start: .zero, end: CGPoint(x: width, y: height / 2), options: [])
        }
        // A lamp's shine on the glass: [across, down, how wide], each a share of the picture.
        if let glare = spec["glare"] as? [Double], glare.count == 3,
            let shine = CGGradient(
                colorsSpace: gray,
                colors: [
                    CGColor(red: 1, green: 1, blue: 1, alpha: 1), CGColor(red: 1, green: 1, blue: 1, alpha: 0.9),
                    CGColor(red: 1, green: 1, blue: 1, alpha: 0),
                ] as CFArray, locations: [0, 0.5, 1])
        {
            let centre = CGPoint(x: glare[0] * Double(width), y: glare[1] * Double(height))
            context.drawRadialGradient(
                shine, startCenter: centre, startRadius: 0, endCenter: centre,
                endRadius: CGFloat(glare[2] * Double(width)), options: [])
        }
        guard let image = context.makeImage(),
            let file = CGImageDestinationCreateWithURL(
                URL(fileURLWithPath: path) as CFURL, UTType.png.identifier as CFString, 1, nil)
        else { return false }
        CGImageDestinationAddImage(file, image, nil)
        return CGImageDestinationFinalize(file)
    }
}

// MARK: - The command

func say(_ value: [String: Any]) {
    guard let data = try? JSONSerialization.data(withJSONObject: value, options: [.sortedKeys]) else { return }
    FileHandle.standardOutput.write(data)
    FileHandle.standardOutput.write(Data("\n".utf8))
}

let arguments = Array(CommandLine.arguments.dropFirst())
switch arguments.first {
case "read":
    for path in arguments.dropFirst() {
        let name = URL(fileURLWithPath: path).lastPathComponent
        // Upright, as the phone's own reading turns it.
        guard let photo = CIImage(contentsOf: URL(fileURLWithPath: path), options: [.applyOrientationProperty: true]),
            let sized = DisplayArms.sized(photo)
        else {
            say(["file": name, "failed": "draw"])
            continue
        }
        var ways: [String: Any] = [:]
        for way in DisplayArms.names { ways[way] = DisplayArms.read(sized.picture, way: way) }
        for way in MacWays.names { ways[way] = MacWays.read(sized.picture, way: way) }
        say(["file": name, "ways": ways, "words": MacWays.words(sized.picture)])
    }
case "draw":
    guard arguments.count == 3, let data = arguments[2].data(using: .utf8),
        let spec = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
        MadeUp.draw(to: arguments[1], spec)
    else {
        FileHandle.standardError.write(Data("couldn't draw\n".utf8))
        exit(1)
    }
default:
    FileHandle.standardError.write(Data("usage: display-reader read <photo>... | draw <out.png> <account, as JSON>\n".utf8))
    exit(2)
}
