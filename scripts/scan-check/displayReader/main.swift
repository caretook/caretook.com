// The Mac's reader of display photos (scripts/scan-check/readDisplays.mjs builds and runs it; never part of an
// app). It is compiled together with the label check's own DisplayArms.swift, so the four ways the phone reads
// a photo are the same code here, and adds ways the phone doesn't have yet: a new way is tried on the photos
// already kept, with no new sitting.
//
//   display-reader read <photo>...            one JSON line a photo: {"file", "ways": {<way>: {"rows"} | {"failed"}}}
//   display-reader draw <out.png> <dark|light> <slant> <row>...   a made-up display, for the tests
//
// It prints what it read to its caller alone, and writes nothing but a drawn picture.

import CoreGraphics
import CoreImage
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

    /// Which pixels are ink: the dark ones, or the light ones.
    func ink(dark: Bool) -> [Bool] {
        let cut = self.cut
        return pixels.map { dark ? Int($0) <= cut : Int($0) > cut }
    }
}

// MARK: - A seven-segment reader of our own

/// Reads segment digits by their shape: no word model, so a broken stroke is not "corrected" into a letter.
enum Segments {
    struct Box {
        var minX: Int, minY: Int, maxX: Int, maxY: Int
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

    /// The rows of digits, read as dark strokes and as light ones: whichever names more is the display's.
    static func rows(of image: CGImage) -> [String] {
        guard let gray = Gray(image) else { return [] }
        let dark = rows(of: gray, dark: true), light = rows(of: gray, dark: false)
        return light.worth > dark.worth ? light.rows : dark.rows
    }

    private static func rows(of gray: Gray, dark: Bool) -> (rows: [String], worth: Double) {
        let ink = gray.ink(dark: dark)
        // Ink over most of the picture is its ground, not its digits.
        if ink.filter({ $0 }).count * 10 > ink.count * 6 { return ([], 0) }
        var best: [String] = []
        var bestWorth = 0.0
        // How far a digit's strokes stand apart isn't known: each reach is tried, and the one worth the most is
        // taken: a digit is worth its size (a whole one outweighs its loose strokes read as digits), a 1 a tenth
        // of that (every loose stroke looks like one), and an unknown shape costs.
        for part in [160, 90, 50, 30] {
            let reach = max(1, gray.height / part)
            let found = read(ink, gray.width, gray.height, reach: reach)
            if found.worth > bestWorth {
                best = found.rows
                bestWorth = found.worth
            }
        }
        return (best, bestWorth)
    }

    private static func read(
        _ ink: [Bool], _ width: Int, _ height: Int, reach: Int
    ) -> (rows: [String], worth: Double) {
        // The ink as it lies, part by part: strokes, points, marks.
        let marks = parts(ink, width, height)
        // Grown, a digit's strokes join into one part; its box is drawn in again to the strokes it holds, a
        // point at its foot left out (grown, the point joins the digit beside it).
        var points: [Box] = []
        var boxes: [Box] = []
        for part in parts(grow(ink, width, height, by: reach), width, height) {
            let held = marks.filter { mark in
                let x = (mark.minX + mark.maxX) / 2, y = (mark.minY + mark.maxY) / 2
                return x >= part.minX && x <= part.maxX && y >= part.minY && y <= part.maxY
            }
            guard let whole = union(held) else { continue }
            let small = held.filter { mark in
                mark.height * 4 <= whole.height && mark.width * 4 <= whole.height
                    && mark.width <= mark.height * 2 && mark.height <= mark.width * 2
                    && (whole.maxY - mark.maxY) * 8 <= whole.height
            }
            let strokes = held.filter { mark in !small.contains { $0.minX == mark.minX && $0.minY == mark.minY } }
            guard held.count > small.count, let box = union(strokes) else {
                points += small
                continue
            }
            points += small
            boxes.append(box)
        }
        // A point standing clear of its digits is a part of its own.
        points += boxes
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
        var out: [(Double, String)] = []
        var worth = 0.0
        for line in lines {
            let sorted = line.sorted { $0.minX < $1.minX }
            // Every digit of a row stands in a cell of the row's own size, its right edge the digit's: a 1 and
            // a 7 fill less of theirs than an 8.
            let top = sorted.map(\.minY).min() ?? 0, foot = sorted.map(\.maxY).max() ?? 0
            let high = foot - top + 1
            let widest = sorted.map(\.width).max() ?? 1
            var bestText = ""
            var bestCount = -1
            var bestWorth = 0.0
            // Segment digits lean: each lean is tried for the whole row.
            for lean in [0.0, 0.08, 0.16] {
                // The widest box holds a whole digit and its lean; a row of 1s alone has no whole digit to say.
                let push = lean * Double(high)
                let wide = Double(widest) >= Double(high) * 0.4 ? Double(widest) - push : Double(high) * 0.52
                var text = ""
                var sum = 0.0
                var last: Box?
                for box in sorted {
                    if let last, hasPoint(between: last, and: box, in: points, high: high, foot: foot) {
                        text.append(".")
                    }
                    let cell = Cell(right: Double(box.maxX), top: Double(top), wide: wide, high: Double(high), push: push)
                    let read = digit(cell, ink, width, height)
                    let size = Double(high * high)
                    sum += read == nil ? -size / 5 : read == "1" ? size / 10 : size
                    text.append(read ?? "?")
                    last = box
                }
                let count = text.filter { $0.isNumber }.count
                if count > bestCount {
                    bestCount = count
                    bestText = text
                    bestWorth = sum
                }
            }
            // Mostly unknown shapes are printed words or marks, not a row of digits.
            if bestCount >= 1 && bestCount * 2 >= sorted.count {
                out.append((Double(top), bestText))
                worth += bestWorth
            }
        }
        return (out.sorted { $0.0 < $1.0 }.map(\.1), worth)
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

    /// A point: a small mark at the foot of the row, between two digits.
    private static func hasPoint(between left: Box, and right: Box, in points: [Box], high: Int, foot: Int) -> Bool {
        points.contains { box in
            box.height * 30 >= high && box.width * 30 >= high && box.height * 4 <= high && box.width * 4 <= high
                && box.width <= box.height * 2 && box.height <= box.width * 2
                && box.minX > left.maxX - high / 10 && box.maxX < right.minX + high / 10
                && abs(box.maxY - foot) * 8 <= high
        }
    }

    /// Where a digit stands: its right edge at the top, the row's top, an upright digit's width, the row's
    /// height, and how far the top is pushed right of the foot.
    struct Cell {
        let right: Double, top: Double, wide: Double, high: Double, push: Double
        /// The picture's column for a place across the digit (0 left, 1 right) at a place down it (0 top, 1 foot).
        func x(_ across: Double, _ down: Double) -> Int { Int((right - wide + across * wide - push * down).rounded()) }
        func y(_ down: Double) -> Int { Int((top + down * (high - 1)).rounded()) }
    }

    private static func digit(_ cell: Cell, _ ink: [Bool], _ width: Int, _ height: Int) -> Character? {
        func inked(_ column: Int, _ row: Int) -> Bool {
            column >= 0 && column < width && row >= 0 && row < height && ink[row * width + column]
        }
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
        /// A lying stroke: the share of its zone's columns in which ink stands.
        func lying(_ from: Double, _ to: Double) -> Double {
            let down = (from + to) / 2
            let columns = cell.x(0.3, down)...max(cell.x(0.3, down), cell.x(0.7, down))
            let marked = columns.filter { column in (cell.y(from)...cell.y(to)).contains { inked(column, $0) } }
            return Double(marked.count) / Double(columns.count)
        }
        /// A standing stroke: the share of its zone's rows in which ink lies.
        func standing(_ left: Double, _ right: Double, _ from: Double, _ to: Double) -> Double {
            let rows = cell.y(from)...cell.y(to)
            let marked = rows.filter { row in
                let down = (Double(row) - cell.top) / cell.high
                return (cell.x(left, down)...max(cell.x(left, down), cell.x(right, down))).contains { inked($0, row) }
            }
            return Double(marked.count) / Double(rows.count)
        }
        let shares = [
            lying(0.0, 0.14),  // a
            standing(0.72, 1.0, 0.16, 0.42),  // b
            standing(0.72, 1.0, 0.58, 0.84),  // c
            lying(0.86, 1.0),  // d
            standing(0.0, 0.28, 0.58, 0.84),  // e
            standing(0.0, 0.28, 0.16, 0.42),  // f
            lying(0.43, 0.57),  // g
        ]
        return digits[shares.map { $0 > 0.4 ? "1" : "0" }.joined()]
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

    /// The joined parts of a picture, each as its box.
    private static func parts(_ ink: [Bool], _ width: Int, _ height: Int) -> [Box] {
        var seen = [Bool](repeating: false, count: ink.count)
        var boxes: [Box] = []
        var stack: [Int] = []
        for start in 0..<ink.count where ink[start] && !seen[start] {
            var box = Box(minX: start % width, minY: start / width, maxX: start % width, maxY: start / width)
            seen[start] = true
            stack.append(start)
            while let at = stack.popLast() {
                let x = at % width, y = at / width
                box.minX = min(box.minX, x)
                box.maxX = max(box.maxX, x)
                box.minY = min(box.minY, y)
                box.maxY = max(box.maxY, y)
                if x > 0, ink[at - 1], !seen[at - 1] { seen[at - 1] = true; stack.append(at - 1) }
                if x < width - 1, ink[at + 1], !seen[at + 1] { seen[at + 1] = true; stack.append(at + 1) }
                if y > 0, ink[at - width], !seen[at - width] { seen[at - width] = true; stack.append(at - width) }
                if y < height - 1, ink[at + width], !seen[at + width] {
                    seen[at + width] = true
                    stack.append(at + width)
                }
            }
            boxes.append(box)
        }
        return boxes
    }
}

// MARK: - The ways only the Mac has

enum MacWays {
    static let names = ["contrast", "twoTone", "segments"]
    private static let context = CIContext()

    static func read(_ picture: CGImage, way: String) -> [String: Any] {
        switch way {
        case "segments":
            return ["rows": Segments.rows(of: picture)]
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

enum MadeUp {
    /// Each digit's strokes, a b c d e f g.
    static let strokes: [Character: [Int]] = [
        "0": [1, 1, 1, 1, 1, 1, 0], "1": [0, 1, 1, 0, 0, 0, 0], "2": [1, 1, 0, 1, 1, 0, 1],
        "3": [1, 1, 1, 1, 0, 0, 1], "4": [0, 1, 1, 0, 0, 1, 1], "5": [1, 0, 1, 1, 0, 1, 1],
        "6": [1, 0, 1, 1, 1, 1, 1], "7": [1, 1, 1, 0, 0, 0, 0], "8": [1, 1, 1, 1, 1, 1, 1],
        "9": [1, 1, 1, 1, 0, 1, 1],
    ]

    static func draw(to path: String, dark: Bool, lean: Double, rows: [String]) -> Bool {
        let digitH = 150.0, digitW = 84.0, weight = 17.0, gap = 5.0, pitch = 118.0
        let longest = rows.map(\.count).max() ?? 1
        let width = Int(Double(longest) * pitch + 140), height = Int(Double(rows.count) * 215 + 90)
        guard
            let context = CGContext(
                data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
                space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
        else { return false }
        // From the top, as a picture is read.
        context.translateBy(x: 0, y: CGFloat(height))
        context.scaleBy(x: 1, y: -1)
        let ground = dark ? CGColor(red: 0.72, green: 0.76, blue: 0.68, alpha: 1) : CGColor(red: 0.04, green: 0.04, blue: 0.05, alpha: 1)
        let stroke = dark ? CGColor(red: 0.1, green: 0.11, blue: 0.1, alpha: 1) : CGColor(red: 0.95, green: 0.2, blue: 0.15, alpha: 1)
        context.setFillColor(ground)
        context.fill(CGRect(x: 0, y: 0, width: width, height: height))
        context.setFillColor(stroke)
        for (line, row) in rows.enumerated() {
            let top = 60.0 + Double(line) * 215
            var left = 70.0
            for character in row {
                if character == "." {
                    context.fill(CGRect(x: left - 22, y: top + digitH - weight, width: weight, height: weight))
                    left += 24
                    continue
                }
                guard let on = strokes[character] else { left += pitch; continue }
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
                for (index, bar) in bars.enumerated() where on[index] == 1 {
                    // Drawn in thin slices, so a leaning stroke leans.
                    var y = bar.minY
                    while y < bar.maxY {
                        let push = lean * (digitH - y)
                        context.fill(CGRect(x: left + bar.minX + push, y: top + y, width: bar.width, height: min(1, bar.maxY - y)))
                        y += 1
                    }
                }
                left += pitch
            }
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
        say(["file": name, "ways": ways])
    }
case "draw":
    guard arguments.count >= 5, let lean = Double(arguments[3]),
        MadeUp.draw(to: arguments[1], dark: arguments[2] == "dark", lean: lean, rows: Array(arguments.dropFirst(4)))
    else {
        FileHandle.standardError.write(Data("couldn't draw\n".utf8))
        exit(1)
    }
default:
    FileHandle.standardError.write(Data("usage: display-reader read <photo>... | draw <out.png> <dark|light> <lean> <row>...\n".utf8))
    exit(2)
}
